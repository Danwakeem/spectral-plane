# Notes

## Layout
- `src/capability.rs`: the four capabilities, validation and rules; no transport types.
- `src/storage.rs`: `Storage` trait and `FsStorage`.
- `src/input.rs`: JSON arguments to typed inputs, and the error object (shared by adapters).
- `src/http.rs`, `src/mcp.rs`: adapters. The binary is `artifacts <http|mcp>`.
- `tests/core.rs` (core), `tests/adapters.rs` (real binary, including SIGKILL).

## Storage
`DATA_DIR/artifacts/<id>/<n>` holds one line of JSON metadata followed by the raw HTML.
Files are written under `DATA_DIR/tmp` and renamed into place, so a killed process leaves
no partial version. `tmp` is emptied on startup. No fsync, as power loss is out of scope.
Compare-and-append is protected by in-process locks, which relies on the stated rule that
only one process uses a `DATA_DIR` at a time. This is not enforced.

## Decisions
- IDs are 32 lowercase hex characters (128 random bits). Any other unknown ID is `not_found`.
- Timestamps have millisecond precision (`2026-01-01T00:00:00.000Z`).
- Cursors are authenticated (HMAC, key in `DATA_DIR/cursor.key`), so forged cursors and
  cursors of another artifact are rejected, and real ones survive restarts. A cursor may be
  reused with a different `limit`.
- An explicit JSON `null` for an optional field is a wrong type (`invalid_request`).
- Integer fields must be JSON integers: `1.0`, `"1"` and values beyond 64 bits are invalid.
- Unknown body fields, tool arguments and query parameters are ignored. A repeated `limit`
  or `cursor` query parameter is `invalid_request`.
- With several invalid fields, the first one checked determines the code.
- `list_versions` validates `limit` and `cursor` before looking up the artifact.
- Request bodies up to 8 MiB are parsed (not just 2 MiB), so that every valid document is
  accepted however it is escaped. Larger bodies get `413 too_large`.
- Request `Content-Type` is not checked.
- Wrong methods on known paths and trailing slashes are `404 not_found`. `HEAD` works like `GET`.
- `If-None-Match` uses weak comparison (RFC 9110). Very large numbers in a version path or
  `If-Match` are well formed but match nothing.
- Storage failures, which the spec has no code for, give HTTP 500 `internal_error` or
  JSON-RPC `-32603`; details go to stderr.
- MCP: requests are handled one at a time. `initialize` always answers `2025-06-18`.
  `ping` is supported. Requests before `initialize` are accepted. Batches are rejected
  (`-32600`), as are lines over 16 MiB.

## Unfinished / limitations
- Nothing from the spec is knowingly missing.
- Tested on macOS only; Linux was not run.
- No request timeouts, connection limits or graceful shutdown.
