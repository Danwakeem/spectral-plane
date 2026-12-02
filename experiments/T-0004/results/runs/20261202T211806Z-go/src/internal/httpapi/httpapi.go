// Package httpapi adapts the core to HTTP. It only translates.
package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"artifacts/internal/core"
	"artifacts/internal/jsonargs"
)

// MaxBodyBytes is large enough for any valid request: 1 MiB of HTML can take
// up to 6 MiB once JSON-escaped.
const MaxBodyBytes = 8 << 20

var (
	digits  = regexp.MustCompile(`^[0-9]+$`)
	ifMatch = regexp.MustCompile(`^"v([1-9][0-9]*)"$`)
)

type handler struct{ svc *core.Service }

// New returns the HTTP handler.
func New(svc *core.Service) http.Handler { return handler{svc} }

// ServeHTTP routes by hand: ServeMux would add redirects and plain-text 405s.
func (h handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	seg := strings.Split(r.URL.Path, "/")
	get := r.Method == http.MethodGet || r.Method == http.MethodHead
	switch {
	case r.URL.Path == "/healthz" && get:
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	case r.URL.Path == "/artifacts" && r.Method == http.MethodPost:
		h.publish(w, r)
	case len(seg) < 3 || seg[0] != "" || seg[1] != "artifacts" || seg[2] == "":
		writeError(w, core.NotFound("no such route"))
	case len(seg) == 3 && get:
		h.get(w, r, seg[2], nil)
	case len(seg) == 3 && r.Method == http.MethodPut:
		h.update(w, r, seg[2])
	case len(seg) == 4 && seg[3] == "versions" && get:
		h.list(w, r, seg[2])
	case len(seg) == 5 && seg[3] == "versions" && seg[4] != "" && get:
		n, ok := positive(seg[4])
		if !ok {
			writeError(w, core.Invalid("version must be a positive integer"))
			return
		}
		h.get(w, r, seg[2], &n)
	default:
		writeError(w, core.NotFound("no such route"))
	}
}

// positive parses a positive decimal integer, saturating on overflow.
func positive(s string) (int, bool) {
	if !digits.MatchString(s) {
		return 0, false
	}
	n, _ := strconv.Atoi(s) // only ErrRange is possible, and n saturates
	return n, n >= 1
}

func (h handler) publish(w http.ResponseWriter, r *http.Request) {
	body, ok := readObject(w, r)
	if !ok {
		return
	}
	title, err := body.String("title")
	if err != nil {
		writeError(w, err)
		return
	}
	html, err := body.String("html")
	if err != nil {
		writeError(w, err)
		return
	}
	a, err := h.svc.Publish(core.PublishInput{Title: deref(title), HTML: deref(html)})
	if err != nil {
		writeError(w, err)
		return
	}
	writeArtifact(w, http.StatusCreated, a)
}

func (h handler) get(w http.ResponseWriter, r *http.Request, id string, version *int) {
	a, err := h.svc.Get(core.GetInput{ID: id, Version: version})
	if err != nil {
		writeError(w, err)
		return
	}
	if matches(r.Header.Values("If-None-Match"), etag(a.Version)) {
		w.Header().Set("ETag", etag(a.Version))
		w.WriteHeader(http.StatusNotModified)
		return
	}
	writeArtifact(w, http.StatusOK, a)
}

// matches implements If-None-Match, which uses weak comparison (RFC 9110).
func matches(values []string, tag string) bool {
	for _, v := range values {
		for part := range strings.SplitSeq(v, ",") {
			part = strings.TrimSpace(part)
			if part == "*" || strings.TrimPrefix(part, "W/") == tag {
				return true
			}
		}
	}
	return false
}

func (h handler) update(w http.ResponseWriter, r *http.Request, id string) {
	body, ok := readObject(w, r)
	if !ok {
		return
	}
	in := core.UpdateInput{ID: id}
	var err error
	if in.Title, err = body.String("title"); err != nil {
		writeError(w, err)
		return
	}
	html, err := body.String("html")
	if err != nil {
		writeError(w, err)
		return
	}
	in.HTML = deref(html)
	expected, err := body.Int("expected_version")
	if err != nil {
		writeError(w, err)
		return
	}
	if expected != nil && *expected < 1 {
		writeError(w, core.Invalid("expected_version must be an integer >= 1"))
		return
	}

	values := r.Header.Values("If-Match")
	fromHeader := len(values) > 0
	if fromHeader {
		m := ifMatch.FindStringSubmatch(strings.TrimSpace(values[0]))
		if len(values) != 1 || m == nil {
			writeError(w, core.Invalid(`If-Match must be a single strong tag "v<n>"`))
			return
		}
		n, _ := positive(m[1])
		// Compare the spelling too, so that saturated values cannot be equal by accident.
		if expected != nil && (*expected != n || strconv.Itoa(n) != m[1]) {
			writeError(w, core.Invalid("If-Match and expected_version differ"))
			return
		}
		expected = &n
	}
	if expected == nil {
		// Validation errors take precedence over the missing precondition.
		if err := h.svc.ValidateContent(in.Title, in.HTML); err != nil {
			writeError(w, err)
			return
		}
		writeError(w, &core.Error{Code: core.CodePreconditionRequired, Message: "send If-Match or expected_version"})
		return
	}
	in.ExpectedVersion = *expected

	a, err := h.svc.Update(in)
	if err != nil {
		var ce *core.Error
		if fromHeader && errors.As(err, &ce) && ce.Code == core.CodeVersionConflict {
			err = &core.Error{
				Code:           core.CodePreconditionFailed,
				Message:        "If-Match does not match the latest version",
				CurrentVersion: ce.CurrentVersion,
			}
		}
		writeError(w, err)
		return
	}
	writeArtifact(w, http.StatusOK, a)
}

func (h handler) list(w http.ResponseWriter, r *http.Request, id string) {
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		writeError(w, core.Invalid("malformed query string"))
		return
	}
	if len(q["limit"]) > 1 || len(q["cursor"]) > 1 {
		writeError(w, core.Invalid("limit and cursor may be given only once"))
		return
	}
	in := core.ListInput{ID: id}
	if q.Has("limit") {
		n, ok := positive(q.Get("limit"))
		if !ok {
			writeError(w, core.Invalid("limit must be an integer from 1 to %d", core.MaxLimit))
			return
		}
		in.Limit = &n
	}
	if q.Has("cursor") {
		c := q.Get("cursor")
		in.Cursor = &c
	}
	page, err := h.svc.ListVersions(in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func readObject(w http.ResponseWriter, r *http.Request) (jsonargs.Object, bool) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			// Drain a bounded amount so the client can finish sending and read
			// the response instead of seeing a reset connection.
			_, _ = io.CopyN(io.Discard, r.Body, 4*MaxBodyBytes)
			writeError(w, &core.Error{Code: core.CodeTooLarge, Message: "request body is too large"})
		} else {
			writeError(w, core.Invalid("could not read request body"))
		}
		return nil, false
	}
	o, err := jsonargs.Parse(data)
	if err != nil {
		writeError(w, err)
		return nil, false
	}
	return o, true
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func etag(version int) string { return `"v` + strconv.Itoa(version) + `"` }

func writeArtifact(w http.ResponseWriter, status int, a core.Artifact) {
	w.Header().Set("ETag", etag(a.Version))
	writeJSON(w, status, a)
}

var statuses = map[core.Code]int{
	core.CodeInvalidRequest:       http.StatusBadRequest,
	core.CodeNotFound:             http.StatusNotFound,
	core.CodeVersionConflict:      http.StatusConflict,
	core.CodePreconditionFailed:   http.StatusPreconditionFailed,
	core.CodeTooLarge:             http.StatusRequestEntityTooLarge,
	core.CodePreconditionRequired: http.StatusPreconditionRequired,
}

func writeError(w http.ResponseWriter, err error) {
	var ce *core.Error
	status := http.StatusInternalServerError
	if errors.As(err, &ce) {
		status = statuses[ce.Code]
	} else {
		log.Printf("internal error: %v", err)
		ce = &core.Error{Code: "internal", Message: "internal error"}
	}
	writeJSON(w, status, map[string]*core.Error{"error": ce})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		log.Printf("encode response: %v", err)
		status = http.StatusInternalServerError
		buf.Reset()
		buf.WriteString(`{"error":{"code":"internal","message":"internal error"}}`)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(buf.Len()))
	w.WriteHeader(status)
	_, _ = w.Write(buf.Bytes())
}
