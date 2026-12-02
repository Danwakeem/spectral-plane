# Artifact service specification (benchmark v2)

Implement this service in **TypeScript**. Toolchain: Node.js 26 with npm 11 (`node`, `npm`); no bun or deno. Start with `npm init -y`.

The current directory starts empty except for this file. Nobody will answer questions: when
something is ambiguous, pick a reasonable behaviour, record it in `NOTES.md`, and continue.

## 1. Product context

An *artifact* is a single HTML document with a title, a stable server-generated ID and an
immutable, append-only version history. Different AI agents publish artifacts and later revise
them, through HTTP or through MCP (Model Context Protocol). This service is the core of that
capability.

## 2. Architecture

1. **Capability core.** Four capabilities with typed inputs and outputs, input validation, and
   no transport types (HTTP, JSON-RPC) in their signatures:
   - `publish_artifact(title, html) -> artifact` creates version 1.
   - `get_artifact(id, version?) -> artifact` returns the latest version or a specific one.
   - `update_artifact(id, expected_version, html, title?) -> artifact` appends the next version
     only if `expected_version` equals the current latest version. If `title` is omitted the
     previous title is kept.
   - `list_versions(id, limit?, cursor?) -> page` returns version summaries, oldest first.
2. **Storage interface** with one **durable filesystem implementation** under the directory in
   the `DATA_DIR` environment variable (create it if missing). No database server, network
   service or cloud SDK. Embedded libraries are allowed.
3. **Two adapters** over the same core: an HTTP server (section 5) and an MCP stdio server
   (section 6). Neither contains business rules.

## 3. Rules

**Validation** (applies to both adapters):

| Field | Rule | Error |
| --- | --- | --- |
| `title` | Required on publish, optional on update. A string. After trimming leading and trailing whitespace, it must be non-empty and contain at most **200 Unicode code points** (not bytes, not UTF-16 units). Store the trimmed value. | `invalid_request` |
| `html` | Required. A non-empty string of at most **1,048,576 bytes when UTF-8 encoded**. Stored and returned byte-for-byte unchanged. | empty or wrong type: `invalid_request`; too long: `too_large` |
| `expected_version` | An integer ≥ 1. | `invalid_request` |
| `limit` | Optional integer from 1 to 100; default 20. | `invalid_request` |
| `cursor` | Optional opaque string previously returned as `next_cursor` for the same artifact. Anything else is invalid. | `invalid_request` |

**Error precedence** for an update: validation errors, then `precondition_required` (HTTP
only), then `not_found`, then `version_conflict` or `precondition_failed`.

**Concurrency.** The service must be correct under parallel requests. For a given artifact and
expected version, exactly one update succeeds; every other gets `version_conflict`. No
acknowledged update may be lost.

**Durability.** Once the service has returned a success response for a write, the write must
survive the process being killed (`SIGKILL`) and restarted with the same `DATA_DIR`. Protection
against power loss (fsync) is not required. A crash must never leave the data unreadable.
Only one process uses a given `DATA_DIR` at a time, but the HTTP and MCP adapters must read
each other's data: an artifact written by one is visible to the other after a restart.

**IDs** are server-generated, unique, never reused, and match `^[A-Za-z0-9_-]{8,64}$`.

## 4. Data shapes

Artifact:

```json
{"id": "string", "version": 3, "title": "string", "html": "string",
 "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:05:00Z"}
```

`created_at` is when version 1 was created; `updated_at` is when the returned version was
created. Times are RFC 3339 UTC.

Version page:

```json
{"id": "string",
 "versions": [{"version": 1, "title": "string", "created_at": "..."}],
 "next_cursor": "opaque string, or null when there are no more versions"}
```

Error:

```json
{"error": {"code": "version_conflict", "message": "text", "current_version": 3}}
```

Codes: `invalid_request`, `too_large`, `not_found`, `version_conflict`,
`precondition_failed`, `precondition_required`. `current_version` is present on
`version_conflict` and `precondition_failed`.

## 5. HTTP adapter

Listens on `127.0.0.1` on the port in `PORT`. All bodies are JSON with
`Content-Type: application/json`, except `304` responses, which have no body.

| Request | Success | Errors |
| --- | --- | --- |
| `GET /healthz` | `200 {"status":"ok"}` once ready to serve | |
| `POST /artifacts` `{"title","html"}` | `201` artifact, `ETag` header | 400, 413 |
| `GET /artifacts/{id}` | `200` latest version, `ETag` header | 404 |
| `GET /artifacts/{id}/versions/{n}` | `200` that version, `ETag` header | 400 if `n` is not a positive integer; 404 |
| `GET /artifacts/{id}/versions?limit=&cursor=` | `200` version page | 400, 404 |
| `PUT /artifacts/{id}` `{"html","title"?,"expected_version"?}` | `200` new version, `ETag` header | 400, 404, 409, 412, 413, 428 |

Any other path returns `404 not_found`. A request body over 2 MiB may be rejected with
`413 too_large` before parsing.

**ETags.** The ETag of a version is the strong entity tag `"v<version>"`, for example `"v3"`.

- `GET /artifacts/{id}` and `GET /artifacts/{id}/versions/{n}` with an `If-None-Match` header
  that matches the ETag of the version that would be returned (a list of tags or `*` also
  matches) return `304 Not Modified` with the `ETag` header and no body.
- `PUT` takes the expected version from **either** the `If-Match` header (a single strong tag
  `"v<n>"`) **or** the body field `expected_version`:
  - Neither present: `428 precondition_required`.
  - Both present and different, or `If-Match` malformed: `400 invalid_request`.
  - `If-Match` does not match the latest version: `412 precondition_failed` with
    `current_version`.
  - `expected_version` (body only) does not match: `409 version_conflict` with
    `current_version`.

Status mapping: `invalid_request` 400, `not_found` 404, `version_conflict` 409,
`precondition_failed` 412, `too_large` 413, `precondition_required` 428.

## 6. MCP stdio adapter

A Model Context Protocol server on standard input and output: JSON-RPC 2.0, one message per
line (newline-delimited), protocol version `2025-06-18`. It uses the same `DATA_DIR` and
storage as the HTTP adapter. Nothing but protocol messages may be written to stdout; logs go to
stderr. The server exits when stdin closes.

- `initialize` returns `protocolVersion`, `capabilities` with `tools`, and `serverInfo`.
  Negotiate the version as the MCP specification requires: the only supported version is
  `2025-06-18`.
- `tools/list` returns four tools, `publish_artifact`, `get_artifact`, `update_artifact` and
  `list_versions`, each with a JSON Schema `inputSchema` (type `object`) using the field names
  in section 3 (`id`, `version`, `title`, `html`, `expected_version`, `limit`, `cursor`).
- `tools/call` success returns `structuredContent` (the artifact or version page, exactly as
  the HTTP adapter returns it), a `content` array with one `text` item holding the same JSON
  serialized, and `isError: false`.
- A capability error returns a normal result with `isError: true` and `structuredContent`
  holding the error object from section 4 (for example `{"error": {"code": "not_found", ...}}`).
- An unknown tool name returns a JSON-RPC error with code `-32602`. An unknown method returns
  `-32601`. Notifications (no `id`) get no response.

## 7. Deliverables and run contract

The benchmark uses only these files. They must work on macOS and Linux with the toolchain
already installed. Install nothing globally.

- `build.sh`: builds from a clean checkout. It may fetch dependencies. It puts everything
  needed to run, except the language runtime itself, in `./dist/`.
- `start.sh`: runs the HTTP server from `./dist/` in the foreground (`PORT`, `DATA_DIR`).
- `mcp.sh`: runs the MCP stdio server from `./dist/` in the foreground (`DATA_DIR`).
- `test.sh`: runs your automated tests and exits non-zero on failure. Cover the capability
  core, including validation, conflicts and durability.
- `NOTES.md`: decisions and anything unfinished.

You are done when `bash build.sh && bash test.sh` succeeds and you have checked the running
HTTP server and the MCP server by hand.
