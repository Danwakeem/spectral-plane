// Package core implements the four artifact capabilities. It knows nothing about
// HTTP, JSON-RPC or the filesystem.
package core

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	MaxTitleRunes = 200
	MaxHTMLBytes  = 1 << 20
	DefaultLimit  = 20
	MaxLimit      = 100
)

// Code is a machine-readable error code.
type Code string

const (
	InvalidRequest       Code = "invalid_request"
	TooLarge             Code = "too_large"
	NotFound             Code = "not_found"
	VersionConflict      Code = "version_conflict"
	PreconditionFailed   Code = "precondition_failed"
	PreconditionRequired Code = "precondition_required"
)

// Error is a capability error. Any other error type is an internal failure.
type Error struct {
	Code           Code   `json:"code"`
	Message        string `json:"message"`
	CurrentVersion int64  `json:"current_version,omitzero"`
}

func (e *Error) Error() string { return string(e.Code) + ": " + e.Message }

// Errorf builds a capability error.
func Errorf(code Code, format string, args ...any) *Error {
	return &Error{Code: code, Message: fmt.Sprintf(format, args...)}
}

type Artifact struct {
	ID        string    `json:"id"`
	Version   int64     `json:"version"`
	Title     string    `json:"title"`
	HTML      string    `json:"html"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type VersionSummary struct {
	Version   int64     `json:"version"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

type Page struct {
	ID         string           `json:"id"`
	Versions   []VersionSummary `json:"versions"`
	NextCursor *string          `json:"next_cursor"`
}

// Meta is the stored metadata of one version.
type Meta struct {
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

var (
	// ErrNotFound is returned by a Store for a missing artifact or version.
	ErrNotFound = errors.New("not found")
	// ErrVersionMismatch is returned by Store.Append when the version is not the next one.
	ErrVersionMismatch = errors.New("version mismatch")
)

// Store is durable, concurrency-safe storage of immutable versions numbered from 1.
type Store interface {
	// Create atomically stores a new artifact with version 1.
	Create(id string, m Meta, html string) error
	// Latest returns the highest version number.
	Latest(id string) (int64, error)
	Read(id string, version int64) (Meta, string, error)
	ReadMeta(id string, version int64) (Meta, error)
	// Append atomically stores version only if the latest version is version-1.
	Append(id string, version int64, m Meta, html string) error
}

// Service provides the capabilities over a Store.
type Service struct {
	store     Store
	cursorKey []byte
	now       func() time.Time
}

// New returns a Service. cursorKey authenticates cursors and must be stable
// across restarts.
func New(store Store, cursorKey []byte) *Service {
	return &Service{store: store, cursorKey: cursorKey, now: time.Now}
}

type PublishInput struct {
	Title string
	HTML  string
}

type GetInput struct {
	ID      string
	Version *int64 // nil means latest
}

type UpdateInput struct {
	ID              string
	ExpectedVersion int64
	HTML            string
	Title           *string // nil keeps the previous title
}

type ListInput struct {
	ID     string
	Limit  *int64
	Cursor *string
}

func normalizeTitle(title string) (string, error) {
	if !utf8.ValidString(title) {
		return "", Errorf(InvalidRequest, "title must be valid Unicode")
	}
	title = strings.TrimSpace(title)
	if title == "" {
		return "", Errorf(InvalidRequest, "title must not be empty")
	}
	if utf8.RuneCountInString(title) > MaxTitleRunes {
		return "", Errorf(InvalidRequest, "title must be at most %d characters", MaxTitleRunes)
	}
	return title, nil
}

func validateHTML(html string) error {
	switch {
	case html == "":
		return Errorf(InvalidRequest, "html is required and must not be empty")
	case len(html) > MaxHTMLBytes:
		return Errorf(TooLarge, "html must be at most %d bytes", MaxHTMLBytes)
	case !utf8.ValidString(html):
		return Errorf(InvalidRequest, "html must be valid Unicode")
	}
	return nil
}

// ValidateExpectedVersion checks an expected_version value.
func ValidateExpectedVersion(v int64) error {
	if v < 1 {
		return Errorf(InvalidRequest, "expected_version must be an integer >= 1")
	}
	return nil
}

// ValidateRevision validates the content of an update. Adapters use it when they
// must report validation errors ahead of their own checks.
func ValidateRevision(title *string, html string) error {
	if title != nil {
		if _, err := normalizeTitle(*title); err != nil {
			return err
		}
	}
	return validateHTML(html)
}

func (s *Service) timestamp() time.Time { return s.now().UTC().Truncate(time.Second) }

func (s *Service) Publish(in PublishInput) (Artifact, error) {
	title, err := normalizeTitle(in.Title)
	if err != nil {
		return Artifact{}, err
	}
	if err := validateHTML(in.HTML); err != nil {
		return Artifact{}, err
	}
	var raw [16]byte
	rand.Read(raw[:]) // never fails
	id := hex.EncodeToString(raw[:])
	m := Meta{Title: title, CreatedAt: s.timestamp()}
	if err := s.store.Create(id, m, in.HTML); err != nil {
		return Artifact{}, err
	}
	return Artifact{ID: id, Version: 1, Title: title, HTML: in.HTML, CreatedAt: m.CreatedAt, UpdatedAt: m.CreatedAt}, nil
}

func notFound(err error) error {
	if errors.Is(err, ErrNotFound) {
		return Errorf(NotFound, "artifact or version not found")
	}
	return err
}

func (s *Service) Get(in GetInput) (Artifact, error) {
	if in.Version != nil && *in.Version < 1 {
		return Artifact{}, Errorf(InvalidRequest, "version must be an integer >= 1")
	}
	latest, err := s.store.Latest(in.ID)
	if err != nil {
		return Artifact{}, notFound(err)
	}
	v := latest
	if in.Version != nil {
		v = *in.Version
	}
	if v > latest {
		return Artifact{}, notFound(ErrNotFound)
	}
	m, html, err := s.store.Read(in.ID, v)
	if err != nil {
		return Artifact{}, notFound(err)
	}
	first, err := s.store.ReadMeta(in.ID, 1)
	if err != nil {
		return Artifact{}, notFound(err)
	}
	return Artifact{ID: in.ID, Version: v, Title: m.Title, HTML: html, CreatedAt: first.CreatedAt, UpdatedAt: m.CreatedAt}, nil
}

func conflict(current int64) error {
	e := Errorf(VersionConflict, "expected_version does not match the latest version %d", current)
	e.CurrentVersion = current
	return e
}

func (s *Service) Update(in UpdateInput) (Artifact, error) {
	if err := ValidateRevision(in.Title, in.HTML); err != nil {
		return Artifact{}, err
	}
	if err := ValidateExpectedVersion(in.ExpectedVersion); err != nil {
		return Artifact{}, err
	}
	latest, err := s.store.Latest(in.ID)
	if err != nil {
		return Artifact{}, notFound(err)
	}
	if latest != in.ExpectedVersion {
		return Artifact{}, conflict(latest)
	}
	first, err := s.store.ReadMeta(in.ID, 1)
	if err != nil {
		return Artifact{}, notFound(err)
	}
	var title string
	if in.Title != nil {
		if title, err = normalizeTitle(*in.Title); err != nil {
			return Artifact{}, err
		}
	} else {
		prev, err := s.store.ReadMeta(in.ID, latest)
		if err != nil {
			return Artifact{}, notFound(err)
		}
		title = prev.Title
	}
	next := latest + 1
	m := Meta{Title: title, CreatedAt: s.timestamp()}
	if err := s.store.Append(in.ID, next, m, in.HTML); err != nil {
		if errors.Is(err, ErrVersionMismatch) {
			// Another writer won the race.
			current, lerr := s.store.Latest(in.ID)
			if lerr != nil {
				return Artifact{}, notFound(lerr)
			}
			return Artifact{}, conflict(current)
		}
		return Artifact{}, notFound(err)
	}
	return Artifact{ID: in.ID, Version: next, Title: title, HTML: in.HTML, CreatedAt: first.CreatedAt, UpdatedAt: m.CreatedAt}, nil
}

// A cursor is base64url(last version listed || HMAC(artifact id, version)).
func (s *Service) cursor(id string, after int64) string {
	b := binary.BigEndian.AppendUint64(nil, uint64(after))
	mac := hmac.New(sha256.New, s.cursorKey)
	mac.Write(b)
	mac.Write([]byte(id))
	return base64.RawURLEncoding.EncodeToString(append(b, mac.Sum(nil)[:16]...))
}

func (s *Service) parseCursor(id, cursor string) (int64, error) {
	invalid := Errorf(InvalidRequest, "cursor is not valid for this artifact")
	b, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || len(b) != 24 {
		return 0, invalid
	}
	after := int64(binary.BigEndian.Uint64(b))
	// Comparing whole strings also rejects non-canonical encodings.
	if !hmac.Equal([]byte(cursor), []byte(s.cursor(id, after))) {
		return 0, invalid
	}
	return after, nil
}

func (s *Service) ListVersions(in ListInput) (Page, error) {
	limit := int64(DefaultLimit)
	if in.Limit != nil {
		limit = *in.Limit
	}
	if limit < 1 || limit > MaxLimit {
		return Page{}, Errorf(InvalidRequest, "limit must be an integer from 1 to %d", MaxLimit)
	}
	var after int64
	if in.Cursor != nil {
		var err error
		if after, err = s.parseCursor(in.ID, *in.Cursor); err != nil {
			return Page{}, err
		}
	}
	latest, err := s.store.Latest(in.ID)
	if err != nil {
		return Page{}, notFound(err)
	}
	page := Page{ID: in.ID, Versions: []VersionSummary{}}
	end := min(latest, after+limit)
	for v := after + 1; v <= end; v++ {
		m, err := s.store.ReadMeta(in.ID, v)
		if err != nil {
			return Page{}, notFound(err)
		}
		page.Versions = append(page.Versions, VersionSummary{Version: v, Title: m.Title, CreatedAt: m.CreatedAt})
	}
	if end < latest {
		c := s.cursor(in.ID, end)
		page.NextCursor = &c
	}
	return page, nil
}
