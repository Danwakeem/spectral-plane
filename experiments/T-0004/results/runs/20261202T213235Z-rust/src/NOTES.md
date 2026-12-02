# Notes

## Layout

- `src/capability.rs`: the four capabilities and every business rule
- `src/storage.rs`: `Storage` trait and the filesystem implementation
- `src/http.rs`, `src/mcp.rs`: adapters; `src/input.rs`: JSON field extraction they share
- `tests/core.rs`: core tests; `tests/adapters.rs`: end-to-end tests, including `SIGKILL`

## Storage and durability

- One file per version, `DATA_DIR/artifacts/<id>/<n>`: a JSON header line, then the raw HTML.
- Files are written in `DATA_DIR/tmp` and renamed into place; `tmp` is emptied at startup.
  This survives a killed process. There is no fsync, so it does not survive power loss.
- Compare-and-append is guarded by in-process locks. This relies on the stated rule that only
  one process uses a `DATA_DIR` at a time. Running two at once is unsafe.
- IDs are 128 random bits as 32 lowercase hex digits. Mixed case is avoided because macOS
  filesystems are usually case-insensitive.
- Cursors are a position plus an HMAC over position and artifact ID, keyed by
  `DATA_DIR/cursor.key`, so forged or foreign cursors are rejected and real ones survive restarts.

## Choices where the specification was silent or ambiguous

- An explicit `null` is a wrong type, even for optional fields (`title`, `version`, `limit`,
  `cursor`, `expected_version`).
- Integers must be JSON integer literals that fit in 64 bits: `1.0`, `"1"` and `1e30` are invalid.
- Unknown JSON fields, tool arguments and query parameters are ignored. A repeated `limit` or
  `cursor` parameter is invalid.
- Timestamps have whole-second precision.
- Validation comes before `not_found` for reads too. A cursor sent for an unknown artifact is
  therefore `invalid_request`, since no cursor was ever issued for it.
- Storage failures give HTTP 500 (or an MCP tool error) with the extra code `internal_error`.

### HTTP

- A wrong method on a known path, or a trailing slash, is `404 not_found` (there is no 405).
- The request `Content-Type` is not checked.
- Bodies over 2 MiB get 413 before anything else is checked, on any path. This includes the rare
  valid `html` whose JSON escaping inflates it past 2 MiB; the specification permits this.
  Up to 16 MiB is read and discarded so the client can receive the response; beyond that the
  connection may be reset.
- `If-None-Match` uses weak comparison (`W/"v1"` matches), as in RFC 9110.
- `If-Match` with leading zeros, `*`, a weak tag, a list or repeated headers is malformed.
- When `If-Match` and an equal `expected_version` are both sent, a mismatch is 412.
- A very large `n` in `/versions/{n}` is a valid positive integer, so 404 rather than 400.

### MCP

- `initialize` always answers `2025-06-18`; a missing `protocolVersion` is `-32602`.
- `ping` is supported. Calls made before `initialize` are not refused.
- Batches are rejected (`-32600`); invalid JSON is `-32700`.
- Requests are handled one at a time, in order. Input line length is not limited.

## Unfinished / not covered

- Nothing required is missing.
- Built and tested on macOS only; Linux has not been tried.
- No authentication, request timeouts, graceful shutdown or storage quota.
