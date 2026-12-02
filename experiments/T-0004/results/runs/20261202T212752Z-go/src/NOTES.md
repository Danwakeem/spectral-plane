# Notes

Standard library only. Layout: `internal/core` (capabilities, rules, storage interface),
`internal/fsstore` (filesystem store), `internal/wire` (JSON to typed input, shared by both
adapters), `internal/httpapi`, `internal/mcp`, `cmd/artifacts` (`http` or `mcp`).

## Storage
- `artifacts/<id>/<n>`: one file per version (a JSON metadata line, then the raw HTML).
- Writes are staged in `tmp/` and renamed into place, so `SIGKILL` cannot expose a partial
  write. `tmp/` is emptied at startup. No fsync (not required).
- Compare-and-append is atomic under an in-process mutex. There is no inter-process lock, because
  the spec guarantees one process per `DATA_DIR`. Running two at once is unsafe.
- Finding the latest version lists the artifact's directory: O(number of versions).
- `cursor.key` signs cursors, so forged cursors and cursors of other artifacts are rejected
  while real ones survive restarts.
- IDs are 32 lowercase hex characters, safe on case-insensitive filesystems (macOS).

## Choices on ambiguous points
Input:
- Explicit `null` for any field, including optional ones, is `invalid_request`.
- Integral JSON numbers such as `2.0` count as integers. Huge integers are valid but match nothing.
- Unknown fields and query parameters are ignored; field names are case-sensitive.
- Invalid UTF-8 and unpaired `\u` surrogates are rejected: they could not be stored unchanged.
- Titles are trimmed using Unicode white space.
- Timestamps have one-second precision.

HTTP:
- Body limit is 8 MiB, not 2 MiB: a valid 1 MiB document can exceed 2 MiB once JSON-escaped.
- A wrong method on a known path, including `HEAD`, and trailing slashes give `404 not_found`.
- Request `Content-Type` is not checked.
- `If-None-Match` uses weak comparison (RFC 9110), so `W/"v3"` matches.
- When `If-Match` is present (even with an equal `expected_version`), a mismatch is `412`.
- Repeated `limit`, `cursor` or `If-Match` is `400`.
- An invalid cursor is `400` even if the artifact does not exist (validation comes first).
- Storage failures give `500` with code `internal_error`, which is outside the spec's list.
  Malformed HTTP rejected by Go's server itself does not have a JSON body.

MCP:
- Messages are processed sequentially. `ping` is supported.
- Any requested protocol version is answered with `2025-06-18`.
- Requests are not refused before `initialize`.
- Notifications are never executed. Batches and `id: null` give `-32600`.
- Non-object `arguments` give `-32602`; storage failures give `-32603`.
- Lines over 16 MiB are discarded and answered with `-32700` and a null id.

## Unfinished
Nothing from the spec. Not tested on Linux (only macOS). Power-loss safety, authentication and
deletion are out of scope.
