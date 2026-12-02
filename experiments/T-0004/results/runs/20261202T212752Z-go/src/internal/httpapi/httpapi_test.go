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

func TestHTTP(t *testing.T) {
	store, err := fsstore.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(httpapi.New(core.New(store, store.CursorKey())))
	defer srv.Close()

	do := func(method, path, body string, headers ...string) (*http.Response, string) {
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
		b, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		return res, string(b)
	}
	expect := func(status int, contains, method, path, body string, headers ...string) {
		t.Helper()
		res, got := do(method, path, body, headers...)
		if res.StatusCode != status || !strings.Contains(got, contains) {
			t.Errorf("%s %s %.80s %v: %d %.200s; want %d %s", method, path, body, headers, res.StatusCode, got, status, contains)
		}
		if status != 304 && res.Header.Get("Content-Type") != "application/json" {
			t.Errorf("%s %s: content type %q", method, path, res.Header.Get("Content-Type"))
		}
	}

	res, body := do("POST", "/artifacts", `{"title":" T ","html":"<p>&😀</p>"}`)
	var a core.Artifact
	if err := json.Unmarshal([]byte(body), &a); err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != 201 || res.Header.Get("ETag") != `"v1"` || a.Title != "T" || a.HTML != "<p>&😀</p>" {
		t.Fatalf("publish: %d %s", res.StatusCode, body)
	}
	p := "/artifacts/" + a.ID

	expect(200, `{"status":"ok"}`, "GET", "/healthz", "")
	for _, bad := range []string{``, `null`, `[]`, `{"title":"t"}`, `{"title":1,"html":"x"}`,
		`{"title":"t","html":null}`, `{"Title":"t","html":"x"}`, `{"title":"t","html":"x"}{}`,
		`{"title":"t","html":"\ud800"}`, `{"title":"t","html":"\udc00x"}`, "{\"title\":\"t\",\"html\":\"\xff\"}"} {
		expect(400, "invalid_request", "POST", "/artifacts", bad)
	}
	expect(201, `\\ud800`, "POST", "/artifacts", `{"title":"t","html":"\\ud800"}`)
	expect(413, "too_large", "POST", "/artifacts", `{"title":"t","html":"`+strings.Repeat("a", 1<<20+1)+`"}`)
	expect(413, "too_large", "POST", "/artifacts", strings.Repeat(" ", 9<<20))
	// A maximal document is accepted even when its encoding exceeds 2 MiB.
	expect(201, `"version":1`, "POST", "/artifacts", `{"title":"t","html":"`+strings.Repeat(`a`, 1<<20)+`"}`)

	for _, tag := range []string{`"v1"`, `W/"v1"`, `"x", "v1"`, `*`} {
		expect(304, "", "GET", p, "", "If-None-Match", tag)
		expect(304, "", "GET", p+"/versions/1", "", "If-None-Match", tag)
	}
	expect(200, `"version":1`, "GET", p, "", "If-None-Match", `"v2"`)

	expect(428, "precondition_required", "PUT", p, `{"html":"x"}`)
	expect(428, "precondition_required", "PUT", "/artifacts/missing0", `{"html":"x"}`)
	expect(400, "invalid_request", "PUT", p, `{"html":""}`)
	expect(413, "too_large", "PUT", p, `{"html":"`+strings.Repeat("a", 1<<20+1)+`"}`)
	for _, v := range []string{`0`, `-1`, `1.5`, `"1"`, `null`} {
		expect(400, "invalid_request", "PUT", p, `{"html":"x","expected_version":`+v+`}`)
	}
	for _, tag := range []string{`v1`, `W/"v1"`, `"v0"`, `"v01"`, `*`, `"v1", "v2"`, ``} {
		expect(400, "invalid_request", "PUT", p, `{"html":"x"}`, "If-Match", tag)
	}
	expect(400, "invalid_request", "PUT", p, `{"html":"x"}`, "If-Match", `"v1"`, "If-Match", `"v1"`)
	expect(400, "invalid_request", "PUT", p, `{"html":"x","expected_version":2}`, "If-Match", `"v1"`)
	expect(404, "not_found", "PUT", "/artifacts/missing0", `{"html":"x"}`, "If-Match", `"v1"`)
	expect(412, `"current_version":1`, "PUT", p, `{"html":"x"}`, "If-Match", `"v9"`)
	expect(412, "precondition_failed", "PUT", p, `{"html":"x","expected_version":9}`, "If-Match", `"v9"`)
	expect(409, `"current_version":1`, "PUT", p, `{"html":"x","expected_version":9}`)
	expect(200, `"version":2`, "PUT", p, `{"html":"x"}`, "If-Match", `"v1"`)
	expect(200, `"version":3`, "PUT", p, `{"html":"y","title":"U","expected_version":2}`)

	expect(200, `"version":1`, "GET", p+"/versions/1", "")
	expect(404, "not_found", "GET", p+"/versions/4", "")
	expect(404, "not_found", "GET", p+"/versions/99999999999999999999", "")
	for _, n := range []string{"0", "-1", "abc", "1.5", "+1"} {
		expect(400, "invalid_request", "GET", p+"/versions/"+n, "")
	}
	expect(200, `"next_cursor":null`, "GET", p+"/versions", "")
	expect(200, `"next_cursor":"`, "GET", p+"/versions?limit=2", "")
	for _, q := range []string{"limit=0", "limit=101", "limit=", "limit=a", "limit=1&limit=2", "cursor=", "cursor=abc"} {
		expect(400, "invalid_request", "GET", p+"/versions?"+q, "")
	}
	expect(404, "not_found", "GET", "/artifacts/missing0/versions", "")
	for _, path := range []string{"/", "/artifacts", "/artifacts/", p + "/", p + "/versions/", p + "/nope", "//artifacts/" + a.ID} {
		expect(404, "not_found", "GET", path, "")
	}
	expect(404, "not_found", "DELETE", p, "")
}
