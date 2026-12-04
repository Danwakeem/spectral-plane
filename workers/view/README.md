# spectral-view

The artifact origin (R-0003 §1). Published HTML is untrusted, so it is served by its own Worker on its own origin, with no storage bindings. It reads one thing, through one RPC method: `env.API.resolve(linkId)` on `spectral-api`'s `ViewResolver` entrypoint, which calls the core's `viewArtifact` capability (AP-009).

## Routes

| Request | Answer |
| --- | --- |
| `GET`/`HEAD /a/<linkId>`, known and not revoked | `200`, the published bytes as `text/html; charset=utf-8` |
| `GET`/`HEAD /a/<linkId>`, unknown, revoked or malformed | `404 Not found` (one identical answer) |
| `GET`/`HEAD /robots.txt` | `200`, `Disallow: /` |
| `GET`/`HEAD` anything else (including `/_sdk/…` until Task C) | `404 Not found` |
| Any other method | `405 Method not allowed`, `Allow: GET, HEAD` |
| Any error, including a failed RPC | `500 Internal error` |

Holding the link id is the whole authorization.

## Security headers

**Every** response the Worker generates carries the R-0003 §1.5 set: the CSP (`sandbox allow-scripts; default-src 'none'; …`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`, `Cross-Origin-Opener-Policy: same-origin` and the `Permissions-Policy`. No response carries `Access-Control-*` or `Set-Cookie`. Non-200 bodies are fixed text.

Rules for changing this code:

- `withSecurityHeaders` lives in `src/security-headers.ts` and may import only `src/header-constants.ts`, which imports nothing. Both are ASCII with no backslashes or template literals. `scripts/deploy-guard` enforces this.
- It is applied once, around the whole handler including its `catch`, in `src/index.ts`.
- **Headers and link checks are never behind a feature flag** (R-0003 §3.5). This Worker has no flag client.
- **Never set a cookie** on any `workers.dev` or `speck.page` host (R-0003 decision 7), and never inject anything into an artifact.
- **Log nothing taken from a request or an error.** The path holds the capability, and an error may repeat it. See [Logging](#logging). Workers observability is off in `wrangler.jsonc`.
- The header values are written out again, independently, in the tests and in `scripts/smoke`. Change all of them together.

## Logging

Both Workers log only through `logEvent` in `packages/core/src/log.ts`. A line holds nothing but an event (`publish`, `error`), an HTTP status and, for errors, a class naming where it was caught (`view_request`, `view_resolve`, `api_request`). `view_resolve` means the API failed to resolve a link: its `ViewResolver` passes the viewer a fixed error, never the original.

**The control is at run time** (`packages/core/src/log-guard.ts`):

- The guard makes every `console` method inert and keeps the originals private. Its only writer checks each record against the closed sets, so direct, computed or aliased calls, other modules and dependencies are all silently dropped.
- It **must be the first import of each Worker entry**: ES modules evaluate imports depth-first, in source order, before the importing module's body, so everything else loads after `console` is already inert.
- Built-in modules load earlier still, and `node:console` copies the native functions as it loads. Each `wrangler.jsonc` therefore replaces `node:console` and `console` with `@spectral/core/inert-console` through `alias`.
- `scripts/deploy-guard` checks the first import, `main` and the alias. Its refusal of the word `console` (and `\u`/`\x` escapes) elsewhere in sources is only a cheap lint, which can be got round; do not rely on it.

**Not covered:** lines the platform writes itself (uncaught exceptions, and request logs or live tail, which show URLs); code that patches `JSON.stringify` or a prototype's `toJSON`, which `workerd` uses to ship every line; and code that deliberately encodes data in valid records.

The cost: a log line does not say what went wrong. Reproduce locally to find out.

## What an artifact can and cannot do

Blocked (R-0003 §1.5 G1–G3, tested in Chromium): fetch, XHR, WebSocket, EventSource, `sendBeacon`, `<a ping>`, form submission, `window.open`, `target=_blank`, frames, workers, and images, scripts or stylesheets from elsewhere; cookies and `localStorage`; any authenticated request to the API.

**Not** blocked, accepted for increment 1 (decision 7) and pinned by tests so that a change is noticed:

- **N1:** a script can navigate the page, and a meta refresh works, so anything the page holds (including what a guest types) can be sent in a URL.
- **N4:** Chromium does not recognise `webrtc 'block'` (it logs "Unrecognized Content-Security-Policy directive"), so WebRTC reaches STUN/TURN servers.

See R-0003 §1.5 for N2 and N3. The list is not exhaustive.

## Configuration

| Name | Kind | Meaning |
| --- | --- | --- |
| `API` | service binding | `spectral-api`, entrypoint `ViewResolver`. `spectral-api` must be deployed first. |
| `ARTIFACT_ORIGIN` | var | This Worker's public origin, named in the CSP. Configured, never taken from the request. Task D changes it, together with `spectral-api`'s `VIEW_BASE`. |

`preview_urls` is off. There are no D1, R2, KV or secret bindings; a test fails if one is added.

## Local loop

No Cloudflare account, login or token is needed.

```sh
npm ci --ignore-scripts
npm run check
npm test               # both Workers in local workerd over the real service binding
npm run test:browser   # Chromium against both Workers under local dev servers (downloads Chromium once)
```

To try it by hand, run `npm run dev` (API) and `npm run dev:view` (viewer) in two terminals; they find each other. Pass the viewer's local origin to both, for example `npm run dev -- --var VIEW_BASE:http://localhost:8788` and `npm run dev:view -- --port 8788 --var ARTIFACT_ORIGIN:http://localhost:8788`. See [`workers/api`](../api/README.md#local-loop) for the publish key and local tables.

| Tests | What they cover |
| --- | --- |
| `test/view.test.mjs` | headers on every path and failure, routing, bindings, logs, flag-state matrix |
| `test/security-headers.test.mjs` | the header function ignores extra arguments and reads no other global |
| `browser-test/isolation.test.mjs` | the blocked channels (each with a control page that proves the attempt works without the headers), G1, G2, N1, N4 |

## Deploy

By `.github/workflows/deploy.yml` only, after `spectral-api`, in the same step. `scripts/smoke` checks both published links, `HEAD` and an unknown link against the deployed viewer, and `scripts/deploy-rollback` rolls back every Worker that changed. See [`workers/api`](../api/README.md#deploy).
