# Notes

## Layout
- `src/core.rs`: the four capabilities, validated input types, business rules. No transport types.
- `src/storage.rs`: `Storage` trait and `FsStorage`.
- `src/args.rs`: JSON field to core type conversion, shared by both adapters.
- `src/http.rs`, `src/mcp.rs`: adapters. One binary: `artifacts <http|mcp>`.

## Storage
- `DATA_DIR/artifacts/<id>/<n>` holds one immutable file per version (JSON header line, raw html).
- Writes are staged in `DATA_DIR/tmp/` and renamed into place, so `SIGKILL` cannot expose a
  partial write. No fsync (not required). `tmp/` is emptied at start-up.
- The update compare-and-swap is an in-process mutex around "check latest, rename". This relies on
  the stated guarantee that only one process uses a `DATA_DIR`; two concurrent processes are not
  safe.

## Decisions on ambiguous points
- IDs are 32 lowercase hex characters (128 random bits). Lowercase only, so that case-insensitive
  filesystems cannot alias them. Any other id, however malformed, is `not_found`.
- Cursors are `<last version>.<keyed BLAKE3 MAC>`, keyed by `DATA_DIR/cursor.key`, bound to the
  artifact and valid across restarts. A cursor may be combined with a different `limit`.
- An explicit `null` is a wrong type (`invalid_request`), not an omitted field.
- Integers must be written as JSON integers: `1.0`, `"1"` and numbers beyond 64 bits are
  `invalid_request`. In URLs and `If-Match`, a very large digit string is well-formed but matches
  nothing (404 or 412).
- With several invalid fields, the first of `id`, `title`, `html`, `expected_version` /
  `limit`, `cursor` is reported.
- Unknown body fields, tool arguments and query parameters are ignored. Repeating `limit` or
  `cursor` is `invalid_request`.
- Title trimming uses the Unicode `White_Space` property.
- Timestamps have whole-second precision.

### HTTP
- The request body limit is 8 MiB, not 2 MiB (rejecting above 2 MiB is optional), so that every
  valid html is accepted even when JSON escaping expands it. Oversize bodies are drained up to
  32 MiB so the client can read the 413.
- The request `Content-Type` is not checked.
- An unsupported method on a known path is `404 not_found`. `HEAD` behaves like `GET`. Trailing
  slashes are not accepted.
- `If-None-Match` uses weak comparison (RFC 9110). `If-Match` must be exactly one `"v<n>"` with no
  leading zero. If both `If-Match` and `expected_version` are given and equal, a mismatch is 412.
- Storage failures return `500` with code `internal_error` (not in the spec's list).

### MCP
- `initialize` always answers `2025-06-18`; a client that cannot use it should disconnect.
- Calls are not rejected if made before `initialize`. `ping` is supported.
- Requests are handled one at a time. Batches are rejected (`-32600`), bad JSON is `-32700`,
  storage failures are `-32603`, and lines over 16 MiB are rejected.

## Not done
- No authentication, and no protection against browser-originated requests to localhost.
- No timeouts or connection limits for slow HTTP clients.
- Power-loss durability (fsync) is out of scope.
