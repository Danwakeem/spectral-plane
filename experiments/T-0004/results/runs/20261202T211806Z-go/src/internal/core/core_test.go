package core_test

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
)

func open(t *testing.T, dir string) *core.Service {
	t.Helper()
	store, err := fsstore.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	return core.New(store)
}

func ptr[T any](v T) *T { return &v }

func wantCode(t *testing.T, err error, code core.Code) *core.Error {
	t.Helper()
	var ce *core.Error
	if !errors.As(err, &ce) || ce.Code != code {
		t.Fatalf("error = %v, want code %s", err, code)
	}
	return ce
}

func publish(t *testing.T, s *core.Service) core.Artifact {
	t.Helper()
	a, err := s.Publish(core.PublishInput{Title: "t", HTML: "<p>1</p>"})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestPublishValidation(t *testing.T) {
	s := open(t, t.TempDir())
	cases := []struct {
		name, title, html string
		code              core.Code // empty means success
	}{
		{"ok", "t", "x", ""},
		{"empty title", "", "x", core.CodeInvalidRequest},
		{"blank title", " \t\n　", "x", core.CodeInvalidRequest},
		{"200 code points", strings.Repeat("😀", 200), "x", ""},
		{"201 code points", strings.Repeat("é", 201), "x", core.CodeInvalidRequest},
		{"trimmed to 200", "  " + strings.Repeat("a", 200) + "  ", "x", ""},
		{"empty html", "t", "", core.CodeInvalidRequest},
		{"max html", "t", strings.Repeat("a", core.MaxHTMLBytes), ""},
		{"html too large", "t", strings.Repeat("a", core.MaxHTMLBytes+1), core.CodeTooLarge},
		{"limit is bytes", "t", strings.Repeat("é", core.MaxHTMLBytes/2+1), core.CodeTooLarge},
		{"invalid utf-8", "t", "\xff", core.CodeInvalidRequest},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a, err := s.Publish(core.PublishInput{Title: c.title, HTML: c.html})
			if c.code != "" {
				wantCode(t, err, c.code)
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if a.Title != strings.TrimSpace(c.title) || a.HTML != c.html || a.Version != 1 {
				t.Fatalf("unexpected artifact: version %d title %q", a.Version, a.Title)
			}
		})
	}
}

func TestVersioning(t *testing.T) {
	s := open(t, t.TempDir())
	v1 := publish(t, s)
	html := "line\r\n\x00 <script>&</script>\n"
	v2, err := s.Update(core.UpdateInput{ID: v1.ID, ExpectedVersion: 1, HTML: html})
	if err != nil {
		t.Fatal(err)
	}
	if v2.Version != 2 || v2.Title != "t" || !v2.CreatedAt.Equal(v1.CreatedAt) || v2.UpdatedAt.Before(v1.UpdatedAt) {
		t.Fatalf("v2 = %+v", v2)
	}
	v3, err := s.Update(core.UpdateInput{ID: v1.ID, ExpectedVersion: 2, HTML: "3", Title: ptr("  new ")})
	if err != nil || v3.Title != "new" {
		t.Fatalf("v3 = %+v, %v", v3, err)
	}
	got, err := s.Get(core.GetInput{ID: v1.ID, Version: ptr(2)})
	if err != nil || got.HTML != html || got.Title != "t" || !got.UpdatedAt.Equal(v2.UpdatedAt) {
		t.Fatalf("get v2 = %+v, %v", got, err)
	}
	latest, err := s.Get(core.GetInput{ID: v1.ID})
	if err != nil || latest.Version != 3 {
		t.Fatalf("latest = %+v, %v", latest, err)
	}

	for _, stale := range []int{1, 2, 4} {
		_, err := s.Update(core.UpdateInput{ID: v1.ID, ExpectedVersion: stale, HTML: "x"})
		if ce := wantCode(t, err, core.CodeVersionConflict); ce.CurrentVersion != 3 {
			t.Fatalf("current_version = %d", ce.CurrentVersion)
		}
	}
	_, err = s.Get(core.GetInput{ID: v1.ID, Version: ptr(4)})
	wantCode(t, err, core.CodeNotFound)
	_, err = s.Get(core.GetInput{ID: v1.ID, Version: ptr(0)})
	wantCode(t, err, core.CodeInvalidRequest)
}

func TestUpdatePrecedenceAndUnknownIDs(t *testing.T) {
	s := open(t, t.TempDir())
	a := publish(t, s)
	ids := []string{"", "short", "0000000000000000", "../../etc/passwd", ".."}
	if upper := strings.ToUpper(a.ID); upper != a.ID {
		ids = append(ids, upper)
	}
	for _, id := range ids {
		_, err := s.Get(core.GetInput{ID: id})
		wantCode(t, err, core.CodeNotFound)
		_, err = s.Update(core.UpdateInput{ID: id, ExpectedVersion: 1, HTML: "x"})
		wantCode(t, err, core.CodeNotFound)
		_, err = s.ListVersions(core.ListInput{ID: id})
		wantCode(t, err, core.CodeNotFound)
		// Validation comes before existence.
		_, err = s.Update(core.UpdateInput{ID: id, ExpectedVersion: 0, HTML: "x"})
		wantCode(t, err, core.CodeInvalidRequest)
	}
	_, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 9, HTML: "x", Title: ptr(" ")})
	wantCode(t, err, core.CodeInvalidRequest)
}

func TestListVersions(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a, other := publish(t, s), publish(t, s)
	for v := 1; v < 45; v++ {
		if _, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: v, HTML: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	page, err := s.ListVersions(core.ListInput{ID: a.ID})
	if err != nil || len(page.Versions) != core.DefaultLimit || page.NextCursor == nil {
		t.Fatalf("first page = %+v, %v", page, err)
	}
	first := *page.NextCursor

	// Cursors remain valid after a restart.
	s = open(t, dir)
	next := 21
	for cursor := page.NextCursor; cursor != nil; {
		page, err = s.ListVersions(core.ListInput{ID: a.ID, Cursor: cursor, Limit: ptr(12)})
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range page.Versions {
			if v.Version != next {
				t.Fatalf("version %d, want %d", v.Version, next)
			}
			next++
		}
		cursor = page.NextCursor
	}
	if next != 46 {
		t.Fatalf("stopped before %d", next)
	}
	exact, err := s.ListVersions(core.ListInput{ID: a.ID, Limit: ptr(45)})
	if err != nil || exact.NextCursor != nil {
		t.Fatalf("exact page has a cursor: %v", err)
	}

	for _, limit := range []int{0, -1, 101} {
		_, err := s.ListVersions(core.ListInput{ID: a.ID, Limit: &limit})
		wantCode(t, err, core.CodeInvalidRequest)
	}
	for _, c := range []string{"", "21", "garbage", first + "\n", first + "=", "B" + first[1:]} {
		_, err := s.ListVersions(core.ListInput{ID: a.ID, Cursor: &c})
		wantCode(t, err, core.CodeInvalidRequest)
	}
	_, err = s.ListVersions(core.ListInput{ID: other.ID, Cursor: &first})
	wantCode(t, err, core.CodeInvalidRequest)
}

func TestConcurrentUpdates(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a := publish(t, s)
	const rounds, writers = 20, 16
	for v := 1; v <= rounds; v++ {
		var wg sync.WaitGroup
		errs := make([]error, writers)
		for i := range writers {
			wg.Go(func() {
				_, errs[i] = s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: v, HTML: strings.Repeat("w", i+1)})
			})
		}
		wg.Wait()
		winner := -1
		for i, err := range errs {
			if err == nil {
				if winner >= 0 {
					t.Fatalf("round %d: two winners", v)
				}
				winner = i
			} else if ce := wantCode(t, err, core.CodeVersionConflict); ce.CurrentVersion != v+1 {
				t.Fatalf("current_version = %d, want %d", ce.CurrentVersion, v+1)
			}
		}
		if winner < 0 {
			t.Fatalf("round %d: no winner", v)
		}
		got, err := s.Get(core.GetInput{ID: a.ID, Version: ptr(v + 1)})
		if err != nil || len(got.HTML) != winner+1 {
			t.Fatalf("round %d: acknowledged write lost: %v", v, err)
		}
	}
	got, err := open(t, dir).Get(core.GetInput{ID: a.ID})
	if err != nil || got.Version != rounds+1 {
		t.Fatalf("after reopen: %d, %v", got.Version, err)
	}
}

func TestDurabilityAndLeftovers(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "missing", "data")
	s := open(t, dir)
	a := publish(t, s)

	// Simulate a crash part way through a write.
	junk := filepath.Join(dir, "tmp", "rev-partial")
	if err := os.WriteFile(junk, []byte(`{"title":`), 0o600); err != nil {
		t.Fatal(err)
	}
	s = open(t, dir)
	if _, err := os.Stat(junk); !os.IsNotExist(err) {
		t.Fatal("staging leftovers not removed")
	}
	got, err := s.Get(core.GetInput{ID: a.ID})
	if err != nil || got.HTML != a.HTML || got.Title != a.Title || !got.CreatedAt.Equal(a.CreatedAt) {
		t.Fatalf("after reopen: %+v, %v", got, err)
	}
	if _, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: "2"}); err != nil {
		t.Fatal(err)
	}
}
