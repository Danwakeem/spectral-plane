// Package wire converts untyped JSON fields into the typed capability inputs.
// Both adapters use it, so type errors are reported identically.
package wire

import (
	"bytes"
	"encoding/json"
	"io"
	"math"
	"strconv"
	"unicode/utf8"

	"artifacts/internal/core"
)

// Fields is a decoded JSON object. Names are matched case-sensitively.
type Fields map[string]json.RawMessage

// Object decodes a JSON object.
func Object(data []byte) (Fields, error) {
	if !utf8.Valid(data) {
		return nil, core.Invalid("input must be valid UTF-8")
	}
	var f Fields
	if err := json.Unmarshal(data, &f); err != nil || f == nil {
		return nil, core.Invalid("expected a JSON object")
	}
	return f, nil
}

// OptString returns nil if the field is absent. null is a type error.
func (f Fields) OptString(name string) (*string, error) {
	raw, ok := f[name]
	if !ok {
		return nil, nil
	}
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || raw[0] != '"' {
		return nil, core.Invalid(name + " must be a string")
	}
	if hasLoneSurrogate(raw) {
		return nil, core.Invalid(name + " contains an unpaired surrogate")
	}
	var s string
	if err := json.Unmarshal(raw, &s); err != nil {
		return nil, core.Invalid(name + " must be a string")
	}
	return &s, nil
}

// String returns a required string.
func (f Fields) String(name string) (string, error) {
	s, err := f.OptString(name)
	if err != nil {
		return "", err
	}
	if s == nil {
		return "", core.Invalid(name + " is required")
	}
	return *s, nil
}

// OptInt returns nil if the field is absent. Integral numbers such as 2.0 are
// accepted; values beyond the int range saturate.
func (f Fields) OptInt(name string) (*int, error) {
	raw, ok := f[name]
	if !ok {
		return nil, nil
	}
	s := string(bytes.TrimSpace(raw))
	bad := core.Invalid(name + " must be an integer")
	if s == "" || (s[0] != '-' && (s[0] < '0' || s[0] > '9')) {
		return nil, bad
	}
	if n, err := strconv.Atoi(s); err == nil {
		return &n, nil
	}
	x, err := strconv.ParseFloat(s, 64)
	if err != nil || x != math.Trunc(x) {
		return nil, bad
	}
	n := int(x)
	if x >= math.MaxInt {
		n = math.MaxInt
	} else if x <= math.MinInt {
		n = math.MinInt
	}
	return &n, nil
}

// Int returns a required integer.
func (f Fields) Int(name string) (int, error) {
	n, err := f.OptInt(name)
	if err != nil {
		return 0, err
	}
	if n == nil {
		return 0, core.Invalid(name + " is required")
	}
	return *n, nil
}

// hasLoneSurrogate reports \u escapes that encoding/json would silently turn
// into U+FFFD, which would alter the content. raw must be a valid JSON string.
func hasLoneSurrogate(raw []byte) bool {
	unit := func(i int) (uint64, bool) {
		if i+6 > len(raw) || raw[i] != '\\' || raw[i+1] != 'u' {
			return 0, false
		}
		u, err := strconv.ParseUint(string(raw[i+2:i+6]), 16, 16)
		return u, err == nil
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] != '\\' {
			continue
		}
		u, ok := unit(i)
		if !ok {
			i++ // skip the escaped character
			continue
		}
		switch {
		case u >= 0xDC00 && u <= 0xDFFF:
			return true
		case u >= 0xD800 && u <= 0xDBFF:
			low, ok := unit(i + 6)
			if !ok || low < 0xDC00 || low > 0xDFFF {
				return true
			}
			i += 11
		default:
			i += 5
		}
	}
	return false
}

// Publish decodes publish_artifact input.
func Publish(f Fields) (in core.PublishInput, err error) {
	if in.Title, err = f.String("title"); err != nil {
		return
	}
	in.HTML, err = f.String("html")
	return
}

// Content decodes the content fields of an update.
func Content(f Fields) (html string, title *string, err error) {
	if title, err = f.OptString("title"); err != nil {
		return
	}
	html, err = f.String("html")
	return
}

// Encode writes v as one line of JSON without HTML escaping.
func Encode(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}
