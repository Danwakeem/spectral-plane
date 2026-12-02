package core_test

import (
	"math"
	"strings"
	"sync"
	"testing"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
)

func open(t *testing.T, dir string) *core.Service {
	t.Helper()
	s, err := fsstore.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	return core.New(s, s.CursorKey())
}

func ptr[T any](v T) *T { return &v }

func wantCode(t *testing.T, err error, code core.Code) *core.Error {
	t.Helper()
	e, ok := core.AsError(err)
	if !ok || e.Code != code {
		t.Fatalf("error = %v, want %s", err, code)
	}
	return e
}

func publish(t *testing.T, s *core.Service) core.Artifact {
	t.Helper()
	a, err := s.Publish(core.PublishInput{Title: "t", HTML: "<p>1</p>"})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestValidation(t *testing.T) {
	s := open(t, t.TempDir())
	max := strings.Repeat("a", core.MaxHTMLBytes)
	cases := []struct {
		name, title, html string
		code              core.Code
	}{
		{"empty title", "", "x", core.CodeInvalidRequest},
		{"blank title", " \t\n　", "x", core.CodeInvalidRequest},
		{"long title", strings.Repeat("é", 201), "x", core.CodeInvalidRequest},
		{"200 astral code points", " " + strings.Repeat("😀", 200) + " ", "x", ""},
		{"empty html", "t", "", core.CodeInvalidRequest},
		{"invalid utf-8", "t", "\xff", core.CodeInvalidRequest},
		{"max html", "t", max, ""},
		{"too large", "t", max + "a", core.CodeTooLarge},
		{"too large in bytes", "t", strings.Repeat("é", core.MaxHTMLBytes/2+1), core.CodeTooLarge},
	}
	for _, c := range cases {
		a, err := s.Publish(core.PublishInput{Title: c.title, HTML: c.html})
		if c.code != "" {
			wantCode(t, err, c.code)
			continue
		}
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		got, err := s.Get(core.GetInput{ID: a.ID})
		if err != nil || got.HTML != c.html || got.Title != strings.TrimSpace(c.title) {
			t.Fatalf("%s: round trip failed: %v", c.name, err)
		}
	}
	a := publish(t, s)
	_, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 0, HTML: "x"})
	wantCode(t, err, core.CodeInvalidRequest)
	_, err = s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: "x", Title: ptr(" ")})
	wantCode(t, err, core.CodeInvalidRequest)
	// Validation precedes not_found.
	_, err = s.Update(core.UpdateInput{ID: "missing0", ExpectedVersion: 1})
	wantCode(t, err, core.CodeInvalidRequest)
	_, err = s.Get(core.GetInput{ID: a.ID, Version: ptr(0)})
	wantCode(t, err, core.CodeInvalidRequest)
	for _, limit := range []int{-1, 0, 101} {
		_, err = s.ListVersions(core.ListInput{ID: a.ID, Limit: ptr(limit)})
		wantCode(t, err, core.CodeInvalidRequest)
	}
}

func TestNotFound(t *testing.T) {
	s := open(t, t.TempDir())
	a := publish(t, s)
	for _, id := range []string{"missing0", "", "..", "../../etc", strings.ToUpper(a.ID)} {
		_, err := s.Get(core.GetInput{ID: id})
		wantCode(t, err, core.CodeNotFound)
		_, err = s.Update(core.UpdateInput{ID: id, ExpectedVersion: 1, HTML: "x"})
		wantCode(t, err, core.CodeNotFound)
		_, err = s.ListVersions(core.ListInput{ID: id})
		wantCode(t, err, core.CodeNotFound)
	}
	for _, v := range []int{2, math.MaxInt} {
		_, err := s.Get(core.GetInput{ID: a.ID, Version: ptr(v)})
		wantCode(t, err, core.CodeNotFound)
	}
}

func TestUpdateAndHistory(t *testing.T) {
	s := open(t, t.TempDir())
	a := publish(t, s)
	b, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: "two\r\n\x00"})
	if err != nil || b.Version != 2 || b.Title != "t" || b.CreatedAt != a.CreatedAt {
		t.Fatalf("update: %+v %v", b, err)
	}
	c, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 2, HTML: "three", Title: ptr(" new ")})
	if err != nil || c.Title != "new" {
		t.Fatalf("update: %+v %v", c, err)
	}
	for _, stale := range []int{1, 2, 4} {
		_, err = s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: stale, HTML: "x"})
		if e := wantCode(t, err, core.CodeVersionConflict); e.CurrentVersion != 3 {
			t.Fatalf("current_version = %d", e.CurrentVersion)
		}
	}
	old, err := s.Get(core.GetInput{ID: a.ID, Version: ptr(2)})
	if err != nil || old.HTML != "two\r\n\x00" || old.Title != "t" {
		t.Fatalf("old version: %+v %v", old, err)
	}
}

func TestPagination(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a, other := publish(t, s), publish(t, s)
	for v := 1; v < 25; v++ {
		if _, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: v, HTML: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	first, err := s.ListVersions(core.ListInput{ID: a.ID})
	if err != nil || len(first.Versions) != 20 || first.NextCursor == nil {
		t.Fatalf("first page: %+v %v", first, err)
	}
	// A cursor survives a restart.
	s = open(t, dir)
	rest, err := s.ListVersions(core.ListInput{ID: a.ID, Cursor: first.NextCursor, Limit: ptr(5)})
	if err != nil || len(rest.Versions) != 5 || rest.Versions[0].Version != 21 || rest.NextCursor != nil {
		t.Fatalf("second page: %+v %v", rest, err)
	}
	c := *first.NextCursor
	for _, bad := range []string{"", "x", c + "A", c[:len(c)-1], "B" + c[1:], c + "\n"} {
		_, err = s.ListVersions(core.ListInput{ID: a.ID, Cursor: &bad})
		wantCode(t, err, core.CodeInvalidRequest)
	}
	_, err = s.ListVersions(core.ListInput{ID: other.ID, Cursor: &c})
	wantCode(t, err, core.CodeInvalidRequest)
}

func TestConcurrentUpdates(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a := publish(t, s)
	const rounds, writers = 10, 20
	for v := 1; v <= rounds; v++ {
		var wg sync.WaitGroup
		var mu sync.Mutex
		winners := []string{}
		for i := range writers {
			wg.Go(func() {
				html := strings.Repeat("x", i+1)
				_, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: v, HTML: html})
				if err == nil {
					mu.Lock()
					winners = append(winners, html)
					mu.Unlock()
				} else if e, ok := core.AsError(err); !ok || e.Code != core.CodeVersionConflict || e.CurrentVersion != v+1 {
					t.Errorf("loser: %v", err)
				}
			})
		}
		wg.Wait()
		if len(winners) != 1 {
			t.Fatalf("round %d: %d winners", v, len(winners))
		}
		got, err := s.Get(core.GetInput{ID: a.ID})
		if err != nil || got.Version != v+1 || got.HTML != winners[0] {
			t.Fatalf("acknowledged write lost: %v", err)
		}
	}
}

func TestDurabilityAcrossReopen(t *testing.T) {
	dir := t.TempDir() + "/nested/data"
	a := publish(t, open(t, dir))
	b, err := open(t, dir).Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: "<b>2</b>"})
	if err != nil {
		t.Fatal(err)
	}
	s := open(t, dir)
	got, err := s.Get(core.GetInput{ID: a.ID})
	if err != nil || got != b {
		t.Fatalf("got %+v %v", got, err)
	}
	got, err = s.Get(core.GetInput{ID: a.ID, Version: ptr(1)})
	if err != nil || got != a {
		t.Fatalf("got %+v %v", got, err)
	}
}
