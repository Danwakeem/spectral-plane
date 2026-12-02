package mcp_test

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"artifacts/internal/core"
	"artifacts/internal/fsstore"
	"artifacts/internal/mcp"
)

type message struct {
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
		IsError           *bool           `json:"isError"`
	} `json:"result"`
	Error *struct {
		Code int `json:"code"`
	} `json:"error"`
}

func exchange(t *testing.T, svc *core.Service, lines ...string) []message {
	t.Helper()
	var out bytes.Buffer
	// The last line deliberately has no trailing newline.
	if err := mcp.Serve(svc, strings.NewReader(strings.Join(lines, "\n")), &out); err != nil {
		t.Fatal(err)
	}
	var messages []message
	for line := range strings.Lines(out.String()) {
		var m message
		if err := json.Unmarshal([]byte(line), &m); err != nil {
			t.Fatalf("bad output line %q: %v", line, err)
		}
		messages = append(messages, m)
	}
	return messages
}

func service(t *testing.T) *core.Service {
	t.Helper()
	store, err := fsstore.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return core.New(store)
}

func call(name, args string) string {
	return `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"` + name + `","arguments":` + args + `}}`
}

func TestProtocol(t *testing.T) {
	svc := service(t)
	got := exchange(t, svc,
		`{"jsonrpc":"2.0","id":"a","method":"initialize","params":{"protocolVersion":"1999-01-01","capabilities":{}}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","method":"unknown/notification"}`,
		``,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"nope"}`,
		call("nope", `{}`),
		`not json`,
		`[]`,
		`{"jsonrpc":"2.0","id":null,"method":"ping"}`,
		`{"jsonrpc":"2.0","id":4,"method":"ping"}`,
	)
	if len(got) != 8 {
		t.Fatalf("got %d responses: %+v", len(got), got)
	}
	if got[0].ID != "a" || got[0].Result.ProtocolVersion != "2025-06-18" {
		t.Errorf("initialize: %+v", got[0])
	}
	if len(got[1].Result.Tools) != 4 {
		t.Errorf("tools: %+v", got[1].Result.Tools)
	}
	for _, tool := range got[1].Result.Tools {
		if tool.InputSchema["type"] != "object" {
			t.Errorf("%s schema type", tool.Name)
		}
	}
	for i, code := range map[int]int{2: -32601, 3: -32602, 4: -32700, 5: -32600, 6: -32600} {
		if got[i].Error == nil || got[i].Error.Code != code {
			t.Errorf("response %d: want %d, got %+v", i, code, got[i].Error)
		}
	}
	if got[7].Error != nil {
		t.Errorf("ping: %+v", got[7].Error)
	}
}

func TestTools(t *testing.T) {
	svc := service(t)
	one := func(name, args string) (message, string) {
		t.Helper()
		got := exchange(t, svc, call(name, args))
		if len(got) != 1 || got[0].Error != nil || got[0].Result.IsError == nil {
			t.Fatalf("%s %s: %+v", name, args, got)
		}
		r := got[0].Result
		if len(r.Content) != 1 || r.Content[0].Type != "text" || r.Content[0].Text != string(r.StructuredContent) {
			t.Fatalf("content does not mirror structuredContent: %+v", r)
		}
		return got[0], string(r.StructuredContent)
	}
	m, data := one("publish_artifact", `{"title":" t ","html":"<b>&</b>"}`)
	var a core.Artifact
	if err := json.Unmarshal([]byte(data), &a); err != nil || *m.Result.IsError || a.Title != "t" || a.HTML != "<b>&</b>" {
		t.Fatalf("publish: %s", data)
	}
	id := `"id":"` + a.ID + `"`
	for _, c := range []struct{ name, args, want string }{
		{"update_artifact", `{` + id + `,"expected_version":1,"html":"2"}`, `"version":2`},
		{"get_artifact", `{` + id + `,"version":1}`, `"version":1`},
		{"get_artifact", `{` + id + `}`, `"version":2`},
		{"list_versions", `{` + id + `,"limit":5}`, `"next_cursor":null`},
	} {
		if m, data := one(c.name, c.args); *m.Result.IsError || !strings.Contains(data, c.want) {
			t.Errorf("%s: %s", c.name, data)
		}
	}
	for _, c := range []struct{ name, args, want string }{
		{"update_artifact", `{` + id + `,"expected_version":1,"html":"2"}`, `"code":"version_conflict"`},
		{"update_artifact", `{` + id + `,"expected_version":1,"html":"2"}`, `"current_version":2`},
		{"update_artifact", `{` + id + `,"html":"2"}`, `"code":"invalid_request"`},
		{"update_artifact", `{` + id + `,"expected_version":2,"html":"2","title":null}`, `"code":"invalid_request"`},
		{"get_artifact", `{"id":"0000000000000000"}`, `"code":"not_found"`},
		{"get_artifact", `{}`, `"code":"invalid_request"`},
		{"list_versions", `{` + id + `,"limit":101}`, `"code":"invalid_request"`},
		{"list_versions", `{` + id + `,"cursor":"x"}`, `"code":"invalid_request"`},
		{"publish_artifact", `{"title":"t","html":"` + strings.Repeat("a", core.MaxHTMLBytes+1) + `"}`, `"code":"too_large"`},
		{"publish_artifact", `null`, `"code":"invalid_request"`},
	} {
		if m, data := one(c.name, c.args); !*m.Result.IsError || !strings.Contains(data, c.want) {
			t.Errorf("%s %.80s: %s", c.name, c.args, data)
		}
	}
}
