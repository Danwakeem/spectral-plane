// Package httpapi adapts the capability core to HTTP.
package httpapi

import (
	"bytes"
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"artifacts/internal/core"
	"artifacts/internal/wire"
)

// maxBody is above 2 MiB so that every valid 1 MiB document is accepted even
// when all of its bytes are \u-escaped (up to 6x).
const maxBody = 8 << 20

var ifMatchPattern = regexp.MustCompile(`^"v([1-9][0-9]*)"$`)

var statuses = map[core.Code]int{
	core.CodeInvalidRequest:       http.StatusBadRequest,
	core.CodeNotFound:             http.StatusNotFound,
	core.CodeVersionConflict:      http.StatusConflict,
	core.CodePreconditionFailed:   http.StatusPreconditionFailed,
	core.CodeTooLarge:             http.StatusRequestEntityTooLarge,
	core.CodePreconditionRequired: http.StatusPreconditionRequired,
}

type handler struct{ svc *core.Service }

// New returns the HTTP handler.
func New(svc *core.Service) http.Handler { return &handler{svc} }

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	seg := strings.Split(r.URL.Path, "/")
	// seg[0] is the empty string before the leading slash.
	n := len(seg)
	get, post, put := r.Method == http.MethodGet, r.Method == http.MethodPost, r.Method == http.MethodPut
	underArtifacts := n >= 3 && seg[0] == "" && seg[1] == "artifacts" && seg[2] != ""
	switch {
	case get && r.URL.Path == "/healthz":
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	case post && r.URL.Path == "/artifacts":
		h.publish(w, r)
	case get && underArtifacts && n == 3:
		h.get(w, r, seg[2], nil)
	case put && underArtifacts && n == 3:
		h.update(w, r, seg[2])
	case get && underArtifacts && n == 4 && seg[3] == "versions":
		h.list(w, r, seg[2])
	case get && underArtifacts && n == 5 && seg[3] == "versions" && seg[4] != "":
		v, ok := parseDigits(seg[4])
		if !ok || v < 1 {
			writeError(w, core.Invalid("version must be a positive integer"))
			return
		}
		h.get(w, r, seg[2], &v)
	default:
		writeError(w, core.NotFound("no such route"))
	}
}

// parseDigits parses an unsigned decimal, saturating on overflow.
func parseDigits(s string) (int, bool) {
	if s == "" || strings.Trim(s, "0123456789") != "" {
		return 0, false
	}
	n, err := strconv.Atoi(s)
	if err != nil {
		n = math.MaxInt
	}
	return n, true
}

func readObject(w http.ResponseWriter, r *http.Request) (wire.Fields, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return nil, &core.Error{Code: core.CodeTooLarge, Message: "request body too large"}
		}
		return nil, core.Invalid("could not read request body")
	}
	return wire.Object(body)
}

func (h *handler) publish(w http.ResponseWriter, r *http.Request) {
	f, err := readObject(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	in, err := wire.Publish(f)
	if err != nil {
		writeError(w, err)
		return
	}
	a, err := h.svc.Publish(in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeArtifact(w, http.StatusCreated, a)
}

func etag(version int) string { return `"v` + strconv.Itoa(version) + `"` }

// noneMatch reports whether an If-None-Match header matches tag, using the
// weak comparison that RFC 9110 prescribes for this header.
func noneMatch(values []string, tag string) bool {
	for _, value := range values {
		for item := range strings.SplitSeq(value, ",") {
			item = strings.TrimSpace(item)
			if item == "*" || strings.TrimPrefix(item, "W/") == tag {
				return true
			}
		}
	}
	return false
}

func (h *handler) get(w http.ResponseWriter, r *http.Request, id string, version *int) {
	a, err := h.svc.Get(core.GetInput{ID: id, Version: version})
	if err != nil {
		writeError(w, err)
		return
	}
	if noneMatch(r.Header.Values("If-None-Match"), etag(a.Version)) {
		w.Header().Set("ETag", etag(a.Version))
		w.WriteHeader(http.StatusNotModified)
		return
	}
	writeArtifact(w, http.StatusOK, a)
}

func (h *handler) update(w http.ResponseWriter, r *http.Request, id string) {
	in, conditional, err := h.updateInput(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	in.ID = id
	a, err := h.svc.Update(in)
	if err != nil {
		// A failed If-Match is reported as a failed precondition.
		if e, ok := core.AsError(err); ok && conditional && e.Code == core.CodeVersionConflict {
			failed := *e
			failed.Code = core.CodePreconditionFailed
			err = &failed
		}
		writeError(w, err)
		return
	}
	writeArtifact(w, http.StatusOK, a)
}

// updateInput resolves the expected version from If-Match and the body.
// conditional reports whether If-Match was used.
func (h *handler) updateInput(w http.ResponseWriter, r *http.Request) (in core.UpdateInput, conditional bool, err error) {
	f, err := readObject(w, r)
	if err != nil {
		return
	}
	if in.HTML, in.Title, err = wire.Content(f); err != nil {
		return
	}
	body, err := f.OptInt("expected_version")
	if err != nil {
		return
	}
	if body != nil && *body < 1 {
		err = core.Invalid("expected_version must be an integer of at least 1")
		return
	}
	header := r.Header.Values("If-Match")
	if len(header) > 0 {
		var m []string
		if len(header) == 1 {
			m = ifMatchPattern.FindStringSubmatch(strings.TrimSpace(header[0]))
		}
		if m == nil {
			err = core.Invalid(`If-Match must be a single strong tag "v<n>"`)
			return
		}
		v, _ := parseDigits(m[1])
		if body != nil && (*body != v || strconv.Itoa(*body) != m[1]) {
			err = core.Invalid("If-Match and expected_version differ")
			return
		}
		in.ExpectedVersion = v
		return in, true, nil
	}
	if body == nil {
		// Content errors take precedence over the missing precondition.
		if err = h.svc.ValidateContent(in.HTML, in.Title); err == nil {
			err = &core.Error{Code: core.CodePreconditionRequired, Message: "If-Match or expected_version is required"}
		}
		return
	}
	in.ExpectedVersion = *body
	return
}

func (h *handler) list(w http.ResponseWriter, r *http.Request, id string) {
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		writeError(w, core.Invalid("malformed query string"))
		return
	}
	in := core.ListInput{ID: id}
	if values, ok := q["limit"]; ok {
		n, valid := parseDigits(values[0])
		if len(values) != 1 || !valid {
			writeError(w, core.Invalid("limit must be a single integer"))
			return
		}
		in.Limit = &n
	}
	if values, ok := q["cursor"]; ok {
		if len(values) != 1 {
			writeError(w, core.Invalid("cursor must be given once"))
			return
		}
		in.Cursor = &values[0]
	}
	page, err := h.svc.ListVersions(in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, page)
}

func writeArtifact(w http.ResponseWriter, status int, a core.Artifact) {
	w.Header().Set("ETag", etag(a.Version))
	writeJSON(w, status, a)
}

func writeError(w http.ResponseWriter, err error) {
	e, ok := core.AsError(err)
	if !ok {
		log.Printf("internal error: %v", err)
		writeJSON(w, http.StatusInternalServerError,
			core.ErrorBody{Error: &core.Error{Code: "internal_error", Message: "internal error"}})
		return
	}
	writeJSON(w, statuses[e.Code], core.ErrorBody{Error: e})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	var buf bytes.Buffer
	if err := wire.Encode(&buf, v); err != nil {
		log.Printf("encode response: %v", err)
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(buf.Len()))
	w.WriteHeader(status)
	w.Write(buf.Bytes())
}
