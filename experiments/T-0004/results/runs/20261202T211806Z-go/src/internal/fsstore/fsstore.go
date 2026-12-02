// Package fsstore is the durable filesystem implementation of core.Store.
//
// Layout under the data directory:
//
//	artifacts/<id>/<version>  one immutable file per version
//	cursor.key                secret used to sign cursors
//	tmp/                      staging area, emptied on open
//
// A version file is one line of JSON metadata followed by the raw HTML bytes.
// Everything is written under tmp/ and then renamed into place, so a killed
// process never leaves a partial version visible. Nothing is fsynced.
package fsstore

import (
	"bufio"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"
	"time"

	"artifacts/internal/core"
)

// idPattern also keeps caller-supplied ids from escaping the data directory.
// Upper case is excluded so that a case-insensitive filesystem cannot make two
// different ids name the same artifact.
var idPattern = regexp.MustCompile(`^[0-9a-f_-]{8,64}$`)

const keySize = 32

type header struct {
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
	Size      int       `json:"size"`
}

type state struct {
	mu     sync.Mutex
	latest int // 0 until loaded from disk
}

// Store is a filesystem-backed core.Store. One process per directory.
type Store struct {
	artifacts string
	tmp       string
	key       []byte
	states    sync.Map // id -> *state, only for artifacts that exist
}

var _ core.Store = (*Store)(nil)

// Open prepares dir, creating it if missing.
func Open(dir string) (*Store, error) {
	s := &Store{
		artifacts: filepath.Join(dir, "artifacts"),
		tmp:       filepath.Join(dir, "tmp"),
	}
	// Anything in tmp was never acknowledged.
	if err := os.RemoveAll(s.tmp); err != nil {
		return nil, err
	}
	for _, d := range []string{s.artifacts, s.tmp} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			return nil, err
		}
	}
	if err := s.loadKey(filepath.Join(dir, "cursor.key")); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) loadKey(path string) error {
	key, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		key = make([]byte, keySize)
		if _, err := rand.Read(key); err != nil {
			return err
		}
		staged := filepath.Join(s.tmp, "cursor.key")
		if err := os.WriteFile(staged, key, 0o600); err != nil {
			return err
		}
		err = os.Rename(staged, path)
	}
	if err != nil {
		return err
	}
	if len(key) != keySize {
		return fmt.Errorf("%s is corrupt", path)
	}
	s.key = key
	return nil
}

func (s *Store) CursorKey() []byte { return s.key }

func (s *Store) path(id string, version int) string {
	return filepath.Join(s.artifacts, id, strconv.Itoa(version))
}

func (s *Store) Create(id string, rev core.Revision) error {
	if !idPattern.MatchString(id) {
		return fmt.Errorf("invalid id %q", id)
	}
	staging, err := os.MkdirTemp(s.tmp, "new-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging) // no-op once renamed
	if err := writeFile(filepath.Join(staging, "1"), rev); err != nil {
		return err
	}
	// Renaming onto an existing non-empty directory fails.
	dest := filepath.Join(s.artifacts, id)
	if err := os.Rename(staging, dest); err != nil {
		if _, statErr := os.Stat(dest); statErr == nil {
			return core.ErrExists
		}
		return err
	}
	return nil
}

// lock returns the artifact's state, locked and loaded.
func (s *Store) lock(id string) (*state, error) {
	if !idPattern.MatchString(id) {
		return nil, core.ErrNotFound
	}
	v, ok := s.states.Load(id)
	if !ok {
		if _, err := os.Stat(s.path(id, 1)); err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				return nil, core.ErrNotFound
			}
			return nil, err
		}
		v, _ = s.states.LoadOrStore(id, &state{})
	}
	st := v.(*state)
	st.mu.Lock()
	if st.latest == 0 {
		latest, err := s.scan(id)
		if err != nil {
			st.mu.Unlock()
			return nil, err
		}
		st.latest = latest
	}
	return st, nil
}

func (s *Store) scan(id string) (int, error) {
	entries, err := os.ReadDir(filepath.Join(s.artifacts, id))
	if err != nil {
		return 0, err
	}
	latest := 0
	for _, e := range entries {
		if n, err := strconv.Atoi(e.Name()); err == nil && n > latest {
			latest = n
		}
	}
	if latest == 0 {
		return 0, core.ErrNotFound
	}
	return latest, nil
}

func (s *Store) Latest(id string) (int, error) {
	st, err := s.lock(id)
	if err != nil {
		return 0, err
	}
	defer st.mu.Unlock()
	return st.latest, nil
}

func (s *Store) Append(id string, expected int, rev core.Revision) error {
	// Stage outside the lock so large writes do not serialise readers.
	f, err := os.CreateTemp(s.tmp, "rev-")
	if err != nil {
		return err
	}
	staged := f.Name()
	f.Close()
	defer os.Remove(staged) // no-op once renamed
	if err := writeFile(staged, rev); err != nil {
		return err
	}

	st, err := s.lock(id)
	if err != nil {
		return err
	}
	defer st.mu.Unlock()
	if st.latest != expected {
		return &core.StaleError{Latest: st.latest}
	}
	if err := os.Rename(staged, s.path(id, expected+1)); err != nil {
		return err
	}
	st.latest++
	return nil
}

func writeFile(path string, rev core.Revision) error {
	head, err := json.Marshal(header{Title: rev.Title, CreatedAt: rev.CreatedAt, Size: len(rev.HTML)})
	if err != nil {
		return err
	}
	data := make([]byte, 0, len(head)+1+len(rev.HTML))
	data = append(append(append(data, head...), '\n'), rev.HTML...)
	return os.WriteFile(path, data, 0o600)
}

// open returns a version file positioned at the start of its content.
func (s *Store) open(id string, version int) (*os.File, *bufio.Reader, header, error) {
	var h header
	if !idPattern.MatchString(id) || version < 1 {
		return nil, nil, h, core.ErrNotFound
	}
	f, err := os.Open(s.path(id, version))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil, h, core.ErrNotFound
	}
	if err != nil {
		return nil, nil, h, err
	}
	r := bufio.NewReader(f)
	line, err := r.ReadBytes('\n')
	if err == nil {
		err = json.Unmarshal(line, &h)
	}
	if err != nil {
		f.Close()
		return nil, nil, h, fmt.Errorf("read %s: %w", f.Name(), err)
	}
	return f, r, h, nil
}

func (s *Store) Info(id string, version int) (core.RevisionInfo, error) {
	f, _, h, err := s.open(id, version)
	if err != nil {
		return core.RevisionInfo{}, err
	}
	f.Close()
	return core.RevisionInfo{Title: h.Title, CreatedAt: h.CreatedAt}, nil
}

func (s *Store) Read(id string, version int) (core.Revision, error) {
	f, r, h, err := s.open(id, version)
	if err != nil {
		return core.Revision{}, err
	}
	defer f.Close()
	body, err := io.ReadAll(r)
	if err != nil {
		return core.Revision{}, err
	}
	if len(body) != h.Size {
		return core.Revision{}, fmt.Errorf("%s: have %d content bytes, want %d", f.Name(), len(body), h.Size)
	}
	return core.Revision{
		RevisionInfo: core.RevisionInfo{Title: h.Title, CreatedAt: h.CreatedAt},
		HTML:         string(body),
	}, nil
}
