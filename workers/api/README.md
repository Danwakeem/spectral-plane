# spectral-api

The control plane (R-0003 §1). One capability core (`packages/core`) with two adapters, HTTP and MCP. It stores HTML in R2 and metadata in D1. Publishing returns a `viewUrl`, which [`spectral-view`](../view/README.md) serves. The viewer resolves links through the `ViewResolver` RPC entrypoint (`src/view.ts`), reachable only through a service binding and never over HTTP. Log lines hold fixed values only ([Logging](../view/README.md#logging)): a publish is `{"event":"publish","status":…}`; who published what is in D1.

## Local loop

Needs the Node version in `.nvmrc`. No Cloudflare account, login or token is needed.

```sh
npm ci --ignore-scripts
npm run check   # type check
npm test        # Worker tests in local workerd, and scripts/smoke against the Worker
```

`npm run dev` serves the Worker locally. For it to accept a key and have tables:

- put `PUBLISH_KEY_HASHES={"agent:me":"<sha256 hex>"}` in `workers/api/.dev.vars` (ignored by git);
- apply `migrations/` to the local database with Wrangler's `d1 migrations apply spectral-prod --local` (agents' harness denies direct Wrangler commands; the tests don't need this).

## Publish API

The `/v1` routes need `Authorization: Bearer <publish key>`. So do the MCP tools; MCP `initialize` and `tools/list` do not. `/healthz` needs no key (but see [Feature flags](#feature-flags)). Send a descriptive `User-Agent`: Cloudflare's Browser Integrity Check rejects some library defaults with error 1010 before the Worker runs.

| Route | Body | Success |
| --- | --- | --- |
| `GET /healthz` | | `200 {"status":"ok"}`, plus `"example":true` while `spectral-example` is on for the caller |
| `POST /v1/artifacts` | `{"title","html"}` | `201 {"artifactId","version":1,"viewUrl"}` |
| `GET /v1/artifacts/{artifactId}` | | `200 {"artifactId","title","version","createdAt","createdBy","link":{"createdAt","revokedAt"}}` |
| `POST /mcp` | MCP Streamable HTTP, stateless | tools `publish_artifact`, `get_artifact` |

- `title`: 1 to 200 code points after trimming. `html`: non-empty, at most 1,048,576 UTF-8 bytes, stored unchanged. Any mention of `@ui-sdk/web` or `/_sdk/` that does not name the served version followed by a slash is refused (`invalid_request`), over HTTP and MCP, after decoding; An SDK URL naming the viewer's old host, `spectral-view.spectral-plane.workers.dev`, is refused too, because the CSP would block it. URLs built by script are not checked (the viewer's CSP is the control); see [the viewer](../view/README.md#the-ui-sdk-_sdk).
- `html` must have **share metadata** (below), over HTTP and MCP.
- `viewUrl` is returned **once**. Only the link id's SHA-256 is stored, so it cannot be recovered; publish again if it is lost.
- Errors are `{"error":{"code","message"}}`: `invalid_request` 400, `unauthorized` 401, `not_found` 404, `too_large` 413. MCP tools return the same object with `isError: true`.
- Request bodies are capped at 6 MiB + 64 KiB (the largest valid `html`, fully JSON-escaped, plus room). A body padded beyond that is `too_large` even if its fields are valid.
- No response carries `Access-Control-*` or `Set-Cookie`.

**Share metadata.** A page needs these four, each non-blank, so that a shared link previews with a title and description. The platform injects nothing into artifacts, so write them yourself. They belong in `<head>`, early in the document (WhatsApp [reads only the first 300 KB](https://developers.facebook.com/docs/whatsapp/link-previews)):

```html
<title>Q3 launch plan</title>
<meta name="description" content="Dates, owners and open risks for the Q3 launch.">
<meta property="og:title" content="Q3 launch plan">
<meta property="og:description" content="Dates, owners and open risks for the Q3 launch.">
```

- The refusal (`invalid_request`) lists every missing one and the tags to add.
- Publishing checks that each tag is there, not where: one non-blank copy anywhere counts. Tags in comments, and in the text of scripts, styles, `<noscript>`, `<textarea>` and the like, don't count, nor does the `<title>` of an SVG. Blank means only whitespace, including numeric references and `&nbsp;`.
- `og:title` and `og:description` need `property=`; `description` needs `name=`. No maximum length: apps cut long text to fit.
- **A page the parser can't finish reading is accepted.** The runtime's `HTMLRewriter` gives up on some markup, including a few valid things inside `<select>`; a page is refused only when all of it was read and a tag is missing or blank. Reading stops once all four are found.
- This helps publishers; it is not a security control. A tag outside `<head>` publishes, but a preview app may not read it.
- No `og:image` yet: the platform cannot host one for an artifact.

**Publishing as an agent.** Agents publish with `scripts/agent-publish`, so the key never enters their context:

```sh
scripts/agent-publish --title "A title" page.html
# artifact: <artifactId>
# link: https://speck.page/a/<linkId>
```

- It reads the key from `~/.config/spectral-plane/publish-key`: exactly 64 lowercase hex characters, optionally one newline, and not group- or world-readable ([setup](../../infra/MANUAL.md#publish-keys-publish_key_hashes-and-e2e_publish_key)). The key goes to `curl` on stdin, only to this API.
- It follows no redirect, ignores `.curlrc` and proxy variables, and **never retries**.
- **No response body is printed.** The only response text shown is an artifact ID and a `https://speck.page/a/` link in their exact formats, and the API's error code and message. The message is withheld if it holds the key (in any letter case), 16 characters of it in a row, or its base64 form; the code is shown only if it is lowercase letters and `_`. Other encodings of the key are not detected.
- Exit `0` published; `1` nothing was published (a refusal by the script, or a `4xx`); `2` usage; `3` an artifact exists or may exist (timeout, `5xx`, redirect, unreadable answer, or an unusable link). After `3`, don't simply run it again: that may publish a duplicate. An **interrupted** run (a signal, or a caller's timeout) also has an unknown outcome, although it prints no message and may not exit `3`.
- `FILE` must be a regular file (not under `/dev` or `/proc`) holding UTF-8, and is read once. It is refused if its bytes equal those of a file **directly in** the credential folder (subfolders are not checked), or if it or the title contains the key. This stops mistakes; it is not a sandbox. The title and HTML are otherwise judged by the API.

Its tests (`scripts/agent-publish.test.sh`) stub `curl`.

## Configuration

| Name | Kind | Meaning |
| --- | --- | --- |
| `PUBLISH_KEY_HASHES` | Worker secret | JSON object of key label to lowercase SHA-256 hex of the key, e.g. `{"agent:claude":"…","e2e":"…"}`. The label is recorded as `createdBy`. Missing or malformed means nobody can publish. Hash a key with `printf %s "$KEY" \| shasum -a 256`. Use long random keys. |
| `POSTHOG_PROJECT_TOKEN` | var | PostHog's **public** project token, committed in `wrangler.jsonc`. Unset or empty: every flag is off. |
| `VIEW_BASE` | var, required | Artifact origin, `https://speck.page` in `wrangler.jsonc`. Every `viewUrl` is built on it, never on the request's host. It must equal the viewer's `ARTIFACT_ORIGIN`: `scripts/deploy-guard` fails if the two differ. Unset, requests that build a context fail. |

A daily cron deletes artifacts created by the `e2e` label (smoke test data) once they are 24 hours old.

## Feature flags

New behaviour ships off and is turned on with a PostHog flag, read through OpenFeature (R-0003 §3.5; `src/flags.ts`). Call `isFlagEnabled(env, "spectral-…", principal)` in an adapter. `packages/core` and the security-header module never read flags: authorization, validation and headers are never behind one.

- **Fails closed.** Off on a timeout (300 ms), network error, non-2xx, malformed body, unknown flag, `quotaLimited`, or `errorsWhileComputingFlags` (which distrusts the whole response). It never throws.
- **A valid mistaken toggle is not caught**: PostHog saying `true` turns the feature on.
- **Cache:** only successful, complete answers, per isolate, per flag and distinct id, for 30 seconds. After turning a flag off, `true` may be served for that long plus PostHog's own propagation time. Failures are not cached, so each flagged request retries.
- **What PostHog receives:** the public token, the flag key and a distinct id: the publish-key label (`agent:<name>` or `e2e`), or `guest` for no key, a wrong key or any other label. The id is also sent as the `distinct_id` person property, so targeting matches without any event. GeoIP is disabled and no events are sent.
- **Provider:** a thin one over `/flags`. The official `@posthog/openfeature-node-provider` loads in `workerd` but returns `true` from a response marked `errorsWhileComputingFlags: true`.
- `npm run dev` evaluates against the real project. Set `POSTHOG_PROJECT_TOKEN=` in `.dev.vars` to keep every flag off locally.

**Example flag.** `spectral-example` adds `"example": true` to `/healthz`. `/healthz` is unauthenticated, so the distinct id is the label of a valid publish key when one is sent (the smoke test sends the `e2e` key) and `guest` otherwise. `scripts/smoke` prints `smoke: flag spectral-example for guest: on|off` and `… for e2e: on|off`, and passes either way. Task T-0016 removes it.

**Managing flags.** Agents use only `scripts/agent-flags` (`--help`): `list`, `create` (always off), `target` (`e2e`, `agent:NAME`), `rollout 100|0` and `delete`, for `spectral-` keys in PostHog project 27169. It refuses a key file that is group- or world-readable or names another project or host. Its tests (`scripts/agent-flags.test.sh`) stub `curl`. If executing it directly fails with "No such file or directory" although the file exists, run `bash scripts/agent-flags …`.

## Deploy

Only `.github/workflows/deploy.yml` deploys, on every push to `main`: freshness check, checks, record both Workers' versions, migrate, deploy `spectral-api` then `spectral-view`, `scripts/smoke`, and `scripts/deploy-rollback` on failure (every Worker that changed, viewer first). `scripts/deploy-guard` fixes the shape of that workflow, checks every Wrangler config (any `wrangler.json`/`jsonc`/`toml`, and any file selected with `--config`/`-c`), holds the security-header module (`withSecurityHeaders`, which must be `workers/view/src/security-headers.ts`) to an import allowlist, caps every deploy step, refuses deploy scripts in `package.json`, `build`/`routes` in wrangler configs, committed `.env`/`.dev.vars` files and resource names without the `spectral-` prefix. Wrangler configs must be plain JSON so the guard can read them.

Every step has a time limit, and the guard keeps room for rollback inside the job limit. `rollback` does **not** run if someone cancels the run, the whole job times out or the runner is lost. After any of these, once `deploy_start` has run, the founder checks the deployed versions in the Cloudflare dashboard (Workers `spectral-api` and `spectral-view`, Deployments) and rolls back by hand to the versions the `record` step printed (viewer first), or lands a revert PR.

Migrations must be backward-compatible (expand, then contract in a later deploy): a rollback restores Worker code and config, not D1.

The workflow needs the GitHub environment `production` (branch rule exactly `main`, no reviewers) with the secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY`, and the real `database_id` in `wrangler.jsonc`. That environment and every other hand-made resource are listed in [`infra/MANUAL.md`](../../infra/MANUAL.md); `scripts/infra-drift-github` checks the environment.
