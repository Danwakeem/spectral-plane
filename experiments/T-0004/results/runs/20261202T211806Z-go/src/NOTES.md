# Notes

Standard library only. One binary, `dist/artifacts http|mcp`.

## Layout

- `internal/core`: the four capabilities, all business rules, the `Store` interface.
- `internal/fsstore`: filesystem storage.
- `internal/jsonargs`: JSON type checking shared by both adapters.
- `internal/httpapi`, `internal/mcp`: adapters.

## Storage and durability

- `DATA_DIR/artifacts/<id>/<n>` holds one immutable file per version: a JSON metadata line,
  then the raw HTML. Files are staged in `DATA_DIR/tmp` and renamed into place, so `SIGKILL`
  cannot leave a partial version. Nothing is fsynced (power loss is out of scope).
- The compare-and-swap for updates is a per-artifact in-process lock. It relies on the
  one-process-per-`DATA_DIR` rule, which is **not enforced**. A second concurrent process
  could break updates and would empty `tmp/` while the first is using it.
- IDs are 32 lower-case hex characters, so they stay distinct on case-insensitive filesystems.

## Interpretation of ambiguities

Input
- `null` is a wrong type, including for optional fields. Unknown fields and query parameters
  are ignored. A repeated `limit` or `cursor` is invalid.
- Integral JSON numbers such as `2.0` count as integers; strings such as `"2"` do not.
- Invalid UTF-8 and unpaired surrogate escapes are rejected, because they could not be
  returned unchanged.
- An ID that is empty or malformed is `not_found`; a missing or non-string MCP `id` is
  `invalid_request`.
- Cursors are HMAC-signed with `DATA_DIR/cursor.key`. They survive restarts, are bound to one
  artifact and may be reused with a different `limit`.

HTTP
- The body limit is 8 MiB, not 2 MiB: 1 MiB of HTML can take about 6 MiB once JSON-escaped.
- The request `Content-Type` is not checked. This means a web page open on the same machine
  could send a cross-origin `POST` to the service. There is no authentication.
- A wrong method on a known path is `404 not_found`. `HEAD` behaves like `GET`.
- `If-None-Match` uses weak comparison (RFC 9110), so `W/"v3"` matches.
- `If-Match` must be exactly one `"v<n>"` with `n >= 1` and no leading zeros. If it agrees
  with `expected_version`, a mismatch is reported as `412`.
- Storage failures return `500` with code `internal`, which is outside the specified list.
- Errors that Go's server produces before routing (malformed request, oversized headers) are
  plain text, not JSON.

MCP
- `initialize` always answers `2025-06-18`. Calls made before `initialize` are accepted.
- `ping` is supported. Batches are rejected (removed in `2025-06-18`).
- Non-object `arguments` is `-32602`; storage failures are `-32603`.
- A missing `expected_version` is `invalid_request`; `precondition_required` is HTTP only.
- Requests are handled one at a time. Lines over 16 MiB are rejected.

## Tests

`test.sh` runs `go vet` and the tests, with the race detector when a C compiler is available.
`cmd/artifacts` starts real processes, kills them with `SIGKILL` (also during writes) and
checks that HTTP and MCP read each other's data.

## Unfinished

Nothing in the specification. Only macOS (arm64) was tried; Linux was not.
