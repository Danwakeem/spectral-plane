package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// The test binary doubles as the service so that it can be killed for real.
func TestMain(m *testing.M) {
	if os.Getenv("RUN_AS_SERVICE") == "1" {
		main()
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func command(mode, dir string, env ...string) *exec.Cmd {
	cmd := exec.Command(os.Args[0], mode)
	cmd.Env = append(os.Environ(), append(env, "RUN_AS_SERVICE=1", "DATA_DIR="+dir)...)
	cmd.Stderr = os.Stderr
	return cmd
}

func startHTTP(t *testing.T, dir string) (base string, kill func()) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	_, port, _ := net.SplitHostPort(ln.Addr().String())
	ln.Close()
	cmd := command("http", dir, "PORT="+port)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	kill = func() { cmd.Process.Kill(); cmd.Wait() } // SIGKILL
	t.Cleanup(kill)
	base = "http://127.0.0.1:" + port
	for range 500 {
		if res, err := http.Get(base + "/healthz"); err == nil {
			res.Body.Close()
			return base, kill
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("server did not start")
	return
}

type reply struct {
	ID     any `json:"id"`
	Result struct {
		ProtocolVersion string `json:"protocolVersion"`
		Tools           []struct {
			Name        string         `json:"name"`
			InputSchema map[string]any `json:"inputSchema"`
		} `json:"tools"`
		Content []struct {
			Type, Text string
		} `json:"content"`
		StructuredContent json.RawMessage `json:"structuredContent"`
		IsError           bool            `json:"isError"`
	} `json:"result"`
	Error *struct {
		Code int `json:"code"`
	} `json:"error"`
}

// runMCP feeds all lines, closes stdin and parses everything on stdout.
func runMCP(t *testing.T, dir string, lines ...string) []reply {
	t.Helper()
	cmd := command("mcp", dir)
	cmd.Stdin = strings.NewReader(strings.Join(lines, "\n"))
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var replies []reply
	sc := bufio.NewScanner(bytes.NewReader(out))
	sc.Buffer(nil, 32<<20)
	for sc.Scan() {
		var r reply
		if err := json.Unmarshal(sc.Bytes(), &r); err != nil {
			t.Fatalf("non-protocol output %q: %v", sc.Text(), err)
		}
		replies = append(replies, r)
	}
	return replies
}

func TestKillRestartAndSharedData(t *testing.T) {
	dir := t.TempDir() + "/data"
	base, kill := startHTTP(t, dir)
	res, err := http.Post(base+"/artifacts", "application/json", strings.NewReader(`{"title":"h","html":"<p>http</p>"}`))
	if err != nil {
		t.Fatal(err)
	}
	var a struct{ ID string }
	if err := json.NewDecoder(res.Body).Decode(&a); err != nil || res.StatusCode != 201 {
		t.Fatal(res.Status, err)
	}
	res.Body.Close()
	kill()

	// Written by HTTP, read and revised through MCP.
	replies := runMCP(t, dir,
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_artifact","arguments":{"id":"`+a.ID+`"}}}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"update_artifact","arguments":{"id":"`+a.ID+`","expected_version":1,"html":"<p>mcp</p>"}}}`)
	if len(replies) != 2 || replies[0].Result.IsError || replies[1].Result.IsError {
		t.Fatalf("%+v", replies)
	}

	base, _ = startHTTP(t, dir)
	res, err = http.Get(base + "/artifacts/" + a.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.Header.Get("ETag") != `"v2"` || !strings.Contains(string(body), "<p>mcp</p>") {
		t.Fatalf("%s %s", res.Status, body)
	}
}

func TestMCPProtocol(t *testing.T) {
	call := func(id, name, args string) string {
		return `{"jsonrpc":"2.0","id":` + id + `,"method":"tools/call","params":{"name":"` + name + `","arguments":` + args + `}}`
	}
	replies := runMCP(t, t.TempDir(),
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"1999-01-01","capabilities":{}}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","method":"unknown/notification"}`,
		``,
		`{"jsonrpc":"2.0","id":"two","method":"tools/list"}`,
		call("3", "publish_artifact", `{"title":"t","html":"<a>"}`),
		call("4", "get_artifact", `{"id":"missing0"}`),
		call("5", "update_artifact", `{"id":"missing0","html":"x"}`),
		call("6", "nope", `{}`),
		`{"jsonrpc":"2.0","id":7,"method":"nope"}`,
		`not json`,
		`[]`,
		`{"jsonrpc":"2.0","id":8,"method":"ping"}`,
	)
	if len(replies) != 10 {
		t.Fatalf("got %d replies: %+v", len(replies), replies)
	}
	if replies[0].Result.ProtocolVersion != "2025-06-18" {
		t.Error("version negotiation")
	}
	if replies[1].ID != "two" || len(replies[1].Result.Tools) != 4 {
		t.Error("tools/list")
	}
	for _, tool := range replies[1].Result.Tools {
		if tool.InputSchema["type"] != "object" {
			t.Error("schema type", tool.Name)
		}
	}
	ok := replies[2].Result
	if ok.IsError || len(ok.Content) != 1 || ok.Content[0].Type != "text" || ok.Content[0].Text != string(ok.StructuredContent) {
		t.Errorf("publish: %+v", ok)
	}
	for i, code := range map[int]string{3: "not_found", 4: "invalid_request"} {
		r := replies[i].Result
		if !r.IsError || !strings.Contains(string(r.StructuredContent), `"code":"`+code+`"`) {
			t.Errorf("reply %d: %s", i, r.StructuredContent)
		}
	}
	for i, code := range map[int]int{5: -32602, 6: -32601, 7: -32700, 8: -32600} {
		if replies[i].Error == nil || replies[i].Error.Code != code {
			t.Errorf("reply %d: want %d, got %+v", i, code, replies[i].Error)
		}
	}
	if replies[9].Error != nil {
		t.Error("ping")
	}
}
