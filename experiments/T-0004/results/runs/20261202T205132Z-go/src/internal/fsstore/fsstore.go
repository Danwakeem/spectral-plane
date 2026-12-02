// Package fsstore is the durable filesystem implementation of core.Store.
//
// Layout under the data directory:
//
//	artifacts/<id>/<version>   one JSON metadata line, then the raw HTML bytes
//	tmp/                       files being written
//	cursor.key                 secret authenticating pagination cursors
//
// Every file is written completely in tmp/ and then renamed into place, so a
// killed process never leaves a partial version visible.
package fsstore

import (
	"bufio"
	"crypto/rand"
	"encoding/json/v2"
	"errors"
	"fmt"
	"hash/maphash"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"

	"artifacts/internal/core"
)

// IDs are restricted to lowercase hex: this blocks path traversal and prevents
// aliasing on case-insensitive filesystems.
var idPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)

type Store struct {
	root, tmp string
	seed      maphash.Seed
	locks     [64]sync.Mutex // striped per-artifact append locks
	key       []byte
}

var _ core.Store = (*Store)(nil)

// Open creates the directory if needed and removes leftovers of interrupted writes.
func Open(dir string) (*Store, error) {
	s := &Store{
		root: filepath.Join(dir, "artifacts"),
		tmp:  filepath.Join(dir, "tmp"),
		seed: maphash.MakeSeed(),
	}
	if err := os.RemoveAll(s.tmp); err != nil {
		return nil, err
	}
	for _, d := range []string{s.root, s.tmp} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			return nil, err
		}
	}
	keyPath := filepath.Join(dir, "cursor.key")
	key, err := os.ReadFile(keyPath)
	if errors.Is(err, fs.ErrNotExist) {
		key = make([]byte, 32)
		rand.Read(key)
		var tmp string
		if tmp, err = s.writeTemp(key); err == nil {
			err = os.Rename(tmp, keyPath)
		}
	}
	if err != nil {
		return nil, fmt.Errorf("cursor key: %w", err)
	}
	s.key = key
	return s, nil
}

// CursorKey returns a secret that is stable for this data directory.
func (s *Store) CursorKey() []byte { return s.key }

func (s *Store) writeTemp(parts ...[]byte) (name string, err error) {
	f, err := os.CreateTemp(s.tmp, "w-*")
	if err != nil {
		return "", err
	}
	defer func() {
		if cerr := f.Close(); err == nil {
			err = cerr
		}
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

func (s *Store) writeVersion(m core.Meta, html string) (string, error) {
	header, err := json.Marshal(m)
	if err != nil {
		return "", err
	}
	return s.writeTemp(append(header, '\n'), []byte(html))
}

func (s *Store) dir(id string) (string, error) {
	if !idPattern.MatchString(id) {
		return "", core.ErrNotFound
	}
	return filepath.Join(s.root, id), nil
}

func (s *Store) path(id string, version int64) (string, error) {
	d, err := s.dir(id)
	return filepath.Join(d, strconv.FormatInt(version, 10)), err
}

func mapErr(err error) error {
	if errors.Is(err, fs.ErrNotExist) {
		return core.ErrNotFound
	}
	return err
}

func (s *Store) Create(id string, m core.Meta, html string) error {
	dest, err := s.dir(id)
	if err != nil {
		return fmt.Errorf("unsupported id %q", id)
	}
	file, err := s.writeVersion(m, html)
	if err != nil {
		return err
	}
	defer os.Remove(file) // no-op once renamed
	staging, err := os.MkdirTemp(s.tmp, "a-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(staging) // no-op once renamed
	if err := os.Rename(file, filepath.Join(staging, "1")); err != nil {
		return err
	}
	// Fails if dest already exists, as it is never empty.
	return os.Rename(staging, dest)
}

func (s *Store) Latest(id string) (int64, error) {
	d, err := s.dir(id)
	if err != nil {
		return 0, err
	}
	f, err := os.Open(d)
	if err != nil {
		return 0, mapErr(err)
	}
	defer f.Close()
	names, err := f.Readdirnames(-1)
	if err != nil {
		return 0, err
	}
	var latest int64
	for _, n := range names {
		if v, err := strconv.ParseInt(n, 10, 64); err == nil {
			latest = max(latest, v)
		}
	}
	if latest == 0 {
		return 0, core.ErrNotFound
	}
	return latest, nil
}

func (s *Store) open(id string, version int64) (*os.File, *bufio.Reader, core.Meta, error) {
	var m core.Meta
	p, err := s.path(id, version)
	if err != nil {
		return nil, nil, m, err
	}
	f, err := os.Open(p)
	if err != nil {
		return nil, nil, m, mapErr(err)
	}
	r := bufio.NewReader(f)
	header, err := r.ReadBytes('\n')
	if err == nil {
		err = json.Unmarshal(header, &m)
	}
	if err != nil {
		f.Close()
		return nil, nil, m, fmt.Errorf("corrupt version file %s: %w", p, err)
	}
	return f, r, m, nil
}

func (s *Store) Read(id string, version int64) (core.Meta, string, error) {
	f, r, m, err := s.open(id, version)
	if err != nil {
		return m, "", err
	}
	defer f.Close()
	html, err := io.ReadAll(r)
	return m, string(html), err
}

func (s *Store) ReadMeta(id string, version int64) (core.Meta, error) {
	f, _, m, err := s.open(id, version)
	if err != nil {
		return m, err
	}
	f.Close()
	return m, nil
}

func (s *Store) Append(id string, version int64, m core.Meta, html string) error {
	dest, err := s.path(id, version)
	if err != nil {
		return err
	}
	file, err := s.writeVersion(m, html)
	if err != nil {
		return err
	}
	defer os.Remove(file) // no-op once renamed

	lock := &s.locks[maphash.String(s.seed, id)%uint64(len(s.locks))]
	lock.Lock()
	defer lock.Unlock()
	latest, err := s.Latest(id)
	if err != nil {
		return err
	}
	if latest != version-1 {
		return core.ErrVersionMismatch
	}
	return os.Rename(file, dest)
}
