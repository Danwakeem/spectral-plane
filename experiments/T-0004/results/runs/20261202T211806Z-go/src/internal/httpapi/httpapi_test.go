package httpapi_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
	"artifacts/internal/httpapi"
)

type reply struct {
	status int
	header http.Header
	raw    string
	body   struct {
		ID      string     `json:"id"`
		Version int        `json:"version"`
		HTML    string     `json:"html"`
		Error   core.Error `json:"error"`
	}
}

func server(t *testing.T) func(method, path, body string, headers ...string) reply {
	t.Helper()
	store, err := fsstore.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(httpapi.New(core.New(store)))
	t.Cleanup(srv.Close)
	return func(method, path, body string, headers ...string) reply {
		t.Helper()
		req, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		for i := 0; i < len(headers); i += 2 {
			req.Header.Add(headers[i], headers[i+1])
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		r := reply{status: res.StatusCode, header: res.Header, raw: string(data)}
		if len(data) > 0 {
			if ct := res.Header.Get("Content-Type"); ct != "application/json" {
				t.Fatalf("%s %s: content type %q", method, path, ct)
			}
			if err := json.Unmarshal(data, &r.body); err != nil {
				t.Fatal(err)
			}
		}
		return r
	}
}

func TestHTTP(t *testing.T) {
	do := server(t)
	created := do("POST", "/artifacts", `{"title":"t","html":"<p>😀</p>"}`)
	if created.status != 201 || created.header.Get("ETag") != `"v1"` || created.body.HTML != "<p>😀</p>" {
		t.Fatalf("publish: %d %s", created.status, created.raw)
	}
	p := "/artifacts/" + created.body.ID
	missing := "/artifacts/0000000000000000"

	cases := []struct {
		method, path, body string
		headers            []string
		status             int
		code               core.Code
		current            int
	}{
		{method: "GET", path: "/healthz", status: 200},
		{method: "GET", path: p, status: 200},
		{method: "GET", path: p + "/versions/1", status: 200},
		{method: "GET", path: p + "/versions", status: 200},
		{method: "GET", path: p + "/versions/2", status: 404, code: "not_found"},
		{method: "GET", path: p + "/versions/99999999999999999999", status: 404, code: "not_found"},
		{method: "GET", path: p + "/versions/0", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions/-1", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions/x", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions?limit=0", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions?limit=101", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions?limit=", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions?limit=%2B5", status: 400, code: "invalid_request"},
		{method: "GET", path: p + "/versions?cursor=nope", status: 400, code: "invalid_request"},
		{method: "GET", path: missing + "/versions", status: 404, code: "not_found"},
		{method: "GET", path: missing, status: 404, code: "not_found"},
		{method: "GET", path: "/", status: 404, code: "not_found"},
		{method: "GET", path: p + "/", status: 404, code: "not_found"},
		{method: "GET", path: "//artifacts", status: 404, code: "not_found"},
		{method: "DELETE", path: p, status: 404, code: "not_found"},
		{method: "POST", path: "/artifacts", body: `{`, status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: `null`, status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: `{"title":1,"html":"x"}`, status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: `{"title":"t","html":null}`, status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: `{"title":"t","html":"\ud800"}`, status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: "{\"title\":\"t\",\"html\":\"\xff\"}", status: 400, code: "invalid_request"},
		{method: "POST", path: "/artifacts", body: `{"title":"t","html":"` + strings.Repeat("a", core.MaxHTMLBytes+1) + `"}`, status: 413, code: "too_large"},
		{method: "POST", path: "/artifacts", body: strings.Repeat(" ", httpapi.MaxBodyBytes+1), status: 413, code: "too_large"},

		{method: "PUT", path: p, body: `{"html":"x"}`, status: 428, code: "precondition_required"},
		{method: "PUT", path: missing, body: `{"html":"x"}`, status: 428, code: "precondition_required"},
		{method: "PUT", path: p, body: `{"html":""}`, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"` + strings.Repeat("a", core.MaxHTMLBytes+1) + `"}`, status: 413, code: "too_large"},
		{method: "PUT", path: missing, body: `{"html":"x","expected_version":1}`, status: 404, code: "not_found"},
		{method: "PUT", path: missing, body: `{"html":"x"}`, headers: []string{"If-Match", `"v1"`}, status: 404, code: "not_found"},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":0}`, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":"1"}`, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":1.5}`, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":null}`, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":7}`, status: 409, code: "version_conflict", current: 1},
		{method: "PUT", path: p, body: `{"html":"x"}`, headers: []string{"If-Match", `"v7"`}, status: 412, code: "precondition_failed", current: 1},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":7}`, headers: []string{"If-Match", `"v7"`}, status: 412, code: "precondition_failed", current: 1},
		{method: "PUT", path: p, body: `{"html":"x","expected_version":1}`, headers: []string{"If-Match", `"v2"`}, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x"}`, headers: []string{"If-Match", `W/"v1"`}, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x"}`, headers: []string{"If-Match", `*`}, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x"}`, headers: []string{"If-Match", `"v1", "v2"`}, status: 400, code: "invalid_request"},
		{method: "PUT", path: p, body: `{"html":"x"}`, headers: []string{"If-Match", `"v1"`, "If-Match", `"v1"`}, status: 400, code: "invalid_request"},
	}
	for _, c := range cases {
		r := do(c.method, c.path, c.body, c.headers...)
		if r.status != c.status || r.body.Error.Code != c.code || r.body.Error.CurrentVersion != c.current {
			t.Errorf("%s %s %.60s %v: got %d %.200s", c.method, c.path, c.body, c.headers, r.status, r.raw)
		}
	}

	for _, tag := range []string{`"v1"`, `W/"v1"`, `"v9", "v1"`, `*`} {
		for _, path := range []string{p, p + "/versions/1"} {
			r := do("GET", path, "", "If-None-Match", tag)
			if r.status != 304 || r.raw != "" || r.header.Get("ETag") != `"v1"` {
				t.Errorf("If-None-Match %s: %d %q", tag, r.status, r.raw)
			}
		}
	}

	if r := do("PUT", p, `{"html":"2"}`, "If-Match", `"v1"`); r.status != 200 || r.header.Get("ETag") != `"v2"` {
		t.Fatalf("If-Match update: %d %s", r.status, r.raw)
	}
	if r := do("PUT", p, `{"html":"3","expected_version":2}`); r.status != 200 || r.body.Version != 3 {
		t.Fatalf("body update: %d %s", r.status, r.raw)
	}
	if r := do("GET", p, "", "If-None-Match", `"v1"`); r.status != 200 || r.body.Version != 3 {
		t.Fatalf("stale If-None-Match: %d %s", r.status, r.raw)
	}
	r := do("GET", p+"/versions?limit=2", "")
	var page core.Page
	if err := json.Unmarshal([]byte(r.raw), &page); err != nil || page.NextCursor == nil {
		t.Fatalf("page: %s", r.raw)
	}
	r = do("GET", p+"/versions?limit=2&cursor="+*page.NextCursor, "")
	if r.status != 200 || !strings.Contains(r.raw, `"next_cursor":null`) {
		t.Fatalf("last page: %s", r.raw)
	}
}
