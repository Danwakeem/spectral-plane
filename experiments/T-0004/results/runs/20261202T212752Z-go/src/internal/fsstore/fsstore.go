// Package fsstore is the durable filesystem implementation of core.Store.
//
// Layout under the data directory:
//
//	cursor.key              random key for pagination cursors
//	artifacts/<id>/<n>      one immutable file per version
//	tmp/                    staging area for writes
//
// A version file is one line of JSON metadata followed by the raw HTML. Files
// and artifact directories are fully written in tmp/ and then renamed into
// place, so a killed process never leaves a partial version visible.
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

	"artifacts/internal/core"
)

var idPattern = regexp.MustCompile(`^[a-z0-9_-]{8,64}$`)

const keySize = 32

// Store is a filesystem store. One process may use a directory at a time.
type Store struct {
	root, tmp, dir string
	key            []byte
	mu             sync.Mutex // serializes check-and-rename
}

type meta struct {
	Version   int    `json:"version"`
	Title     string `json:"title"`
	CreatedAt string `json:"created_at"`
}

// Open opens or initializes a data directory.
func Open(dir string) (*Store, error) {
	s := &Store{dir: dir, root: filepath.Join(dir, "artifacts"), tmp: filepath.Join(dir, "tmp")}
	// Anything in tmp/ was never acknowledged.
	if err := os.RemoveAll(s.tmp); err != nil {
		return nil, err
	}
	for _, d := range []string{s.root, s.tmp} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			return nil, err
		}
	}
	if err := s.loadKey(); err != nil {
		return nil, err
	}
	return s, nil
}

// CursorKey returns the persistent key for pagination cursors.
func (s *Store) CursorKey() []byte { return s.key }

func (s *Store) loadKey() error {
	path := filepath.Join(s.dir, "cursor.key")
	key, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		key = make([]byte, keySize)
		if _, err := rand.Read(key); err != nil {
			return err
		}
		staged, err := s.stage(key)
		if err != nil {
			return err
		}
		if err := os.Rename(staged, path); err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	if len(key) != keySize {
		return fmt.Errorf("%s: unexpected length %d", path, len(key))
	}
	s.key = key
	return nil
}

// stage writes the parts to a new file in tmp/ and returns its path.
func (s *Store) stage(parts ...[]byte) (path string, err error) {
	f, err := os.CreateTemp(s.tmp, "w-*")
	if err != nil {
		return "", err
	}
	defer func() {
		err = errors.Join(err, f.Close())
		if err != nil {
			os.Remove(f.Name())
		}
	}()
	for _, p := range parts {
		if _, err := f.Write(p); err != nil {
			return "", err
		}
	}
	return f.Name(), nil
}

func (s *Store) stageVersion(rec core.Record, html string) (string, error) {
	head, err := json.Marshal(meta(rec))
	if err != nil {
		return "", err
	}
	return s.stage(append(head, '\n'), []byte(html))
}

// artifactDir rejects IDs that could not have been generated, which also
// prevents path traversal and case-folded aliases.
func (s *Store) artifactDir(id string) (string, error) {
	if !idPattern.MatchString(id) {
		return "", core.ErrNoRecord
	}
	return filepath.Join(s.root, id), nil
}

// Create implements core.Store.
func (s *Store) Create(id string, rec core.Record, html string) error {
	dir, err := s.artifactDir(id)
	if err != nil {
		return fmt.Errorf("invalid id %q", id)
	}
	file, err := s.stageVersion(rec, html)
	if err != nil {
		return err
	}
	defer os.Remove(file) // no-op once renamed
	staging, err := os.MkdirTemp(s.tmp, "a-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging)
	if err := os.Rename(file, filepath.Join(staging, "1")); err != nil {
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := os.Lstat(dir); err == nil {
		return fmt.Errorf("artifact %s already exists", id)
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return os.Rename(staging, dir)
}

// Append implements core.Store.
func (s *Store) Append(id string, rec core.Record, html string) error {
	dir, err := s.artifactDir(id)
	if err != nil {
		return err
	}
	file, err := s.stageVersion(rec, html)
	if err != nil {
		return err
	}
	defer os.Remove(file)

	s.mu.Lock()
	defer s.mu.Unlock()
	latest, err := s.Latest(id)
	if err != nil {
		return err
	}
	if latest != rec.Version-1 {
		return &core.StaleError{Latest: latest}
	}
	return os.Rename(file, filepath.Join(dir, strconv.Itoa(rec.Version)))
}

// Latest implements core.Store.
func (s *Store) Latest(id string) (int, error) {
	dir, err := s.artifactDir(id)
	if err != nil {
		return 0, err
	}
	f, err := os.Open(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return 0, core.ErrNoRecord
	} else if err != nil {
		return 0, err
	}
	defer f.Close()
	names, err := f.Readdirnames(-1)
	if err != nil {
		return 0, err
	}
	latest := 0
	for _, name := range names {
		if n, err := strconv.Atoi(name); err == nil {
			latest = max(latest, n)
		}
	}
	if latest == 0 {
		return 0, fmt.Errorf("artifact %s has no versions", id)
	}
	return latest, nil
}

func (s *Store) open(id string, version int) (*os.File, *bufio.Reader, core.Record, error) {
	dir, err := s.artifactDir(id)
	if err != nil {
		return nil, nil, core.Record{}, err
	}
	f, err := os.Open(filepath.Join(dir, strconv.Itoa(version)))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil, core.Record{}, core.ErrNoRecord
	} else if err != nil {
		return nil, nil, core.Record{}, err
	}
	r := bufio.NewReader(f)
	line, err := r.ReadBytes('\n')
	var m meta
	if err == nil {
		err = json.Unmarshal(line, &m)
	}
	if err != nil {
		f.Close()
		return nil, nil, core.Record{}, fmt.Errorf("read %s version %d: %w", id, version, err)
	}
	return f, r, core.Record(m), nil
}

// Record implements core.Store.
func (s *Store) Record(id string, version int) (core.Record, error) {
	f, _, rec, err := s.open(id, version)
	if err != nil {
		return core.Record{}, err
	}
	return rec, f.Close()
}

// Read implements core.Store.
func (s *Store) Read(id string, version int) (core.Record, string, error) {
	f, r, rec, err := s.open(id, version)
	if err != nil {
		return core.Record{}, "", err
	}
	defer f.Close()
	html, err := io.ReadAll(r)
	if err != nil {
		return core.Record{}, "", err
	}
	return rec, string(html), nil
}
