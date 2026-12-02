// Package mcp adapts the capability core to the Model Context Protocol over
// newline-delimited JSON-RPC 2.0.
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
	"artifacts/internal/wire"
)

const (
	protocolVersion = "2025-06-18"
	// maxLine bounds memory; it fits a fully \u-escaped 1 MiB document.
	maxLine = 16 << 20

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

// Serve handles messages one at a time until in reaches end of file.
func Serve(svc *core.Service, in io.Reader, out io.Writer) error {
	r := bufio.NewReader(in)
	for {
		line, tooLong, err := readLine(r)
		if err != nil && !errors.Is(err, io.EOF) {
			return err
		}
		var resp *response
		if tooLong {
			resp = failure(nil, codeParse, "message too large")
		} else if len(bytes.TrimSpace(line)) > 0 {
			resp = handle(svc, line)
		}
		if resp != nil {
			if werr := wire.Encode(out, resp); werr != nil {
				return werr
			}
		}
		if err != nil {
			return nil
		}
	}
}

// readLine reads one line, discarding the content of oversized ones.
func readLine(r *bufio.Reader) (line []byte, tooLong bool, err error) {
	for {
		chunk, err := r.ReadSlice('\n')
		if !tooLong {
			line = append(line, chunk...)
			if len(line) > maxLine {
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
	if !utf8.Valid(line) || !json.Valid(line) {
		return failure(nil, codeParse, "parse error")
	}
	var msg map[string]json.RawMessage
	if json.Unmarshal(line, &msg) != nil || msg == nil {
		return failure(nil, codeInvalidRequest, "message must be a JSON object")
	}
	id, hasID := msg["id"]
	if hasID && !validID(id) {
		return failure(nil, codeInvalidRequest, "id must be a string or number")
	}
	var version, method string
	if json.Unmarshal(msg["jsonrpc"], &version) != nil || version != "2.0" {
		return failure(id, codeInvalidRequest, `jsonrpc must be "2.0"`)
	}
	rawMethod, hasMethod := msg["method"]
	if !hasMethod {
		// A response from the client; we send no requests, so ignore it.
		if msg["result"] != nil || msg["error"] != nil {
			return nil
		}
		return failure(id, codeInvalidRequest, "method is required")
	}
	if json.Unmarshal(rawMethod, &method) != nil || method == "" {
		return failure(id, codeInvalidRequest, "method must be a string")
	}
	if !hasID {
		return nil // notifications are never answered or executed
	}

	var result any
	var rpcErr *rpcError
	switch method {
	case "initialize":
		// Only one version is supported, so it is the answer to any request.
		result = map[string]any{
			"protocolVersion": protocolVersion,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "artifacts", "version": "1.0.0"},
		}
	case "ping":
		result = map[string]any{}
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

func call(svc *core.Service, params json.RawMessage) (any, *rpcError) {
	var p struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if json.Unmarshal(params, &p) != nil {
		return nil, &rpcError{codeInvalidParams, "invalid params"}
	}
	run, ok := runners[p.Name]
	if !ok {
		return nil, &rpcError{codeInvalidParams, "unknown tool"}
	}
	args := wire.Fields{}
	if len(p.Arguments) > 0 && string(p.Arguments) != "null" {
		var err error
		if args, err = wire.Object(p.Arguments); err != nil {
			return nil, &rpcError{codeInvalidParams, "arguments must be an object"}
		}
	}

	value, err := run(svc, args)
	isError := err != nil
	if isError {
		e, ok := core.AsError(err)
		if !ok {
			log.Printf("internal error: %v", err)
			return nil, &rpcError{codeInternal, "internal error"}
		}
		value = core.ErrorBody{Error: e}
	}
	var buf bytes.Buffer
	if err := wire.Encode(&buf, value); err != nil {
		log.Printf("encode result: %v", err)
		return nil, &rpcError{codeInternal, "internal error"}
	}
	data := bytes.TrimRight(buf.Bytes(), "\n")
	return toolResult{
		Content:           []content{{Type: "text", Text: string(data)}},
		StructuredContent: data,
		IsError:           isError,
	}, nil
}
