# spectral-api

The control plane (R-0003 §1). One capability core (`packages/core`) with two adapters, HTTP and MCP. It stores HTML in R2 and metadata in D1. Publishing returns a `viewUrl`, but the viewer that serves it does not exist yet (R-0003 Task B).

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

The `/v1` routes need `Authorization: Bearer <publish key>`. So do the MCP tools; MCP `initialize` and `tools/list` do not. `/healthz` needs no key. Send a descriptive `User-Agent`: Cloudflare's Browser Integrity Check rejects some library defaults with error 1010 before the Worker runs.

| Route | Body | Success |
| --- | --- | --- |
| `GET /healthz` | | `200 {"status":"ok"}` |
| `POST /v1/artifacts` | `{"title","html"}` | `201 {"artifactId","version":1,"viewUrl"}` |
| `GET /v1/artifacts/{artifactId}` | | `200 {"artifactId","title","version","createdAt","createdBy","link":{"createdAt","revokedAt"}}` |
| `POST /mcp` | MCP Streamable HTTP, stateless | tools `publish_artifact`, `get_artifact` |

- `title`: 1 to 200 code points after trimming. `html`: non-empty, at most 1,048,576 UTF-8 bytes, stored unchanged.
- `viewUrl` is returned **once**. Only the link id's SHA-256 is stored, so it cannot be recovered; publish again if it is lost.
- Errors are `{"error":{"code","message"}}`: `invalid_request` 400, `unauthorized` 401, `not_found` 404, `too_large` 413. MCP tools return the same object with `isError: true`.
- Request bodies are capped at 6 MiB + 64 KiB (the largest valid `html`, fully JSON-escaped, plus room). A body padded beyond that is `too_large` even if its fields are valid.
- No response carries `Access-Control-*` or `Set-Cookie`.

## Configuration

| Name | Kind | Meaning |
| --- | --- | --- |
| `PUBLISH_KEY_HASHES` | Worker secret | JSON object of key label to lowercase SHA-256 hex of the key, e.g. `{"agent:claude":"…","e2e":"…"}`. The label is recorded as `createdBy`. Missing or malformed means nobody can publish. Hash a key with `printf %s "$KEY" \| shasum -a 256`. Use long random keys. |
| `VIEW_BASE` | var, optional | Artifact origin. Unset, `spectral-api.<sub>.workers.dev` becomes `spectral-view.<sub>.workers.dev`. |

A daily cron deletes artifacts created by the `e2e` label (smoke test data) once they are 24 hours old.

## Deploy

Only `.github/workflows/deploy.yml` deploys, on every push to `main`: freshness check, checks, record version, migrate, deploy, `scripts/smoke`, and `scripts/deploy-rollback` on failure. `scripts/deploy-guard` fixes the shape of that workflow, checks every Wrangler config (any `wrangler.json`/`jsonc`/`toml`, and any file selected with `--config`/`-c`), holds the security-header module (`withSecurityHeaders`, which must be `workers/view/src/security-headers.ts`) to an import allowlist, caps every deploy step, refuses deploy scripts in `package.json`, `build`/`routes` in wrangler configs, committed `.env`/`.dev.vars` files and resource names without the `spectral-` prefix. Wrangler configs must be plain JSON so the guard can read them.

Every step has a time limit, and the guard keeps room for rollback inside the job limit. `rollback` does **not** run if someone cancels the run, the whole job times out or the runner is lost. After any of these, once `deploy_start` has run, the founder checks the deployed version in the Cloudflare dashboard (Worker `spectral-api`, Deployments) and rolls back by hand to the version the `record` step printed, or lands a revert PR.

Migrations must be backward-compatible (expand, then contract in a later deploy): a rollback restores Worker code and config, not D1.

The workflow needs the GitHub environment `production` (branch rule exactly `main`, no reviewers) with the secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY`, and the real `database_id` in `wrangler.jsonc`.
