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

// Limits.
const (
	MaxTitleRunes = 200
	MaxHTMLBytes  = 1 << 20
	DefaultLimit  = 20
	MaxLimit      = 100
)

// PublishInput is the input of publish_artifact.
type PublishInput struct {
	Title string
	HTML  string
}

// GetInput is the input of get_artifact. A nil Version means latest.
type GetInput struct {
	ID      string
	Version *int
}

// UpdateInput is the input of update_artifact. A nil Title keeps the previous one.
type UpdateInput struct {
	ID              string
	ExpectedVersion int
	HTML            string
	Title           *string
}

// ListInput is the input of list_versions. Nil fields were not supplied.
type ListInput struct {
	ID     string
	Limit  *int
	Cursor *string
}

// Service implements the capabilities.
type Service struct {
	store     Store
	cursorKey []byte
	now       func() time.Time
}

// New returns a service. cursorKey authenticates pagination cursors and must
// be stable for the lifetime of the stored data.
func New(store Store, cursorKey []byte) *Service {
	return &Service{store: store, cursorKey: cursorKey, now: time.Now}
}

func normalizeTitle(title string) (string, error) {
	if !utf8.ValidString(title) {
		return "", Invalid("title must be valid Unicode")
	}
	title = strings.TrimSpace(title)
	if title == "" {
		return "", Invalid("title must not be empty")
	}
	if utf8.RuneCountInString(title) > MaxTitleRunes {
		return "", Invalid(fmt.Sprintf("title must be at most %d characters", MaxTitleRunes))
	}
	return title, nil
}

func checkHTML(html string) error {
	if html == "" {
		return Invalid("html must not be empty")
	}
	if len(html) > MaxHTMLBytes {
		return &Error{Code: CodeTooLarge, Message: fmt.Sprintf("html must be at most %d bytes", MaxHTMLBytes)}
	}
	if !utf8.ValidString(html) {
		return Invalid("html must be valid UTF-8")
	}
	return nil
}

// ValidateContent checks the content fields of an update without applying it.
func (s *Service) ValidateContent(html string, title *string) error {
	if title != nil {
		if _, err := normalizeTitle(*title); err != nil {
			return err
		}
	}
	return checkHTML(html)
}

func (s *Service) timestamp() string {
	return s.now().UTC().Format(time.RFC3339)
}

// Publish creates a new artifact at version 1.
func (s *Service) Publish(in PublishInput) (Artifact, error) {
	title, err := normalizeTitle(in.Title)
	if err != nil {
		return Artifact{}, err
	}
	if err := checkHTML(in.HTML); err != nil {
		return Artifact{}, err
	}
	// Lowercase hex stays unique on case-insensitive filesystems.
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return Artifact{}, err
	}
	id := hex.EncodeToString(raw[:])
	rec := Record{Version: 1, Title: title, CreatedAt: s.timestamp()}
	if err := s.store.Create(id, rec, in.HTML); err != nil {
		return Artifact{}, err
	}
	return Artifact{ID: id, Version: 1, Title: title, HTML: in.HTML,
		CreatedAt: rec.CreatedAt, UpdatedAt: rec.CreatedAt}, nil
}

func translate(err error) error {
	if errors.Is(err, ErrNoRecord) {
		return NotFound("artifact or version not found")
	}
	return err
}

// Get returns the latest or a specific version.
func (s *Service) Get(in GetInput) (Artifact, error) {
	if in.Version != nil && *in.Version < 1 {
		return Artifact{}, Invalid("version must be an integer of at least 1")
	}
	var version int
	if in.Version != nil {
		version = *in.Version
	} else {
		latest, err := s.store.Latest(in.ID)
		if err != nil {
			return Artifact{}, translate(err)
		}
		version = latest
	}
	rec, html, err := s.store.Read(in.ID, version)
	if err != nil {
		return Artifact{}, translate(err)
	}
	first, err := s.store.Record(in.ID, 1)
	if err != nil {
		return Artifact{}, translate(err)
	}
	return Artifact{ID: in.ID, Version: rec.Version, Title: rec.Title, HTML: html,
		CreatedAt: first.CreatedAt, UpdatedAt: rec.CreatedAt}, nil
}

func conflict(latest int) *Error {
	return &Error{Code: CodeVersionConflict,
		Message:        fmt.Sprintf("expected version does not match current version %d", latest),
		CurrentVersion: latest}
}

// Update appends the next version if ExpectedVersion is the latest.
func (s *Service) Update(in UpdateInput) (Artifact, error) {
	if in.ExpectedVersion < 1 {
		return Artifact{}, Invalid("expected_version must be an integer of at least 1")
	}
	if err := s.ValidateContent(in.HTML, in.Title); err != nil {
		return Artifact{}, err
	}
	latest, err := s.store.Latest(in.ID)
	if err != nil {
		return Artifact{}, translate(err)
	}
	if latest != in.ExpectedVersion {
		return Artifact{}, conflict(latest)
	}
	first, err := s.store.Record(in.ID, 1)
	if err != nil {
		return Artifact{}, translate(err)
	}
	var title string
	if in.Title != nil {
		title, err = normalizeTitle(*in.Title)
		if err != nil {
			return Artifact{}, err
		}
	} else {
		// Versions are immutable, so this stays correct even if we lose the race below.
		prev, err := s.store.Record(in.ID, in.ExpectedVersion)
		if err != nil {
			return Artifact{}, translate(err)
		}
		title = prev.Title
	}
	rec := Record{Version: in.ExpectedVersion + 1, Title: title, CreatedAt: s.timestamp()}
	if err := s.store.Append(in.ID, rec, in.HTML); err != nil {
		var stale *StaleError
		if errors.As(err, &stale) {
			return Artifact{}, conflict(stale.Latest)
		}
		return Artifact{}, translate(err)
	}
	return Artifact{ID: in.ID, Version: rec.Version, Title: title, HTML: in.HTML,
		CreatedAt: first.CreatedAt, UpdatedAt: rec.CreatedAt}, nil
}

// ListVersions returns a page of version summaries, oldest first.
func (s *Service) ListVersions(in ListInput) (VersionPage, error) {
	limit := DefaultLimit
	if in.Limit != nil {
		limit = *in.Limit
		if limit < 1 || limit > MaxLimit {
			return VersionPage{}, Invalid(fmt.Sprintf("limit must be from 1 to %d", MaxLimit))
		}
	}
	after := 0
	if in.Cursor != nil {
		v, ok := s.decodeCursor(in.ID, *in.Cursor)
		if !ok {
			return VersionPage{}, Invalid("invalid cursor")
		}
		after = v
	}
	latest, err := s.store.Latest(in.ID)
	if err != nil {
		return VersionPage{}, translate(err)
	}
	end := min(latest, after+limit)
	page := VersionPage{ID: in.ID, Versions: []VersionSummary{}}
	for v := after + 1; v <= end; v++ {
		rec, err := s.store.Record(in.ID, v)
		if err != nil {
			return VersionPage{}, translate(err)
		}
		page.Versions = append(page.Versions, VersionSummary(rec))
	}
	if end < latest {
		c := s.encodeCursor(in.ID, end)
		page.NextCursor = &c
	}
	return page, nil
}

// A cursor is base64url(last version || truncated HMAC of artifact ID and version).
func (s *Service) encodeCursor(id string, after int) string {
	pos := binary.BigEndian.AppendUint64(nil, uint64(after))
	mac := hmac.New(sha256.New, s.cursorKey)
	mac.Write(pos)
	mac.Write([]byte(id))
	return base64.RawURLEncoding.EncodeToString(append(pos, mac.Sum(nil)[:16]...))
}

func (s *Service) decodeCursor(id, cursor string) (int, bool) {
	if len(cursor) != base64.RawURLEncoding.EncodedLen(24) {
		return 0, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || len(raw) != 24 {
		return 0, false
	}
	after := int(binary.BigEndian.Uint64(raw[:8]))
	// Comparing the re-encoding also rejects non-canonical base64.
	if after < 1 || !hmac.Equal([]byte(s.encodeCursor(id, after)), []byte(cursor)) {
		return 0, false
	}
	return after, true
}
