# Notes

Standard library only (including `encoding/json/v2`).

## Layout

- `internal/core`: the four capabilities, validation, cursors, `Store` interface.
- `internal/fsstore`: filesystem store.
- `internal/wire`: JSON type checks shared by both adapters.
- `internal/httpapi`, `internal/mcp`: adapters.
- `main.go`: `artifacts http|mcp`.

## Storage

- `DATA_DIR/artifacts/<id>/<version>`: one JSON metadata line, then the raw HTML.
- Files are written in `DATA_DIR/tmp` and renamed into place. No fsync (not required).
- `tmp` is emptied on startup. `DATA_DIR/cursor.key` signs cursors.
- Compare-and-swap uses in-process locks, relying on one process per `DATA_DIR`.
  This is not enforced with a lock file.
- Finding the latest version lists the artifact's directory, so it is O(versions).

## Decisions on ambiguous points

Input
- Explicit `null` is a wrong type (`invalid_request`), even for optional fields.
- Integral JSON numbers such as `2.0` or `2e1` count as integers. Strings do not.
- Unknown members and query parameters are ignored. Duplicate JSON names, repeated
  `limit`/`cursor`, invalid UTF-8 and lone surrogates are `invalid_request`, because
  the text could not be stored unchanged.
- JSON names are case-sensitive.
- Malformed or unknown IDs are `not_found`. IDs are 32 lowercase hex characters.
- A cursor given for an unknown artifact is `invalid_request` (validation comes first).

HTTP
- The body cap is 8 MiB, not 2 MiB, so any valid HTML fits even when fully escaped.
- Request `Content-Type` is not checked.
- With `If-Match` present (alone or with an equal `expected_version`), a mismatch is 412.
- `If-Match: *`, lists, weak tags, `"v0"`, leading zeros and repeated headers are 400.
- `If-None-Match` uses weak comparison, so `W/"v3"` matches.
- Wrong methods on known paths are `404 not_found` (no 405). `HEAD` works like `GET`.
- Unexpected failures (such as a full disk) return 500 `internal_error`, a code outside
  the specification's list.

MCP
- `initialize` always answers `2025-06-18`. `ping` is supported.
- Requests before `initialize` are accepted. Batches are rejected (`-32600`).
- A missing `expected_version` is a tool error, `invalid_request`.
- Non-object `params` or `arguments` are `-32602`.
- Lines over 16 MiB are discarded and answered with `-32600` and a null id.
- Messages are processed one at a time, in order.

Other
- Timestamps have whole-second precision.

## Testing

`test.sh` runs `go vet` and the tests: core (validation, conflicts, concurrency,
pagination, reopen), number parsing, and end-to-end HTTP and MCP against the built
binary, including SIGKILL and restart. The adapters and store have no separate unit
tests. Linux was not tried.

## Unfinished

Nothing from the specification.
