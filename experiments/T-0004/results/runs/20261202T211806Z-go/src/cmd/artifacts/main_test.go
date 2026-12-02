package main

import (
	"bufio"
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

// TestMain lets the test binary act as the service, so that real processes can
// be killed.
func TestMain(m *testing.M) {
	if os.Getenv("ARTIFACTS_RUN_MAIN") == "1" {
		main()
		os.Exit(0)
	}
	os.Exit(m.Run())
}

func command(mode, dir string, env ...string) *exec.Cmd {
	cmd := exec.Command(os.Args[0], mode)
	cmd.Env = append(append(os.Environ(), "ARTIFACTS_RUN_MAIN=1", "DATA_DIR="+dir), env...)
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
	kill = func() {
		_ = cmd.Process.Kill() // SIGKILL
		_ = cmd.Wait()
	}
	t.Cleanup(kill)
	base = "http://127.0.0.1:" + port
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		if res, err := http.Get(base + "/healthz"); err == nil {
			res.Body.Close()
			return base, kill
		}
	}
	t.Fatal("server did not become ready")
	return "", nil
}

func fetch(t *testing.T, method, url, body string, status int) map[string]any {
	t.Helper()
	req, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var v map[string]any
	if err := json.NewDecoder(res.Body).Decode(&v); err != nil || res.StatusCode != status {
		t.Fatalf("%s %s: %d %v %v", method, url, res.StatusCode, v, err)
	}
	return v
}

func TestSurvivesSIGKILLAndSharesDataWithMCP(t *testing.T) {
	dir := t.TempDir()
	base, kill := startHTTP(t, dir)
	id := fetch(t, "POST", base+"/artifacts", `{"title":"t","html":"one"}`, 201)["id"].(string)
	fetch(t, "PUT", base+"/artifacts/"+id, `{"html":"two","expected_version":1}`, 200)
	kill()

	// MCP reads what HTTP wrote, writes, and is then killed too.
	mcp := command("mcp", dir)
	stdin, err := mcp.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	stdout, err := mcp.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := mcp.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = mcp.Process.Kill() }()
	_, err = io.WriteString(stdin, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"update_artifact","arguments":{"id":"`+id+`","expected_version":2,"html":"three"}}}`+"\n")
	if err != nil {
		t.Fatal(err)
	}
	line, err := bufio.NewReader(stdout).ReadString('\n')
	if err != nil || !strings.Contains(line, `"isError":false`) {
		t.Fatalf("mcp update: %s %v", line, err)
	}
	_ = mcp.Process.Kill()
	_ = mcp.Wait()

	base, _ = startHTTP(t, dir)
	for version, html := range map[string]string{"1": "one", "2": "two", "3": "three"} {
		if got := fetch(t, "GET", base+"/artifacts/"+id+"/versions/"+version, "", 200); got["html"] != html {
			t.Fatalf("version %s: %v", version, got)
		}
	}
}

func TestMCPExitsWhenStdinCloses(t *testing.T) {
	cmd := command("mcp", t.TempDir())
	cmd.Stdin = strings.NewReader("")
	out, err := cmd.Output()
	if err != nil || len(out) != 0 {
		t.Fatalf("output %q, error %v", out, err)
	}
}

func TestKillDuringWritesLosesNothingAcknowledged(t *testing.T) {
	dir := t.TempDir()
	base, kill := startHTTP(t, dir)
	id := fetch(t, "POST", base+"/artifacts", `{"title":"t","html":"x"}`, 201)["id"].(string)

	acked := make(chan int)
	go func() {
		last := 1
		defer func() { acked <- last }()
		big := strings.Repeat("a", 500_000)
		for v := 1; ; v++ {
			body, _ := json.Marshal(map[string]any{"html": big, "expected_version": v})
			req, _ := http.NewRequest("PUT", base+"/artifacts/"+id, strings.NewReader(string(body)))
			res, err := http.DefaultClient.Do(req)
			if err != nil {
				return
			}
			res.Body.Close()
			if res.StatusCode != 200 {
				return
			}
			last = v + 1
		}
	}()
	time.Sleep(200 * time.Millisecond)
	kill()
	last := <-acked

	base, _ = startHTTP(t, dir)
	got := fetch(t, "GET", base+"/artifacts/"+id, "", 200)
	if v := int(got["version"].(float64)); v < last {
		t.Fatalf("latest %d, but %d was acknowledged", v, last)
	}
}
