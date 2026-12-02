package core_test

import (
	"errors"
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

func wantCode(t *testing.T, err error, code core.Code) *core.Error {
	t.Helper()
	var e *core.Error
	if !errors.As(err, &e) || e.Code != code {
		t.Fatalf("got error %v, want %s", err, code)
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

func ptr[T any](v T) *T { return &v }

func TestValidation(t *testing.T) {
	s := open(t, t.TempDir())
	big := strings.Repeat("a", core.MaxHTMLBytes)
	for name, c := range map[string]struct {
		title, html string
		code        core.Code
	}{
		"blank title":   {" \t　", "x", core.InvalidRequest},
		"long title":    {strings.Repeat("é", 201), "x", core.InvalidRequest},
		"bad utf8":      {"\xff", "x", core.InvalidRequest},
		"empty html":    {"t", "", core.InvalidRequest},
		"bad html utf8": {"t", "\xff", core.InvalidRequest},
		"big html":      {"t", big + "a", core.TooLarge},
		"big multibyte": {"t", strings.Repeat("é", core.MaxHTMLBytes/2+1), core.TooLarge},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := s.Publish(core.PublishInput{Title: c.title, HTML: c.html})
			wantCode(t, err, c.code)
		})
	}
	a, err := s.Publish(core.PublishInput{Title: "  " + strings.Repeat("😀", 200) + "\n", HTML: big})
	if err != nil || a.Title != strings.Repeat("😀", 200) {
		t.Fatalf("limits rejected: %v", err)
	}
	_, err = s.Update(core.UpdateInput{ID: "missing0", ExpectedVersion: 0, HTML: "x"})
	wantCode(t, err, core.InvalidRequest)
	_, err = s.Update(core.UpdateInput{ID: "missing0", ExpectedVersion: 1, HTML: "x"})
	wantCode(t, err, core.NotFound)
	_, err = s.Get(core.GetInput{ID: a.ID, Version: ptr[int64](0)})
	wantCode(t, err, core.InvalidRequest)
	_, err = s.Get(core.GetInput{ID: a.ID, Version: ptr[int64](2)})
	wantCode(t, err, core.NotFound)
	for _, id := range []string{"", "..", "../../etc/passwd", strings.ToUpper(a.ID)} {
		_, err = s.Get(core.GetInput{ID: id})
		wantCode(t, err, core.NotFound)
	}
	for _, limit := range []int64{0, 101} {
		_, err = s.ListVersions(core.ListInput{ID: a.ID, Limit: &limit})
		wantCode(t, err, core.InvalidRequest)
	}
}

func TestUpdateConflictAndDurability(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a := publish(t, s)
	html := "<p>\r\n\x00 ünï <&>  </p>\n"
	b, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: html})
	if err != nil || b.Version != 2 || b.Title != "t" || !b.CreatedAt.Equal(a.CreatedAt) {
		t.Fatalf("update: %+v %v", b, err)
	}
	_, err = s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 1, HTML: "x"})
	if e := wantCode(t, err, core.VersionConflict); e.CurrentVersion != 2 {
		t.Fatalf("current_version = %d", e.CurrentVersion)
	}
	if _, err = s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: 2, HTML: "3", Title: ptr(" new ")}); err != nil {
		t.Fatal(err)
	}

	s = open(t, dir) // restart
	got, err := s.Get(core.GetInput{ID: a.ID, Version: ptr[int64](2)})
	if err != nil || got.HTML != html || got.Title != "t" {
		t.Fatalf("reopen: %+v %v", got, err)
	}
	latest, err := s.Get(core.GetInput{ID: a.ID})
	if err != nil || latest.Version != 3 || latest.Title != "new" {
		t.Fatalf("latest: %+v %v", latest, err)
	}
}

func TestPagination(t *testing.T) {
	dir := t.TempDir()
	s := open(t, dir)
	a, other := publish(t, s), publish(t, s)
	for v := int64(1); v < 5; v++ {
		if _, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: v, HTML: "x"}); err != nil {
			t.Fatal(err)
		}
	}
	var seen []int64
	var cursor *string
	var first string
	for {
		p, err := s.ListVersions(core.ListInput{ID: a.ID, Limit: ptr[int64](2), Cursor: cursor})
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range p.Versions {
			seen = append(seen, v.Version)
		}
		if cursor = p.NextCursor; cursor == nil {
			break
		}
		if first == "" {
			first = *cursor
			s = open(t, dir) // cursors survive restarts
		}
	}
	if len(seen) != 5 || seen[0] != 1 || seen[4] != 5 {
		t.Fatalf("seen %v", seen)
	}
	for _, c := range []string{"", "junk", first + "A", first[:len(first)-1], "BBBB" + first[4:]} {
		_, err := s.ListVersions(core.ListInput{ID: a.ID, Cursor: &c})
		wantCode(t, err, core.InvalidRequest)
	}
	_, err := s.ListVersions(core.ListInput{ID: other.ID, Cursor: &first})
	wantCode(t, err, core.InvalidRequest)
}

func TestConcurrentUpdates(t *testing.T) {
	s := open(t, t.TempDir())
	a := publish(t, s)
	for version := int64(1); version <= 10; version++ {
		var wg sync.WaitGroup
		results := make(chan error, 32)
		for range cap(results) {
			wg.Go(func() {
				_, err := s.Update(core.UpdateInput{ID: a.ID, ExpectedVersion: version, HTML: "x"})
				results <- err
			})
		}
		wg.Wait()
		close(results)
		wins := 0
		for err := range results {
			if err == nil {
				wins++
			} else {
				wantCode(t, err, core.VersionConflict)
			}
		}
		if wins != 1 {
			t.Fatalf("version %d: %d winners", version, wins)
		}
	}
}
