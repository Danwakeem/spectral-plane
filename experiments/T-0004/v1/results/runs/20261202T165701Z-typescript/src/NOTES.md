# Notes

## Layout
`src/core.ts` (capabilities, validation), `src/store.ts` (storage interface, in-memory store),
`src/http.ts` (adapter), `src/main.ts` (wiring). No runtime dependencies.

## Decisions
- Concurrency: `ArtifactStore.append` is an atomic compare-and-append. The core's earlier read
  only produces a good error; the store decides the winner, so a persistent store must keep
  that atomicity.
- Core uses camelCase (`publishArtifact`, ...); snake_case exists only in the HTTP adapter.
- Strings containing lone surrogates, and bodies that are not valid UTF-8, are `invalid_request`:
  they could not be returned byte-for-byte.
- `expected_version: 1.0` is accepted (JSON.parse cannot tell it from `1`).
- When several fields are invalid, only the first is reported. Publish checks title then html;
  update checks expected_version, html, title.
- Bodies over 2 MiB are `413`. This includes html under 1 MiB that is so heavily `\u`-escaped
  that the body passes 2 MiB (the task permits this).
- `/versions/{n}` accepts decimal digits only (`01` means 1); `n` is checked before existence.
- Unsupported methods on known paths, and trailing slashes, are `404 not_found`. Query strings,
  unknown body fields and the request Content-Type are ignored.
- IDs are 128 random bits, base64url. Times have millisecond precision.
- Unexpected failures return `500` with code `internal_error`, outside the specified codes.

## Not done
- Data is lost on restart, and memory grows without bound (no quotas or deletion).
- No authentication, rate limiting or graceful shutdown.
