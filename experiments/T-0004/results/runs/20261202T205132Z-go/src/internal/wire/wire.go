// Package wire decodes the JSON argument objects shared by both adapters and
// encodes results. It checks JSON types only; value rules live in core.
package wire

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"math"
	"strconv"
	"strings"

	"artifacts/internal/core"
)

// Object is a decoded JSON object with undecoded member values.
type Object map[string]jsontext.Value

// ParseObject strictly parses a JSON object: invalid UTF-8, lone surrogates,
// duplicate names and trailing data are rejected.
func ParseObject(data []byte) (Object, error) {
	var o Object
	if err := json.Unmarshal(data, &o); err != nil || o == nil {
		return nil, core.Errorf(core.InvalidRequest, "expected a valid JSON object")
	}
	return o, nil
}

// String returns the named string member, or nil if absent.
func (o Object) String(name string) (*string, error) {
	v, ok := o[name]
	if !ok {
		return nil, nil
	}
	var s string
	if v.Kind() != '"' || json.Unmarshal(v, &s) != nil {
		return nil, core.Errorf(core.InvalidRequest, "%s must be a string", name)
	}
	return &s, nil
}

// Int returns the named integer member, or nil if absent. Values beyond int64
// are clamped, which keeps their ordering relative to every real version.
func (o Object) Int(name string) (*int64, error) {
	v, ok := o[name]
	if !ok {
		return nil, nil
	}
	if v.Kind() == '0' {
		if n, ok := integer(string(v)); ok {
			return &n, nil
		}
	}
	return nil, core.Errorf(core.InvalidRequest, "%s must be an integer", name)
}

// integer evaluates a JSON number exactly, accepting forms such as 2.0 or 2e1.
func integer(s string) (int64, bool) {
	s, negative := strings.CutPrefix(s, "-")
	exp := 0
	if i := strings.IndexAny(s, "eE"); i >= 0 {
		// Out-of-range exponents saturate, which is what is wanted here.
		e, _ := strconv.Atoi(s[i+1:])
		exp = max(min(e, 1<<30), -(1 << 30))
		s = s[:i]
	}
	whole, frac, _ := strings.Cut(s, ".")
	digits := strings.TrimLeft(whole+frac, "0")
	if digits == "" {
		return 0, true
	}
	exp -= len(frac)
	trimmed := strings.TrimRight(digits, "0")
	exp += len(digits) - len(trimmed)
	if exp < 0 {
		return 0, false
	}
	n := int64(math.MaxInt64)
	if len(trimmed)+exp <= 19 {
		if p, err := strconv.ParseInt(trimmed+strings.Repeat("0", exp), 10, 64); err == nil {
			n = p
		}
	}
	if negative {
		n = -n
	}
	return n, true
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Publish decodes publish_artifact arguments.
func Publish(o Object) (in core.PublishInput, err error) {
	title, err := o.String("title")
	if err != nil {
		return in, err
	}
	html, err := o.String("html")
	// A missing member becomes "", which core rejects.
	return core.PublishInput{Title: deref(title), HTML: deref(html)}, err
}

// Revision decodes the members of an update other than the id. expected is nil
// if expected_version is absent.
func Revision(o Object) (title *string, html string, expected *int64, err error) {
	if title, err = o.String("title"); err != nil {
		return
	}
	h, err := o.String("html")
	if err != nil {
		return
	}
	html = deref(h)
	expected, err = o.Int("expected_version")
	return
}

// ID decodes the required id member.
func ID(o Object) (string, error) {
	id, err := o.String("id")
	if err == nil && id == nil {
		err = core.Errorf(core.InvalidRequest, "id is required")
	}
	return deref(id), err
}

// ErrorBody is the error envelope.
type ErrorBody struct {
	Error *core.Error `json:"error"`
}

// Marshal encodes a response value.
func Marshal(v any) ([]byte, error) { return json.Marshal(v) }
