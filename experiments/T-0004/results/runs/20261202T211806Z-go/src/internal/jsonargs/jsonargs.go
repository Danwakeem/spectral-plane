// Package jsonargs turns an untyped JSON object into the typed values the core
// accepts. Both adapters use it, so type errors behave the same in each. Range
// and length rules stay in the core.
package jsonargs

import (
	"bytes"
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"unicode/utf8"

	"artifacts/internal/core"
)

// Object is a decoded JSON object.
type Object map[string]json.RawMessage

// Parse decodes data, which must be exactly one JSON object in valid UTF-8.
func Parse(data []byte) (Object, error) {
	if !utf8.Valid(data) {
		return nil, core.Invalid("input must be valid UTF-8")
	}
	var o Object
	if err := json.Unmarshal(data, &o); err != nil || o == nil {
		return nil, core.Invalid("input must be a JSON object")
	}
	return o, nil
}

// String returns the named string, or nil if the field is absent. JSON null is
// a type error.
func (o Object) String(name string) (*string, error) {
	raw, ok := o[name]
	if !ok {
		return nil, nil
	}
	if len(raw) == 0 || raw[0] != '"' {
		return nil, core.Invalid("%s must be a string", name)
	}
	// encoding/json silently replaces unpaired surrogates with U+FFFD, which
	// would alter the content.
	if hasLoneSurrogate(raw) {
		return nil, core.Invalid("%s contains an unpaired surrogate", name)
	}
	var s string
	if err := json.Unmarshal(raw, &s); err != nil {
		return nil, core.Invalid("%s must be a string", name)
	}
	return &s, nil
}

// Int returns the named integer, or nil if the field is absent. Integral
// spellings such as 2.0 are accepted; very large values saturate.
func (o Object) Int(name string) (*int, error) {
	raw, ok := o[name]
	if !ok {
		return nil, nil
	}
	n, ok := parseInt(string(bytes.TrimSpace(raw)))
	if !ok {
		return nil, core.Invalid("%s must be an integer", name)
	}
	return &n, nil
}

func parseInt(s string) (int, bool) {
	// raw is valid JSON, so anything ParseFloat accepts here is a number.
	n, err := strconv.Atoi(s)
	if err == nil {
		return n, true
	}
	if errors.Is(err, strconv.ErrRange) {
		return n, true // Atoi saturates
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || f != math.Trunc(f) {
		return 0, false
	}
	switch {
	case f >= math.MaxInt64:
		return math.MaxInt, true
	case f <= math.MinInt64:
		return math.MinInt, true
	}
	return int(f), true
}

// hasLoneSurrogate scans a syntactically valid JSON string literal.
func hasLoneSurrogate(raw []byte) bool {
	unit := func(i int) (rune, bool) {
		if i+6 > len(raw) || raw[i] != '\\' || raw[i+1] != 'u' {
			return 0, false
		}
		v, err := strconv.ParseUint(string(raw[i+2:i+6]), 16, 16)
		return rune(v), err == nil
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] != '\\' {
			continue
		}
		r, ok := unit(i)
		if !ok {
			i++ // skip the escaped character
			continue
		}
		i += 5
		switch {
		case r >= 0xDC00 && r <= 0xDFFF:
			return true
		case r >= 0xD800 && r <= 0xDBFF:
			low, ok := unit(i + 1)
			if !ok || low < 0xDC00 || low > 0xDFFF {
				return true
			}
			i += 6
		}
	}
	return false
}
