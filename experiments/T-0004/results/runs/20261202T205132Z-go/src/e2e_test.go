package main

import (
	"bufio"
	"encoding/json/v2"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

var binary string

func TestMain(m *testing.M) {
	dir, err := os.MkdirTemp("", "artifacts-e2e")
	if err != nil {
		panic(err)
	}
	binary = filepath.Join(dir, "artifacts")
	build := exec.Command("go", "build", "-o", binary, ".")
	build.Stderr = os.Stderr
	if err := build.Run(); err != nil {
		panic(err)
	}
	code := m.Run()
	os.RemoveAll(dir)
	os.Exit(code)
}

// startHTTP runs the server and returns its base URL and a SIGKILL function.
func startHTTP(t *testing.T, data string) (string, func()) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := strconv.Itoa(l.Addr().(*net.TCPAddr).Port)
	l.Close()
	cmd := exec.Command(binary, "http")
	cmd.Env = append(os.Environ(), "DATA_DIR="+data, "PORT="+port)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	kill := func() { cmd.Process.Kill(); cmd.Wait() }
	t.Cleanup(kill)
	base := "http://127.0.0.1:" + port
	for range 200 {
		if res, err := http.Get(base + "/healthz"); err == nil {
			res.Body.Close()
			return base, kill
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("server did not become ready")
	return "", nil
}

type result struct {
	status int
	header http.Header
	body   string
	json   map[string]any
}

// do sends a request; headers are name, value pairs.
func do(t *testing.T, method, url, body string, headers ...string) result {
	t.Helper()
	req, err := http.NewRequest(method, url, strings.NewReader(body))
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
	r := result{status: res.StatusCode, header: res.Header, body: string(b)}
	if len(b) > 0 {
		if res.Header.Get("Content-Type") != "application/json" {
			t.Fatalf("%s %s: content type %q", method, url, res.Header.Get("Content-Type"))
		}
		if err := json.Unmarshal(b, &r.json); err != nil {
			t.Fatalf("bad JSON %q: %v", b, err)
		}
	}
	return r
}

func expect(t *testing.T, r result, status int, code string) {
	t.Helper()
	got := ""
	if e, ok := r.json["error"].(map[string]any); ok {
		got, _ = e["code"].(string)
	}
	if r.status != status || got != code {
		t.Fatalf("got %d %q, want %d %q: %.200s", r.status, got, status, code, r.body)
	}
}

func TestHTTPContract(t *testing.T) {
	base, kill := startHTTP(t, filepath.Join(t.TempDir(), "new", "data"))
	defer kill()
	r := do(t, "POST", base+"/artifacts", `{"title":" a ","html":"<b>&</b>"}`)
	expect(t, r, 201, "")
	if r.header.Get("ETag") != `"v1"` || r.json["title"] != "a" {
		t.Fatal(r.body)
	}
	u := base + "/artifacts/" + r.json["id"].(string)
	missing := base + "/artifacts/00000000000000000000000000000000"

	for _, body := range []string{``, `[]`, `null`, `{`, `{"title":1,"html":"x"}`, `{"title":"t"}`,
		`{"title":"t","html":null}`, `{"title":"t","html":"\ud800"}`, "{\"title\":\"t\",\"html\":\"\xff\"}",
		`{"title":"t","html":"x"} x`, `{"Title":"t","html":"x"}`} {
		expect(t, do(t, "POST", base+"/artifacts", body), 400, "invalid_request")
	}
	expect(t, do(t, "POST", base+"/artifacts", `{"title":"t","html":"`+strings.Repeat("a", 1<<20+1)+`"}`), 413, "too_large")
	expect(t, do(t, "POST", base+"/artifacts", `{"title":"t","html":"`+strings.Repeat(`\u0001`, 1<<20)+`"}`), 201, "")
	expect(t, do(t, "POST", base+"/artifacts", strings.Repeat(" ", 9<<20)), 413, "too_large")

	for _, inm := range []string{`"v1"`, `W/"v1"`, `"x", "v1"`, `*`} {
		for _, url := range []string{u, u + "/versions/1"} {
			n := do(t, "GET", url, "", "If-None-Match", inm)
			if n.status != 304 || n.body != "" || n.header.Get("ETag") != `"v1"` {
				t.Fatalf("%s: %d", inm, n.status)
			}
		}
	}
	expect(t, do(t, "GET", u, "", "If-None-Match", `"v2"`), 200, "")
	expect(t, do(t, "GET", missing, "", "If-None-Match", `*`), 404, "not_found")

	body := `{"html":"x"}`
	expect(t, do(t, "PUT", u, body), 428, "precondition_required")
	expect(t, do(t, "PUT", missing, body), 428, "precondition_required")
	expect(t, do(t, "PUT", u, `{"html":""}`), 400, "invalid_request")
	expect(t, do(t, "PUT", u, `{"html":"x","expected_version":0}`), 400, "invalid_request")
	expect(t, do(t, "PUT", u, `{"html":"x","expected_version":1.5}`), 400, "invalid_request")
	expect(t, do(t, "PUT", u, `{"html":"x","expected_version":"1"}`), 400, "invalid_request")
	for _, bad := range []string{`v1`, `W/"v1"`, `*`, `"v1", "v2"`, `"v0"`, `"v01"`, `""`, ``} {
		expect(t, do(t, "PUT", u, body, "If-Match", bad), 400, "invalid_request")
	}
	expect(t, do(t, "PUT", u, `{"html":"x","expected_version":2}`, "If-Match", `"v1"`), 400, "invalid_request")
	expect(t, do(t, "PUT", missing, body, "If-Match", `"v1"`), 404, "not_found")
	for _, c := range []result{
		do(t, "PUT", u, body, "If-Match", `"v9"`),
		do(t, "PUT", u, `{"html":"x","expected_version":9}`, "If-Match", `"v9"`),
	} {
		expect(t, c, 412, "precondition_failed")
		if c.json["error"].(map[string]any)["current_version"] != 1.0 {
			t.Fatal(c.body)
		}
	}
	expect(t, do(t, "PUT", u, `{"html":"x","expected_version":1e30}`), 409, "version_conflict")
	ok := do(t, "PUT", u, body, "If-Match", `"v1"`)
	expect(t, ok, 200, "")
	if ok.header.Get("ETag") != `"v2"` {
		t.Fatal(ok.header)
	}
	expect(t, do(t, "PUT", u, `{"html":"y","expected_version":1}`), 409, "version_conflict")
	expect(t, do(t, "PUT", u, `{"html":"y","expected_version":2.0}`), 200, "")

	page := do(t, "GET", u+"/versions?limit=2", "")
	expect(t, page, 200, "")
	last := do(t, "GET", u+"/versions?limit=2&cursor="+page.json["next_cursor"].(string), "")
	if v, ok := last.json["next_cursor"]; !ok || v != nil || len(last.json["versions"].([]any)) != 1 {
		t.Fatal(last.body)
	}
	for _, q := range []string{"limit=0", "limit=101", "limit=", "limit=a", "limit=1&limit=2", "cursor=", "cursor=zz", "%zz"} {
		expect(t, do(t, "GET", u+"/versions?"+q, ""), 400, "invalid_request")
	}
	expect(t, do(t, "GET", missing+"/versions", ""), 404, "not_found")
	for _, n := range []string{"0", "-1", "a", "1.0"} {
		expect(t, do(t, "GET", u+"/versions/"+n, ""), 400, "invalid_request")
	}
	expect(t, do(t, "GET", u+"/versions/99999999999999999999", ""), 404, "not_found")
	for _, path := range []string{"/", "/nope", "/artifacts", "/artifacts/", "//artifacts", "/artifacts/..", "/healthz/"} {
		expect(t, do(t, "GET", base+path, ""), 404, "not_found")
	}
	expect(t, do(t, "DELETE", u, ""), 404, "not_found")
}

// rpc runs one MCP session and returns the decoded output lines.
func rpc(t *testing.T, data string, lines ...string) []map[string]any {
	t.Helper()
	cmd := exec.Command(binary, "mcp")
	cmd.Env = append(os.Environ(), "DATA_DIR="+data)
	cmd.Stdin = strings.NewReader(strings.Join(lines, "\n")) // no final newline
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var res []map[string]any
	s := bufio.NewScanner(strings.NewReader(string(out)))
	s.Buffer(nil, 32<<20)
	for s.Scan() {
		var m map[string]any
		if err := json.Unmarshal(s.Bytes(), &m); err != nil {
			t.Fatalf("non-JSON on stdout: %q", s.Text())
		}
		res = append(res, m)
	}
	return res
}

func toolCall(name, args string) string {
	return `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"` + name + `","arguments":` + args + `}}`
}

// Writes survive SIGKILL and are shared between the two adapters.
func TestDurabilityAcrossKillAndAdapters(t *testing.T) {
	data := t.TempDir()
	base, kill := startHTTP(t, data)
	r := do(t, "POST", base+"/artifacts", `{"title":"t","html":"one"}`)
	id := r.json["id"].(string)
	expect(t, do(t, "PUT", base+"/artifacts/"+id, `{"html":"two","expected_version":1}`), 200, "")
	kill()

	out := rpc(t, data, toolCall("update_artifact", `{"id":"`+id+`","expected_version":2,"html":"three"}`))
	if out[0]["result"].(map[string]any)["isError"] != false {
		t.Fatal(out)
	}
	base, _ = startHTTP(t, data)
	for n, html := range []string{"one", "two", "three"} {
		got := do(t, "GET", base+"/artifacts/"+id+"/versions/"+strconv.Itoa(n+1), "")
		if got.json["html"] != html {
			t.Fatal(got.body)
		}
	}
}

func TestMCPProtocol(t *testing.T) {
	out := rpc(t, t.TempDir(),
		`{"jsonrpc":"2.0","id":"i","method":"initialize","params":{"protocolVersion":"1999-01-01"}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","method":"unknown/notification"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"nope"}`,
		toolCall("nope", `{}`),
		toolCall("get_artifact", `{"id":"00000000000000000000000000000000"}`),
		toolCall("publish_artifact", `{"title":"t","html":"\ud800"}`),
		toolCall("publish_artifact", "{\"title\":\"t\",\"html\":\"\xff\"}"),
		toolCall("update_artifact", `{"id":"x","html":"h"}`),
		`garbage`,
		`[]`,
		toolCall("publish_artifact", `{"title":"t","html":"<p>"}`),
	)
	if len(out) != 11 {
		t.Fatalf("%d responses: %v", len(out), out)
	}
	init := out[0]["result"].(map[string]any)
	if out[0]["id"] != "i" || init["protocolVersion"] != "2025-06-18" {
		t.Fatal(out[0])
	}
	if len(out[1]["result"].(map[string]any)["tools"].([]any)) != 4 {
		t.Fatal(out[1])
	}
	rpcCode := func(i int, want float64) {
		if e, ok := out[i]["error"].(map[string]any); !ok || e["code"] != want {
			t.Fatalf("response %d: %v", i, out[i])
		}
	}
	rpcCode(2, -32601)
	rpcCode(3, -32602)
	rpcCode(8, -32700)
	rpcCode(9, -32600)
	for i, code := range map[int]string{4: "not_found", 5: "invalid_request", 6: "invalid_request", 7: "invalid_request"} {
		res := out[i]["result"].(map[string]any)
		e := res["structuredContent"].(map[string]any)["error"].(map[string]any)
		if res["isError"] != true || e["code"] != code {
			t.Fatalf("response %d: %v", i, out[i])
		}
	}
	res := out[10]["result"].(map[string]any)
	var text map[string]any
	if err := json.Unmarshal([]byte(res["content"].([]any)[0].(map[string]any)["text"].(string)), &text); err != nil {
		t.Fatal(err)
	}
	if res["isError"] != false || text["id"] != res["structuredContent"].(map[string]any)["id"] {
		t.Fatal(res)
	}
}
