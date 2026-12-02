// Package core implements the four artifact capabilities. It knows nothing
// about HTTP or JSON-RPC.
package core

import "errors"

// Artifact is one version of an artifact.
type Artifact struct {
	ID        string `json:"id"`
	Version   int    `json:"version"`
	Title     string `json:"title"`
	HTML      string `json:"html"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

// VersionSummary describes a version without its content.
type VersionSummary struct {
	Version   int    `json:"version"`
	Title     string `json:"title"`
	CreatedAt string `json:"created_at"`
}

// VersionPage is a page of version summaries, oldest first.
type VersionPage struct {
	ID         string           `json:"id"`
	Versions   []VersionSummary `json:"versions"`
	NextCursor *string          `json:"next_cursor"`
}

// Code is a stable error code.
type Code string

// Error codes.
const (
	CodeInvalidRequest       Code = "invalid_request"
	CodeTooLarge             Code = "too_large"
	CodeNotFound             Code = "not_found"
	CodeVersionConflict      Code = "version_conflict"
	CodePreconditionFailed   Code = "precondition_failed"
	CodePreconditionRequired Code = "precondition_required"
)

// Error is a capability error. Any other error type is an internal failure.
type Error struct {
	Code    Code   `json:"code"`
	Message string `json:"message"`
	// CurrentVersion is set for version_conflict and precondition_failed.
	CurrentVersion int `json:"current_version,omitempty"`
}

func (e *Error) Error() string { return string(e.Code) + ": " + e.Message }

// ErrorBody is the serialized form of an Error.
type ErrorBody struct {
	Error *Error `json:"error"`
}

// Invalid returns an invalid_request error.
func Invalid(message string) *Error {
	return &Error{Code: CodeInvalidRequest, Message: message}
}

// NotFound returns a not_found error.
func NotFound(message string) *Error {
	return &Error{Code: CodeNotFound, Message: message}
}

// AsError extracts a capability error.
func AsError(err error) (*Error, bool) {
	var e *Error
	ok := errors.As(err, &e)
	return e, ok
}
