// Package core implements the four artifact capabilities and every business
// rule. It knows nothing about HTTP or JSON-RPC.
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
	MaxTitleCodePoints = 200
	MaxHTMLBytes       = 1 << 20
	DefaultLimit       = 20
	MaxLimit           = 100
)

// Code identifies a class of capability error.
type Code string

const (
	CodeInvalidRequest       Code = "invalid_request"
	CodeTooLarge             Code = "too_large"
	CodeNotFound             Code = "not_found"
	CodeVersionConflict      Code = "version_conflict"
	CodePreconditionFailed   Code = "precondition_failed"
	CodePreconditionRequired Code = "precondition_required"
)

// Error is a capability error. CurrentVersion is set (non-zero) on conflicts.
type Error struct {
	Code           Code   `json:"code"`
	Message        string `json:"message"`
	CurrentVersion int    `json:"current_version,omitempty"`
}

func (e *Error) Error() string { return string(e.Code) + ": " + e.Message }

// Invalid returns an invalid_request error.
func Invalid(format string, args ...any) *Error {
	return &Error{Code: CodeInvalidRequest, Message: fmt.Sprintf(format, args...)}
}

// NotFound returns a not_found error.
func NotFound(message string) *Error {
	return &Error{Code: CodeNotFound, Message: message}
}

func conflict(current int) *Error {
	return &Error{
		Code:           CodeVersionConflict,
		Message:        "expected_version does not match the latest version",
		CurrentVersion: current,
	}
}

// Artifact is one version of an artifact.
type Artifact struct {
	ID        string    `json:"id"`
	Version   int       `json:"version"`
	Title     string    `json:"title"`
	HTML      string    `json:"html"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// VersionSummary describes a version without its content.
type VersionSummary struct {
	Version   int       `json:"version"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

// Page is a page of version summaries, oldest first.
type Page struct {
	ID         string           `json:"id"`
	Versions   []VersionSummary `json:"versions"`
	NextCursor *string          `json:"next_cursor"`
}

type PublishInput struct {
	Title string
	HTML  string
}

type GetInput struct {
	ID      string
	Version *int // nil means latest
}

type UpdateInput struct {
	ID              string
	ExpectedVersion int
	HTML            string
	Title           *string // nil keeps the previous title
}

type ListInput struct {
	ID     string
	Limit  *int    // nil means DefaultLimit
	Cursor *string // nil starts at version 1
}

// Service implements the capabilities over a Store.
type Service struct {
	store Store
	now   func() time.Time
}

// New returns a Service backed by store.
func New(store Store) *Service {
	return &Service{store: store, now: time.Now}
}

// Publish creates version 1 of a new artifact.
func (s *Service) Publish(in PublishInput) (Artifact, error) {
	title, err := normalizeTitle(in.Title)
	if err != nil {
		return Artifact{}, err
	}
	if err := validateHTML(in.HTML); err != nil {
		return Artifact{}, err
	}
	rev := Revision{
		RevisionInfo: RevisionInfo{Title: title, CreatedAt: s.now().UTC()},
		HTML:         in.HTML,
	}
	for range 3 {
		id, err := newID()
		if err != nil {
			return Artifact{}, err
		}
		err = s.store.Create(id, rev)
		if errors.Is(err, ErrExists) {
			continue
		}
		if err != nil {
			return Artifact{}, err
		}
		return artifact(id, 1, rev, rev.CreatedAt), nil
	}
	return Artifact{}, errors.New("could not allocate a unique id")
}

// Get returns the latest version or a specific one.
func (s *Service) Get(in GetInput) (Artifact, error) {
	if in.Version != nil && *in.Version < 1 {
		return Artifact{}, Invalid("version must be an integer >= 1")
	}
	latest, err := s.latest(in.ID)
	if err != nil {
		return Artifact{}, err
	}
	version := latest
	if in.Version != nil {
		if *in.Version > latest {
			return Artifact{}, NotFound("version not found")
		}
		version = *in.Version
	}
	first, err := s.store.Info(in.ID, 1)
	if err != nil {
		return Artifact{}, err
	}
	rev, err := s.store.Read(in.ID, version)
	if err != nil {
		return Artifact{}, err
	}
	return artifact(in.ID, version, rev, first.CreatedAt), nil
}

// ValidateContent checks the content fields of an update without performing it.
// Adapters use it when they must report validation errors ahead of a
// transport-level precondition.
func (s *Service) ValidateContent(title *string, html string) error {
	if title != nil {
		if _, err := normalizeTitle(*title); err != nil {
			return err
		}
	}
	return validateHTML(html)
}

// Update appends the next version if ExpectedVersion is the latest version.
func (s *Service) Update(in UpdateInput) (Artifact, error) {
	if err := s.ValidateContent(in.Title, in.HTML); err != nil {
		return Artifact{}, err
	}
	if in.ExpectedVersion < 1 {
		return Artifact{}, Invalid("expected_version must be an integer >= 1")
	}
	latest, err := s.latest(in.ID)
	if err != nil {
		return Artifact{}, err
	}
	if latest != in.ExpectedVersion {
		return Artifact{}, conflict(latest)
	}
	first, err := s.store.Info(in.ID, 1)
	if err != nil {
		return Artifact{}, err
	}
	var title string
	if in.Title != nil {
		title, err = normalizeTitle(*in.Title)
	} else {
		// Versions are immutable, so this cannot change before Append.
		var prev RevisionInfo
		prev, err = s.store.Info(in.ID, latest)
		title = prev.Title
	}
	if err != nil {
		return Artifact{}, err
	}
	rev := Revision{
		RevisionInfo: RevisionInfo{Title: title, CreatedAt: s.now().UTC()},
		HTML:         in.HTML,
	}
	if err := s.store.Append(in.ID, in.ExpectedVersion, rev); err != nil {
		var stale *StaleError
		if errors.As(err, &stale) {
			return Artifact{}, conflict(stale.Latest)
		}
		return Artifact{}, err
	}
	return artifact(in.ID, in.ExpectedVersion+1, rev, first.CreatedAt), nil
}

// ListVersions returns version summaries, oldest first.
func (s *Service) ListVersions(in ListInput) (Page, error) {
	limit := DefaultLimit
	if in.Limit != nil {
		limit = *in.Limit
	}
	if limit < 1 || limit > MaxLimit {
		return Page{}, Invalid("limit must be an integer from 1 to %d", MaxLimit)
	}
	start := 1
	if in.Cursor != nil {
		v, ok := s.decodeCursor(in.ID, *in.Cursor)
		if !ok {
			return Page{}, Invalid("cursor is not valid for this artifact")
		}
		start = v
	}
	latest, err := s.latest(in.ID)
	if err != nil {
		return Page{}, err
	}
	page := Page{ID: in.ID, Versions: []VersionSummary{}}
	v := start
	for ; v <= latest && len(page.Versions) < limit; v++ {
		info, err := s.store.Info(in.ID, v)
		if err != nil {
			return Page{}, err
		}
		page.Versions = append(page.Versions, VersionSummary{Version: v, Title: info.Title, CreatedAt: info.CreatedAt})
	}
	if v <= latest {
		c := s.encodeCursor(in.ID, v)
		page.NextCursor = &c
	}
	return page, nil
}

func (s *Service) latest(id string) (int, error) {
	latest, err := s.store.Latest(id)
	if errors.Is(err, ErrNotFound) {
		return 0, NotFound("artifact not found")
	}
	return latest, err
}

// A cursor is the next version number plus a MAC binding it to the artifact,
// so that only strings this service issued are accepted.
func (s *Service) encodeCursor(id string, version int) string {
	b := binary.BigEndian.AppendUint64(nil, uint64(version))
	mac := hmac.New(sha256.New, s.store.CursorKey())
	mac.Write(b)
	mac.Write([]byte(id))
	return base64.RawURLEncoding.EncodeToString(append(b, mac.Sum(nil)[:16]...))
}

func (s *Service) decodeCursor(id, cursor string) (int, bool) {
	b, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || len(b) != 24 {
		return 0, false
	}
	version := int(binary.BigEndian.Uint64(b[:8]))
	// Comparing the whole encoding also rejects non-canonical spellings.
	return version, hmac.Equal([]byte(cursor), []byte(s.encodeCursor(id, version)))
}

func artifact(id string, version int, rev Revision, createdAt time.Time) Artifact {
	return Artifact{
		ID: id, Version: version, Title: rev.Title, HTML: rev.HTML,
		CreatedAt: createdAt, UpdatedAt: rev.CreatedAt,
	}
}

func normalizeTitle(title string) (string, error) {
	if !utf8.ValidString(title) {
		return "", Invalid("title must be valid Unicode")
	}
	title = strings.TrimSpace(title)
	if title == "" {
		return "", Invalid("title must not be empty")
	}
	if utf8.RuneCountInString(title) > MaxTitleCodePoints {
		return "", Invalid("title must be at most %d characters", MaxTitleCodePoints)
	}
	return title, nil
}

func validateHTML(html string) error {
	if html == "" {
		return Invalid("html must be a non-empty string")
	}
	if len(html) > MaxHTMLBytes {
		return &Error{Code: CodeTooLarge, Message: fmt.Sprintf("html must be at most %d bytes", MaxHTMLBytes)}
	}
	if !utf8.ValidString(html) {
		return Invalid("html must be valid UTF-8")
	}
	return nil
}

// newID returns 128 random bits in lower-case hex. Lower case only, so that
// ids stay distinct on case-insensitive filesystems.
func newID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
