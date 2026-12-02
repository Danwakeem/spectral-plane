# Notes

## Layout

| File | Role |
| --- | --- |
| `src/core.ts`, `src/errors.ts` | The four capabilities, validation, conflicts, cursors |
| `src/storage.ts`, `src/fs-storage.ts` | Storage interface and filesystem implementation |
| `src/http.ts`, `src/main-http.ts` | HTTP adapter |
| `src/mcp.ts`, `src/main-mcp.ts` | MCP stdio adapter (hand-written, no SDK) |
| `test/` | Core tests, plus end-to-end tests against the built servers |

There are no runtime dependencies. TypeScript and `@types/node` are used only to build.

## Storage and durability

- `DATA_DIR/artifacts/<id>/v<n>`: line 1 is JSON metadata, line 2 is the html as a JSON string.
  Listing versions reads only line 1.
- Files are staged in `DATA_DIR/tmp` (emptied on startup) and published atomically: `rename` of
  a directory for a new artifact, `link` for a new version. `link` fails if the file exists,
  and that is the compare-and-swap behind updates.
- The filesystem under `DATA_DIR` must therefore support hard links.
- No fsync (not required), so power loss is not covered.
- IDs are 32 lowercase hex characters (128 random bits), safe on case-insensitive filesystems.
- Finding the latest version lists the artifact's directory, so its cost grows with the number
  of versions. An index or cache would be the next step for very long histories.

## Choices where the spec was silent or open

General:
- With several invalid fields, the first is reported (id, title, html, expected_version). In a
  PUT, body fields are checked before `If-Match`.
- An `id` that is a string but malformed is `not_found`; a missing or non-string `id` is
  `invalid_request`.
- An explicit `null` for an optional field is a wrong type, so `invalid_request`.
- Unknown extra fields and query parameters are ignored.
- Title trimming uses JavaScript's `String.prototype.trim`.
- Lone surrogates (`"\ud800"` in JSON) are accepted and returned unchanged. Each counts as 3
  bytes towards the html limit.
- Timestamps include milliseconds.
- Cursors are HMAC-signed with a key kept in `DATA_DIR/cursor.key`, so forged or foreign cursors
  are rejected and issued ones survive restarts. A bad cursor is reported before `not_found`.
- Unexpected failures (such as a full disk) return `500` / JSON-RPC `-32603` with code
  `internal_error`, which is outside the spec's list.

HTTP:
- A wrong method on a known path (including `HEAD`) and a trailing slash are `404 not_found`.
  Paths are not percent-decoded or normalised.
- The request `Content-Type` is not checked. Bodies that are not valid UTF-8 are `400`.
- Bodies over 2 MiB are `413`. They are read and discarded so the client receives the reply.
  This also rejects the rare valid html whose JSON escaping pushes the body over 2 MiB.
- If both `If-Match` and an equal `expected_version` are given, a mismatch is `412`.
- `If-None-Match` uses weak comparison (RFC 9110), so `W/"v1"` matches. `If-Match` must be strong.
- A repeated `limit` or `cursor` parameter is `400`. A version number with leading zeros is
  accepted.

MCP:
- `ping` is supported. All notifications are ignored, including a `tools/call` sent without an
  `id`, so no write happens without an acknowledgement.
- Calls are not refused if `initialize` has not happened yet.
- Messages are processed one at a time, in order. JSON-RPC batches are rejected (`-32600`), as
  are lines over 16 MiB.
- Missing `name` or non-object `arguments` in `tools/call` is `-32602`.

## Not done

- No authentication, rate limiting or storage quota. The server binds to loopback only, but it
  does not check `Host` or `Origin`, so a web page in a local browser could send it a `POST`.
- Nothing enforces "one process per `DATA_DIR`".
- Not run on Linux; only macOS was available.
