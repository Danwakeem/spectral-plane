// Package mcp is the Model Context Protocol stdio adapter over core.
package mcp

import (
	"bufio"
	"bytes"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"io"
	"log"

	"artifacts/internal/core"
	"artifacts/internal/wire"
)

const (
	protocolVersion = "2025-06-18"
	// maxLine bounds memory; it is far above any message with valid arguments.
	maxLine = 16 << 20
)

const (
	parseError     = -32700
	invalidRequest = -32600
	methodNotFound = -32601
	invalidParams  = -32602
	internalError  = -32603
)

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type response struct {
	JSONRPC string         `json:"jsonrpc"`
	ID      jsontext.Value `json:"id"`
	Result  any            `json:"result,omitzero"`
	Error   *rpcError      `json:"error,omitzero"`
}

type content struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type toolResult struct {
	Content           []content      `json:"content"`
	StructuredContent jsontext.Value `json:"structuredContent"`
	IsError           bool           `json:"isError"`
}

// Serve handles newline-delimited JSON-RPC messages until in reaches EOF.
func Serve(svc *core.Service, in io.Reader, out io.Writer) error {
	r := bufio.NewReader(in)
	for {
		line, tooLong, err := readLine(r)
		if err != nil && !errors.Is(err, io.EOF) {
			return err
		}
		var resp *response
		if tooLong {
			resp = failure(nil, invalidRequest, "message too large")
		} else if len(bytes.TrimSpace(line)) > 0 {
			resp = handle(svc, line)
		}
		if resp != nil {
			b, merr := wire.Marshal(resp)
			if merr != nil {
				return merr
			}
			if _, werr := out.Write(append(b, '\n')); werr != nil {
				return werr
			}
		}
		if err != nil {
			return nil
		}
	}
}

// readLine reads one line, discarding the remainder of any line over maxLine.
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

func failure(id jsontext.Value, code int, message string) *response {
	if id == nil {
		id = jsontext.Value("null")
	}
	return &response{JSONRPC: "2.0", ID: id, Error: &rpcError{code, message}}
}

// handle returns the response to one message, or nil if none is due.
func handle(svc *core.Service, line []byte) *response {
	// The envelope is parsed leniently about Unicode so that bad text inside
	// tool arguments is reported as invalid_request against the right id.
	var msg wire.Object
	if err := json.Unmarshal(line, &msg, jsontext.AllowInvalidUTF8(true)); err != nil {
		if jsontext.Value(line).IsValid(jsontext.AllowInvalidUTF8(true), jsontext.AllowDuplicateNames(true)) {
			return failure(nil, invalidRequest, "invalid request")
		}
		return failure(nil, parseError, "parse error")
	}
	id, hasID := msg["id"]
	if hasID && (!id.IsValid() || (id.Kind() != '"' && id.Kind() != '0')) {
		return failure(nil, invalidRequest, "id must be a string or number")
	}
	version, _ := msg.String("jsonrpc")
	method, merr := msg.String("method")
	if method == nil && merr == nil && (msg["result"] != nil || msg["error"] != nil) {
		return nil // a response from the client; we send no requests
	}
	if version == nil || *version != "2.0" || method == nil {
		return failure(id, invalidRequest, "invalid request")
	}
	if !hasID {
		return nil // notification
	}

	var result any
	var rerr *rpcError
	switch *method {
	case "initialize":
		// Whatever the client asked for, the only version we can offer is ours.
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
		result, rerr = call(svc, msg["params"])
	default:
		rerr = &rpcError{methodNotFound, "method not found"}
	}
	if rerr != nil {
		return failure(id, rerr.Code, rerr.Message)
	}
	return &response{JSONRPC: "2.0", ID: id, Result: result}
}

func call(svc *core.Service, params jsontext.Value) (any, *rpcError) {
	lenient := jsontext.AllowInvalidUTF8(true)
	var p wire.Object
	if json.Unmarshal(params, &p, lenient) != nil || p == nil {
		return nil, &rpcError{invalidParams, "params must be an object"}
	}
	name, err := p.String("name")
	if err != nil || name == nil {
		return nil, &rpcError{invalidParams, "tool name is required"}
	}
	run, ok := runners[*name]
	if !ok {
		return nil, &rpcError{invalidParams, "unknown tool"}
	}
	raw, ok := p["arguments"]
	if !ok {
		raw = jsontext.Value("{}")
	} else if raw.Kind() != '{' {
		return nil, &rpcError{invalidParams, "arguments must be an object"}
	}

	var value any
	args, err := wire.ParseObject(raw)
	if err == nil {
		value, err = run(svc, args)
	}
	isError := err != nil
	if isError {
		var e *core.Error
		if !errors.As(err, &e) {
			log.Printf("internal error: %v", err)
			return nil, &rpcError{internalError, "internal error"}
		}
		value = wire.ErrorBody{Error: e}
	}
	b, err := wire.Marshal(value)
	if err != nil {
		log.Printf("encode result: %v", err)
		return nil, &rpcError{internalError, "internal error"}
	}
	return toolResult{Content: []content{{"text", string(b)}}, StructuredContent: b, IsError: isError}, nil
}
