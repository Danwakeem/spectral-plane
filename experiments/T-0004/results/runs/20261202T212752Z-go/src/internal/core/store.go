package core

import (
	"errors"
	"fmt"
)

// Record is the stored metadata of one version.
type Record struct {
	Version   int
	Title     string
	CreatedAt string
}

// ErrNoRecord reports that an artifact or version does not exist.
var ErrNoRecord = errors.New("no such record")

// StaleError reports that an append expected a version that is not the latest.
type StaleError struct{ Latest int }

func (e *StaleError) Error() string {
	return fmt.Sprintf("stale version: latest is %d", e.Latest)
}

// Store persists artifacts. Implementations must be safe for concurrent use,
// and a write that has returned nil must survive the process being killed.
// Versions are numbered contiguously from 1 and are immutable.
type Store interface {
	// Create stores version 1 of a new artifact. It fails if the ID exists.
	Create(id string, rec Record, html string) error
	// Append atomically stores rec as version rec.Version if and only if the
	// latest version is rec.Version-1. Otherwise it returns *StaleError, or
	// ErrNoRecord if the artifact does not exist.
	Append(id string, rec Record, html string) error
	// Latest returns the latest version number.
	Latest(id string) (int, error)
	// Record returns the metadata of one version.
	Record(id string, version int) (Record, error)
	// Read returns the metadata and content of one version.
	Read(id string, version int) (Record, string, error)
}
