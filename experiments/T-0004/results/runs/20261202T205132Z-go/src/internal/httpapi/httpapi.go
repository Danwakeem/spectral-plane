// Package httpapi is the HTTP adapter over core.
package httpapi

import (
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"artifacts/internal/core"
	"artifacts/internal/wire"
)

// maxBody exceeds the 2 MiB minimum so that any valid html is accepted even
// when every byte is written as a six-character JSON escape.
const maxBody = 8 << 20

var status = map[core.Code]int{
	core.InvalidRequest:       http.StatusBadRequest,
	core.NotFound:             http.StatusNotFound,
	core.VersionConflict:      http.StatusConflict,
	core.PreconditionFailed:   http.StatusPreconditionFailed,
	core.TooLarge:             http.StatusRequestEntityTooLarge,
	core.PreconditionRequired: http.StatusPreconditionRequired,
}

type handler struct{ svc *core.Service }

// New returns the HTTP handler.
func New(svc *core.Service) http.Handler { return handler{svc} }

func (h handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if err := h.route(w, r); err != nil {
		writeError(w, err)
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	body, err := wire.Marshal(v)
	if err != nil {
		log.Printf("encode response: %v", err)
		code, body = http.StatusInternalServerError, []byte(`{"error":{"code":"internal_error","message":"internal error"}}`)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(code)
	w.Write(body)
}

func writeError(w http.ResponseWriter, err error) {
	var e *core.Error
	if !errors.As(err, &e) {
		log.Printf("internal error: %v", err)
		writeJSON(w, http.StatusInternalServerError, wire.ErrorBody{Error: &core.Error{Code: "internal_error", Message: "internal error"}})
		return
	}
	writeJSON(w, status[e.Code], wire.ErrorBody{Error: e})
}

func etag(version int64) string { return `"v` + strconv.FormatInt(version, 10) + `"` }

func writeArtifact(w http.ResponseWriter, code int, a core.Artifact) {
	w.Header().Set("ETag", etag(a.Version))
	writeJSON(w, code, a)
}

func (h handler) route(w http.ResponseWriter, r *http.Request) error {
	parts := strings.Split(r.URL.Path, "/")
	get := r.Method == http.MethodGet || r.Method == http.MethodHead
	n := len(parts)
	switch {
	case r.URL.Path == "/healthz" && get:
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		return nil
	case n < 2 || parts[0] != "" || parts[1] != "artifacts":
	case n == 2 && r.Method == http.MethodPost:
		return h.publish(w, r)
	case n == 3 && parts[2] != "" && get:
		return h.get(w, r, parts[2], nil)
	case n == 3 && parts[2] != "" && r.Method == http.MethodPut:
		return h.update(w, r, parts[2])
	case n == 4 && parts[2] != "" && parts[3] == "versions" && get:
		return h.list(w, r, parts[2])
	case n == 5 && parts[2] != "" && parts[3] == "versions" && parts[4] != "" && get:
		v, ok := digits(parts[4])
		if !ok || v < 1 {
			return core.Errorf(core.InvalidRequest, "version must be a positive integer")
		}
		return h.get(w, r, parts[2], &v)
	}
	return core.Errorf(core.NotFound, "no such resource")
}

// digits parses an unsigned decimal integer, clamping values beyond int64.
func digits(s string) (int64, bool) {
	if s == "" || strings.Trim(s, "0123456789") != "" {
		return 0, false
	}
	v, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		v = math.MaxInt64
	}
	return v, true
}

func readObject(w http.ResponseWriter, r *http.Request) (wire.Object, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return nil, core.Errorf(core.TooLarge, "request body is too large")
		}
		return nil, core.Errorf(core.InvalidRequest, "could not read request body")
	}
	return wire.ParseObject(body)
}

func (h handler) publish(w http.ResponseWriter, r *http.Request) error {
	o, err := readObject(w, r)
	if err != nil {
		return err
	}
	in, err := wire.Publish(o)
	if err != nil {
		return err
	}
	a, err := h.svc.Publish(in)
	if err != nil {
		return err
	}
	writeArtifact(w, http.StatusCreated, a)
	return nil
}

// noneMatch reports whether If-None-Match matches tag, using weak comparison.
func noneMatch(header []string, tag string) bool {
	for _, line := range header {
		for t := range strings.SplitSeq(line, ",") {
			t = strings.TrimSpace(t)
			if t == "*" || strings.TrimPrefix(t, "W/") == tag {
				return true
			}
		}
	}
	return false
}

func (h handler) get(w http.ResponseWriter, r *http.Request, id string, version *int64) error {
	a, err := h.svc.Get(core.GetInput{ID: id, Version: version})
	if err != nil {
		return err
	}
	if tag := etag(a.Version); noneMatch(r.Header.Values("If-None-Match"), tag) {
		w.Header().Set("ETag", tag)
		w.WriteHeader(http.StatusNotModified)
		return nil
	}
	writeArtifact(w, http.StatusOK, a)
	return nil
}

// parseIfMatch accepts exactly one strong tag of the form "v<n>".
func parseIfMatch(values []string) (int64, error) {
	bad := core.Errorf(core.InvalidRequest, `If-Match must be a single strong tag of the form "v<n>"`)
	if len(values) != 1 {
		return 0, bad
	}
	s, ok1 := strings.CutPrefix(strings.TrimSpace(values[0]), `"v`)
	s, ok2 := strings.CutSuffix(s, `"`)
	if !ok1 || !ok2 || strings.HasPrefix(s, "0") {
		return 0, bad
	}
	v, ok := digits(s)
	if !ok {
		return 0, bad
	}
	return v, nil
}

func (h handler) update(w http.ResponseWriter, r *http.Request, id string) error {
	o, err := readObject(w, r)
	if err != nil {
		return err
	}
	title, html, expected, err := wire.Revision(o)
	if err != nil {
		return err
	}
	// All validation precedes precondition_required, which precedes lookup.
	if err := core.ValidateRevision(title, html); err != nil {
		return err
	}
	if expected != nil {
		if err := core.ValidateExpectedVersion(*expected); err != nil {
			return err
		}
	}
	ifMatch := r.Header.Values("If-Match")
	if len(ifMatch) > 0 {
		v, err := parseIfMatch(ifMatch)
		if err != nil {
			return err
		}
		if expected != nil && *expected != v {
			return core.Errorf(core.InvalidRequest, "If-Match and expected_version differ")
		}
		expected = &v
	}
	if expected == nil {
		return core.Errorf(core.PreconditionRequired, "send If-Match or expected_version")
	}
	a, err := h.svc.Update(core.UpdateInput{ID: id, ExpectedVersion: *expected, HTML: html, Title: title})
	if err != nil {
		var e *core.Error
		if len(ifMatch) > 0 && errors.As(err, &e) && e.Code == core.VersionConflict {
			return &core.Error{Code: core.PreconditionFailed, Message: "If-Match does not match the latest version", CurrentVersion: e.CurrentVersion}
		}
		return err
	}
	writeArtifact(w, http.StatusOK, a)
	return nil
}

func (h handler) list(w http.ResponseWriter, r *http.Request, id string) error {
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return core.Errorf(core.InvalidRequest, "malformed query string")
	}
	in := core.ListInput{ID: id}
	if values, ok := q["limit"]; ok {
		v, valid := digits(values[0])
		if len(values) != 1 || !valid {
			return core.Errorf(core.InvalidRequest, "limit must be a single integer")
		}
		in.Limit = &v
	}
	if values, ok := q["cursor"]; ok {
		if len(values) != 1 {
			return core.Errorf(core.InvalidRequest, "cursor must be given once")
		}
		in.Cursor = &values[0]
	}
	page, err := h.svc.ListVersions(in)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, page)
	return nil
}
