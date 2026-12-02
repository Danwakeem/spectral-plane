# Notes

## Layout
- `src/core.ts`: the four capabilities and all validation. `src/storage.ts`: storage interface.
  `src/fs-storage.ts`: filesystem implementation. `src/http.ts`, `src/mcp.ts`: adapters.
- No runtime dependencies. TypeScript and `@types/node` are build-time only.
- `test.sh` runs the TypeScript sources directly, so it tests `src/`, not `dist/`.

## Storage and durability
- `DATA_DIR/artifacts/<id>/<version>`: one JSON metadata line followed by the raw HTML.
- Files are completed in `DATA_DIR/tmp` and published by atomic `rename` (new artifact) or
  `link` (new version). `link` refuses to overwrite, which is the compare-and-swap that lets
  exactly one concurrent update win. The filesystem must support hard links.
- No fsync (power loss is out of scope). `tmp/` is emptied at startup.
- Finding the latest version lists the artifact's directory: linear in its number of versions.

## Decisions on ambiguous points
- IDs are 32 lower-case hex characters (128 random bits), safe on case-insensitive filesystems.
- Cursors carry an HMAC bound to the artifact ID, keyed by `DATA_DIR/cursor-secret`, so forged
  or foreign cursors are rejected. They stay valid across restarts and later updates.
- `title` or `html` containing an unpaired surrogate, and request bodies or MCP lines that are
  not valid UTF-8, are rejected: they could not be returned byte-for-byte.
- Optional fields set to `null` are the wrong type (`invalid_request`), not "omitted".
- Unknown JSON fields, tool arguments and query parameters are ignored. A repeated `limit` or
  `cursor` parameter is `invalid_request`.
- Validation errors precede `not_found` for every capability, not only update.
- HTTP request bodies are limited to 8 MiB rather than 2 MiB, so that 1 MiB of HTML is accepted
  however it is JSON-escaped. The request `Content-Type` is not checked.
- An unsupported method on a known path is `404 not_found` (the spec defines no 405). `HEAD`
  is therefore also 404.
- `If-None-Match` uses weak comparison (RFC 9110), so `W/"v1"` matches. `If-Match` must be
  exactly one strong tag.
- A positive version number too large to exist is `404`, not `400`.
- Unexpected failures return `500` with code `internal_error` (MCP: JSON-RPC `-32603`).
- Timestamps include milliseconds.

## MCP
- `initialize` always answers `2025-06-18`. `ping` is supported. Requests are not rejected if
  sent before `initialize`.
- Requests are processed one at a time, in order. Notifications are ignored and never executed.
- Batches and `id: null` are `-32600`. Lines over 16 MiB are refused.

## Verification
- `bash build.sh && bash test.sh` succeeds (11 tests).
- MCP checked by hand through `mcp.sh`: `initialize`, `tools/list`, publish, `not_found`,
  unknown method, and exit on end of input.
- **The HTTP server was not checked by hand:** the shell commands that would have started it and
  called it with `curl` were denied permission. `test/adapters.test.ts` does start it as a real
  process (from `src/`, not through `start.sh` and `dist/`) and exercises it over HTTP.

## Not done
- The manual HTTP check above, so `start.sh` has never been run.
- No authentication, rate limiting, storage quota or `Origin`/`Host` checking. Any local
  process (and, since `Content-Type` is not checked, a web page doing a simple cross-origin
  POST) can publish.
- Nothing enforces the one-process-per-`DATA_DIR` assumption with a lock.
