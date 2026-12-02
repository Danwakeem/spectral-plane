# Notes

## Layout

| File | Role |
| --- | --- |
| `src/core.ts` | The four capabilities and all validation. No transport types. |
| `src/storage.ts`, `src/fs-storage.ts` | Storage interface and filesystem implementation. |
| `src/http.ts`, `src/mcp.ts` | Adapters. MCP is implemented directly; there are no runtime dependencies. |
| `test/` | Core tests, plus end-to-end tests that run both adapters as processes. |

## Storage

- `DATA_DIR/artifacts/<id>/<version>`: one JSON header line followed by the raw HTML.
- Files are written under `DATA_DIR/tmp/` and published atomically (`rename` for a new artifact,
  `link` for a new version). `link` fails if the version exists, which is what guarantees that
  only one of several concurrent updates wins. `DATA_DIR` must be on a filesystem with hard links.
- No fsync (power loss is out of scope). `tmp/` is emptied at startup.
- `DATA_DIR/secret` is a random key used to sign cursors.
- IDs are 32 lower-case hex characters, so they are safe on case-insensitive filesystems.

## Decisions on ambiguous points

Validation

- `html` or `title` containing a lone surrogate is `invalid_request`: it has no UTF-8 form.
- `null` is a wrong type, not "omitted".
- With several invalid fields, the first one checked decides the code (title, then html).
- A non-string `id` over MCP is `invalid_request`; any unknown string is `not_found`.
- Unknown body fields, tool arguments and query parameters are ignored.
- `3.0` in JSON is the integer 3.

HTTP

- The body limit is 8 MiB, not 2 MiB, because valid 1 MiB HTML can exceed 2 MiB once escaped.
- Request `Content-Type` is not checked. Bodies must be UTF-8 JSON objects.
- A wrong method on a known path is `404 not_found`. So are trailing slashes.
- `{n}` and `If-Match` must have no leading zeros.
- When `If-Match` and `expected_version` are both present and agree, a mismatch with the latest
  version is `412`.
- `If-None-Match` uses weak comparison (`W/"v3"` matches), as in RFC 9110.
- A repeated `limit` or `cursor` parameter is `invalid_request`.
- Unexpected failures (for example a full disk) return `500` with code `internal_error`, which is
  not in the specification's list.

MCP

- Requests are handled one at a time, in order.
- `ping` is supported. `initialize` always answers `2025-06-18`. Calls are accepted without a
  prior `initialize`.
- Parse errors are `-32700`; invalid messages, including batches, are `-32600`; non-object
  `arguments` are `-32602`.
- Lines over 64 MiB are discarded with a `-32700` error.

## Limitations

- Finding the latest version lists the artifact's directory, so its cost grows with the number of
  versions.
- There is no authentication, deletion or storage quota (none were requested).
- Verified on macOS only; Linux was not tried.
- A manual check may leave a `.manual-data/` directory in the project. It is safe to delete.
