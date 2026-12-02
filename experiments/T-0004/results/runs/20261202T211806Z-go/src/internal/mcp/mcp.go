// Package mcp adapts the core to the Model Context Protocol over
// newline-delimited JSON-RPC 2.0. It only translates.
package mcp

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log"
	"unicode/utf8"

	"artifacts/internal/core"
	"artifacts/internal/jsonargs"
)

const (
	protocolVersion = "2025-06-18"
	maxLineBytes    = 16 << 20

	codeParse          = -32700
	codeInvalidRequest = -32600
	codeMethodNotFound = -32601
	codeInvalidParams  = -32602
	codeInternal       = -32603
)

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type response struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"` // nil encodes as null
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type content struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type toolResult struct {
	Content           []content       `json:"content"`
	StructuredContent json.RawMessage `json:"structuredContent"`
	IsError           bool            `json:"isError"`
}

// Serve processes messages from in until it is closed.
func Serve(svc *core.Service, in io.Reader, out io.Writer) error {
	r := bufio.NewReader(in)
	enc := json.NewEncoder(out) // one message per line
	enc.SetEscapeHTML(false)
	for {
		line, tooLong, err := readLine(r)
		var resp *response
		switch {
		case tooLong:
			resp = failure(nil, codeInvalidRequest, "message too large")
		case len(bytes.TrimSpace(line)) > 0:
			resp = handle(svc, line)
		}
		if resp != nil {
			if err := enc.Encode(resp); err != nil {
				return err
			}
		}
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
	}
}

// readLine reads one line, discarding the content of any that exceeds
// maxLineBytes.
func readLine(r *bufio.Reader) (line []byte, tooLong bool, err error) {
	for {
		chunk, err := r.ReadSlice('\n')
		if !tooLong {
			line = append(line, chunk...)
			if len(line) > maxLineBytes {
				line, tooLong = nil, true
			}
		}
		if !errors.Is(err, bufio.ErrBufferFull) {
			return line, tooLong, err
		}
	}
}

func failure(id json.RawMessage, code int, message string) *response {
	return &response{JSONRPC: "2.0", ID: id, Error: &rpcError{code, message}}
}

// handle returns the response to one message, or nil if none is due.
func handle(svc *core.Service, line []byte) *response {
	// Invalid UTF-8 would be silently replaced by the decoder.
	if !utf8.Valid(line) || !json.Valid(line) {
		return failure(nil, codeParse, "parse error")
	}
	var msg map[string]json.RawMessage
	if err := json.Unmarshal(line, &msg); err != nil || msg == nil {
		return failure(nil, codeInvalidRequest, "message must be a JSON object")
	}
	id, hasID := msg["id"]
	if hasID && !validID(id) {
		return failure(nil, codeInvalidRequest, "id must be a string or number")
	}
	var version, method string
	_ = json.Unmarshal(msg["jsonrpc"], &version)
	rawMethod, hasMethod := msg["method"]
	if !hasMethod && (msg["result"] != nil || msg["error"] != nil) {
		return nil // a response; this server sends no requests
	}
	if version != "2.0" || !hasMethod || json.Unmarshal(rawMethod, &method) != nil || method == "" {
		return failure(id, codeInvalidRequest, "invalid request")
	}
	if !hasID {
		return nil // notification
	}

	var result any
	var rpcErr *rpcError
	switch method {
	case "initialize":
		// The only supported version is offered whatever the client asked for.
		result = map[string]any{
			"protocolVersion": protocolVersion,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]string{"name": "artifacts", "version": "1.0.0"},
		}
	case "ping":
		result = struct{}{}
	case "tools/list":
		result = map[string]any{"tools": tools}
	case "tools/call":
		result, rpcErr = call(svc, msg["params"])
	default:
		rpcErr = &rpcError{codeMethodNotFound, "method not found"}
	}
	if rpcErr != nil {
		return &response{JSONRPC: "2.0", ID: id, Error: rpcErr}
	}
	return &response{JSONRPC: "2.0", ID: id, Result: result}
}

func validID(id json.RawMessage) bool {
	return len(id) > 0 && (id[0] == '"' || id[0] == '-' || (id[0] >= '0' && id[0] <= '9'))
}

func call(svc *core.Service, raw json.RawMessage) (any, *rpcError) {
	var params struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(raw, &params); err != nil {
		return nil, &rpcError{codeInvalidParams, "invalid params"}
	}
	var run func(*core.Service, jsonargs.Object) (any, error)
	for _, t := range tools {
		if t.Name == params.Name {
			run = t.run
		}
	}
	if run == nil {
		return nil, &rpcError{codeInvalidParams, "unknown tool: " + params.Name}
	}
	args := jsonargs.Object{}
	if len(params.Arguments) > 0 && string(params.Arguments) != "null" {
		var err error
		if args, err = jsonargs.Parse(params.Arguments); err != nil {
			return nil, &rpcError{codeInvalidParams, "arguments must be an object"}
		}
	}

	value, err := run(svc, args)
	isError := err != nil
	if isError {
		var ce *core.Error
		if !errors.As(err, &ce) {
			log.Printf("internal error: %v", err)
			return nil, &rpcError{codeInternal, "internal error"}
		}
		value = map[string]*core.Error{"error": ce}
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(value); err != nil {
		log.Printf("encode result: %v", err)
		return nil, &rpcError{codeInternal, "internal error"}
	}
	data := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	return toolResult{
		Content:           []content{{Type: "text", Text: string(data)}},
		StructuredContent: data,
		IsError:           isError,
	}, nil
}
