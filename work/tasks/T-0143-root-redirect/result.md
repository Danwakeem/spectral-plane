# T-0143 result

## What changed
- `workers/view/src/index.ts`: `GET`/`HEAD` of exactly `/` answers `302` with `Location: <APP_ORIGIN>/`, no body, no cookie. It goes through the viewer's usual header set (so `Cache-Control: no-store, no-transform`). The query string is not carried; the target is never built from the request. Every other path and method is unchanged (`POST /` is still 405, `//evil.example`, `/a`, `/index.html` are still 404).
- `workers/view/wrangler.jsonc`: new plain var `APP_ORIGIN = "https://app.speck.page"`.
- `scripts/deploy-guard`: `check_origin` takes an optional wanted value; `check_artifact_origin` now also requires `vars.APP_ORIGIN` to be exactly `https://app.speck.page` in both the viewer's config and the API's config. So the viewer's value cannot drift from the API's own app origin. `scripts/deploy-guard.test.sh`: 8 cases (4 bad values on each Worker), `EXPECTED_CHECKS` 575 to 583.
- `scripts/smoke`: new step "viewer root" after the robots.txt gate. It waits (stale budget) while the previous viewer still answers 404, then requires 302, the full security header set, and `location: https://app.speck.page/` (written out in the script) for `/`, `/?x=1` and HEAD `/`. `workers/api/smoke-test/smoke.test.mjs`: the passing run lists the new line; three failing cases (redirect elsewhere, query carried, no redirect). The test proxy now fetches with `redirect: "manual"`, because it would otherwise follow the new 302 itself.
- `workers/view/test/workers.mjs`: the test viewer gets `APP_ORIGIN` from the real config. `workers/view/test/view.test.mjs`: `/` removed from the 404 list; added `/index.html` and `//evil.example` to it; new tests for GET/HEAD `/`, `/?x=1`, `/?next=https://evil.example` with hostile Host headers (302, exact header set, `location`, empty body) and POST `/` (405, no `location`); config allowlist updated. `workers/view/test/sdk-only.test.mjs`: `GET /` expects 302, plus `/index.html` 404.
- `workers/view/README.md`: route table row and configuration row.

## Where the app address comes from
`APP_ORIGIN` in `workers/view/wrangler.jsonc` (a plain var, not a secret), the same name and value as `spectral-api`'s `APP_ORIGIN`. `scripts/deploy-guard` holds both to the literal `https://app.speck.page`.

## Tests (run in this worktree)
- `npm run check`: passes (no tsc output).
- `npx vitest run --project view`: 15 files, 440 tests passed.
- `npx vitest run --project smoke`: 1 file, 205 tests passed.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`; `bash scripts/deploy-guard.test.sh`: 583 passed, 0 failed.
- `shellcheck scripts/*`: no findings.
- `scripts/work-check lint`: `work-check: 135 task(s) ok`.

## Not covered
- Production (`https://speck.page/`) was not called; the post-deploy smoke checks it.
- No browser test: a redirect has no page to render.
