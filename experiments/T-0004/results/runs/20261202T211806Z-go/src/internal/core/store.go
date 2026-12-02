package core

import (
	"errors"
	"fmt"
	"time"
)

var (
	// ErrNotFound reports a missing artifact or version.
	ErrNotFound = errors.New("not found")
	// ErrExists reports that Create was given an id already in use.
	ErrExists = errors.New("already exists")
)

// StaleError reports that Append lost the compare-and-swap.
type StaleError struct{ Latest int }

func (e *StaleError) Error() string { return fmt.Sprintf("latest version is %d", e.Latest) }

// RevisionInfo is the metadata of a stored version.
type RevisionInfo struct {
	Title     string
	CreatedAt time.Time
}

// Revision is a stored version.
type Revision struct {
	RevisionInfo
	HTML string
}

// Store persists immutable, consecutively numbered versions. Implementations
// must be safe for concurrent use, and a write that has returned nil must
// survive the process being killed.
type Store interface {
	// Create stores version 1 of a new artifact, or returns ErrExists.
	Create(id string, rev Revision) error
	// Append atomically stores version expected+1 if expected is the latest
	// version; otherwise it returns *StaleError or ErrNotFound.
	Append(id string, expected int, rev Revision) error
	// Latest returns the latest version number, or ErrNotFound.
	Latest(id string) (int, error)
	// Read returns a version, or ErrNotFound.
	Read(id string, version int) (Revision, error)
	// Info returns a version's metadata without its content.
	Info(id string, version int) (RevisionInfo, error)
	// CursorKey is a secret that is stable across restarts.
	CursorKey() []byte
}
