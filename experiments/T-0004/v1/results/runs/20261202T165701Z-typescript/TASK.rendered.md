# Benchmark task: artifact publishing service

You are implementing a small backend service in **TypeScript (Node.js runtime; bun and deno are not installed)**. Work only in the current
directory, which starts empty except for this file. Nobody will answer questions: make
reasonable decisions, record them in `NOTES.md`, and finish the job.

## Product context

Spectral Plane stores durable AI artifacts. An artifact is a single HTML document with a
title, a stable server-generated ID and an immutable version history. Different agents publish
artifacts and later revise them. This task builds the core of that capability and one HTTP
adapter over it.

## Architecture requirements

1. **Capability core.** Implement three capabilities with typed inputs and outputs, input
   validation, and no HTTP types in their signatures:
   - `publish_artifact(title, html) -> artifact` creates an artifact at version 1.
   - `get_artifact(id, version?) -> artifact` returns the latest version or a specific one.
   - `update_artifact(id, expected_version, html, title?) -> artifact` creates the next version
     only if `expected_version` equals the current latest version (optimistic concurrency).
     If `title` is omitted, the previous title is kept.
   A fourth read, `list_versions(id)`, returns version summaries.
2. **Storage interface.** The core depends on a storage interface, not a concrete store.
   Provide one in-memory implementation. Do not use a database, network service or cloud SDK.
   Version history is append-only: a stored version never changes.
3. **HTTP adapter.** A thin layer that maps HTTP requests to the capabilities and capability
   errors to HTTP responses, as specified below.
4. **Concurrency.** The server must be safe under concurrent requests. Two updates with the
   same `expected_version` must never both succeed.
5. **Tests.** Write automated tests for the capability core, including validation and
   version conflicts.

## Validation rules

| Field | Rule | Error |
| --- | --- | --- |
| `title` | Required on publish, optional on update. A JSON string. After trimming whitespace it must be non-empty and at most 200 characters (Unicode code points). Store the trimmed value. | `invalid_request` (400) |
| `html` | Required. A JSON string, non-empty, at most **1,048,576 bytes when UTF-8 encoded**. Stored and returned byte-for-byte unchanged. | empty or wrong type: `invalid_request` (400); too long: `too_large` (413) |
| `expected_version` | Required on update. A JSON integer ≥ 1. | `invalid_request` (400) |
| body | Must be a JSON object. | `invalid_request` (400) |

A request body larger than 2 MiB may be rejected with `413 too_large` before parsing.

## HTTP API

All responses have `Content-Type: application/json`. Times are RFC 3339 UTC strings.
IDs are server-generated, unique, never reused, and match `^[A-Za-z0-9_-]{8,64}$`.

An artifact object:

```json
{
  "id": "string",
  "version": 1,
  "title": "string",
  "html": "string",
  "created_at": "2026-01-01T00:00:00Z",
  "updated_at": "2026-01-01T00:00:00Z"
}
```

`created_at` is when version 1 was published. `updated_at` is when the returned version was
created.

Every error uses this body:

```json
{ "error": { "code": "invalid_request", "message": "human-readable text" } }
```

Codes: `invalid_request`, `too_large`, `not_found`, `version_conflict`.

### Endpoints

| Method and path | Success | Errors |
| --- | --- | --- |
| `GET /healthz` | `200 {"status":"ok"}` | |
| `POST /artifacts` with `{"title","html"}` | `201` artifact at version 1 | 400, 413 |
| `GET /artifacts/{id}` | `200` latest version | 404 `not_found` |
| `GET /artifacts/{id}/versions` | `200 {"id": "...", "versions": [{"version": 1, "title": "...", "created_at": "..."}]}`, ascending by version, no `html` | 404 |
| `GET /artifacts/{id}/versions/{n}` | `200` artifact at version `n` | 400 if `n` is not a positive integer; 404 if the artifact or version does not exist |
| `PUT /artifacts/{id}` with `{"expected_version","html","title"?}` | `200` artifact at the new version (`expected_version + 1`) | 400, 413, 404; `409 version_conflict` if `expected_version` is not the latest version. The 409 error object also includes `"current_version": <int>`. |

On `PUT`, check that the artifact exists (404) before checking the version (409). Validation
errors (400/413) take precedence over both.

Any other path returns `404` with code `not_found`.

## Deliverables and run contract

The benchmark scripts use only these files. They must work on macOS and Linux with the
toolchain already installed. Do not install anything globally.

- `build.sh`: builds the service from a clean checkout. It may fetch dependencies. It must
  place everything needed to run the service, except the language runtime itself, in `./dist/`.
- `start.sh`: runs the service from `./dist/` in the foreground. It listens on `127.0.0.1` on
  the port in the `PORT` environment variable.
- `test.sh`: runs your automated tests and exits non-zero on failure.
- `NOTES.md`: a short list of decisions and anything unfinished.

You are done when `bash build.sh && bash test.sh` succeeds and the server started with
`PORT=8080 bash start.sh` passes your own manual checks with `curl`.

Setup hint: start with `npm init -y`.
