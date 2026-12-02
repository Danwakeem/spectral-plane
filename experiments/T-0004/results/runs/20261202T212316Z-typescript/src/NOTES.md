# Notes

## Layout

- `src/core/`: the four capabilities, validation, errors, cursors. No transport types.
- `src/storage/`: the storage interface and the filesystem implementation.
- `src/http/`, `src/mcp/`: the adapters.
- No runtime dependencies. MCP is implemented directly, without an SDK.

## Storage and durability

- `DATA_DIR/artifacts/<id>/<n>.v` holds one JSON header line followed by the raw html.
- Records are written under `DATA_DIR/tmp/` and moved into place atomically (`rename` for a
  new artifact, `link` for a new version). `link` will not overwrite, so it is the
  compare-and-swap for concurrent updates. The file system must support hard links.
- No fsync, as power-loss protection is not required.
- `tmp/` is emptied at startup, which relies on one process per `DATA_DIR`.
- IDs are 32 lower-case hex characters, so case-insensitive file systems are safe.
- Finding the latest version lists the artifact's directory, so its cost grows with the
  number of versions.

## Choices where the spec was open

Validation
- `title` or `html` containing an unpaired surrogate is `invalid_request`: it has no UTF-8
  encoding, so it could not be returned unchanged.
- `"title": null` on update is invalid, not "omitted". Unknown fields are ignored.
- An id that is a string but names no artifact (including malformed ones) is `not_found`.
  A missing or non-string id (possible only over MCP) is `invalid_request`.
- Cursors carry an HMAC keyed by `DATA_DIR/cursor.key`, bound to the artifact id. They do
  not expire and survive restarts.

HTTP
- Request bodies are limited to 8 MiB rather than 2 MiB, so that every valid html is
  accepted however heavily it is JSON-escaped.
- The request `Content-Type` is not checked. Bodies must be valid UTF-8 JSON objects.
- A wrong method on a known path, `HEAD`, and trailing slashes are `404 not_found`.
- `If-None-Match` uses weak comparison (RFC 9110), so `W/"v1"` matches.
- With `If-Match` present (alone or agreeing with the body), a mismatch is `412`.
- A repeated `limit` or `cursor` parameter is `400`.
- Unexpected failures (for example a full disk) return `500` with code `internal_error`,
  which is outside the spec's list. MCP returns JSON-RPC `-32603`.
- Requests that Node's HTTP parser itself rejects get its default response, without a JSON
  body.

MCP
- `initialize` always answers `2025-06-18`; a missing `protocolVersion` is `-32602`.
- `ping` is supported. Calls made before `initialize` are not rejected.
- Messages are processed one at a time, in order. JSON-RPC batches are rejected (`-32600`),
  as this protocol version does not have them.
- Lines over 16 MiB are answered with `-32700` and discarded.
- U+2028 and U+2029 are escaped in output, because some line readers split on them.

## Not done

- No authentication, rate limiting or `Host`/`Origin` checks. Any local process can use the
  HTTP server, and because the request `Content-Type` is not checked, a web page open in a
  local browser could also send it a `POST`.
- No delete or retention, which the spec does not ask for.
- Developed and tested on macOS only. Linux has not been tried.
