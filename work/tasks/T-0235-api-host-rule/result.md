# T-0235 result

## The rule
`isOwnHost` in `workers/api/src/host.ts`, called as the first statement of `fetch` in `workers/api/src/index.ts`. A request on any other host gets `new Response(null, {status: 404})`: empty body, no headers of ours, before routing, storage or authentication.

- Read from `request.url` only. The URL parser lower-cases the host; one trailing dot is stripped; the port must equal the configured origin's (none, in production), so `app.speck.page:8443` is refused.
- With nothing configured, nothing is answered.
- `app.speck.page.` (trailing dot) passes and is served as before: the API's paths, not the app's pages (`isAppHost` is unchanged).

## How the workers.dev host is known
It was not in the Worker's configuration. It is written in `infra/MANUAL.md` ("Account workers.dev subdomain": `spectral-plane`), and `scripts/smoke` reads it from the deploy's output. New non-secret var `API_ORIGIN = https://spectral-api.spectral-plane.workers.dev` in `workers/api/wrangler.jsonc` (no route, binding or resource; `scripts/deploy-guard` passes). A view-project test holds the value. If the account's subdomain ever changes, this var has to change with it.

## Local and test hosts
`DEV_HOSTS`: comma-separated host names, any port. It is not in `wrangler.jsonc` (a view-project test checks that) and `deploy.yml`, whose shape `deploy-guard` fixes, passes no `--var`, so a deploy never sets it; a value added by hand in the dashboard is removed by the next `wrangler deploy` (no `keep_vars`). Without it, `localhost` and `127.0.0.1` get the 404.

- `workers/view/test/workers.mjs` (view tests and smoke) and `workers/view/browser-test/stack.mjs` set `DEV_HOSTS` to `127.0.0.1,localhost`.
- `vitest.config.ts` sets `API_ORIGIN` to the workers tests' own `https://spectral-api.example.workers.dev`.
- `npm run dev`: add `DEV_HOSTS=localhost,127.0.0.1` to `workers/api/.dev.vars` (README, "Local loop"). Not put in the `package.json` script, whose arguments `deploy-guard` restricts.

## Not HTTP
The rule is only in `fetch`. `ViewResolver` (`view.ts`, the viewer's RPC) and `scheduled` are unaffected; a test calls both with no host configured. `spectral-api` has no other service binding or entrypoint.

## Hosts our real clients use
- `spectral-api.spectral-plane.workers.dev`: `.mcp.json`, `scripts/agent-publish`, `scripts/agent-artifact`, `scripts/smoke` (from the deploy output), `.claude/commands/team-resume.md`, `infra/MANUAL.md` (curl and `claude mcp add`).
- `app.speck.page`: the app, sign-in, connectors (`/mcp`), `scripts/smoke`.
- The viewer uses the service binding, not HTTP.

No third host was found in the repository. The founder's connector settings outside the repository were not read.

## Tests and changed assertions
- New: `workers/api/test/own-hosts.test.ts` (22), and one test in `workers/view/test/origin.test.mjs`.
- No existing assertion was changed. Only test configuration changed (above).
- Without the rule's line in `index.ts`: 20 of the 22 fail. The two that pass are the unchanged-behaviour test on our own hosts and the RPC and scheduled test, which guard against breaking them. Without `API_ORIGIN` in `wrangler.jsonc`: the `origin.test.mjs` test fails.
- `scripts/smoke`: no new step. Production cannot show a foreign host reaching the Worker without a route on a new host.

## Commands
- `npm run check`: passes.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `npx vitest run --project workers`: 68 files, 1740 passed.
- `npx vitest run --project view`: 16 files, 446 passed. The first run failed one `sdk.test.mjs` test because the worktree had no `node_modules` of its own; passed after `npm ci --ignore-scripts`.
- `npx vitest run --project smoke` (alone): 55 passed.
- `npx vitest run --config vitest.browser.config.ts allow access-account-react`: 25 passed.
- `npx vitest run --config vitest.browser.config.ts` (all, extra): 38 files, 363 passed, 3 skipped.

## Not verified
- Production: nothing was called or deployed. That Cloudflare gives the Worker these exact hosts in `request.url` is first checked by the post-deploy smoke (both hosts).
- `npm run dev` with `.dev.vars` was not run by hand; the browser stack runs `wrangler dev` with the same var passed as `--var`.
