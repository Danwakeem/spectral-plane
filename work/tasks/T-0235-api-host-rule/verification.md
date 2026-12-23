---
task: T-0235
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: d419d8922b0d969879938ae6f20ed394ef529be8
verdict: pass
---

# T-0235 verification

No blocking findings. Nothing in production and nothing in the Cloudflare account was called.

## 1. It does not break production (read from code)

- `workers/api/wrangler.jsonc`: `APP_ORIGIN` is `https://app.speck.page`, `API_ORIGIN` is `https://spectral-api.spectral-plane.workers.dev`. Both match `infra/MANUAL.md`: the app's Custom Domain and the account's subdomain `spectral-plane`.
- Clients, from `git grep` for both domains: `.mcp.json`, `scripts/agent-publish`, `scripts/agent-artifact`, `.claude/commands/team-resume.md` and `infra/MANUAL.md` use the workers.dev host, or `app.speck.page` for the app and connectors. No third host was found.
- `scripts/smoke` takes the API's address from the deploy's output (`https://spectral-api.<sub>.workers.dev`) and the app's as `https://app.speck.page`. Both pass the rule. If `API_ORIGIN` did not match the real host, smoke would fail and the deploy would roll back.
- What the Worker emits (OAuth issuer and resource, sign-in callbacks, invite links) is built from `APP_ORIGIN`. Page links and the page preview use `VIEW_BASE`, which is the viewer.
- The viewer calls only RPC methods on its `API` binding (`resolvePage`, `resolvePreview`, `resolveImage`, `readState`, `writeState`). `ViewResolver` has no `fetch`, so the rule is not in its way. `scheduled` is not either.
- Browser Run loads `VIEW_BASE/a/<linkId>`, the viewer. The Worker makes no HTTP request to itself. `env.ASSETS.fetch` goes to the assets binding.
- `assets.run_worker_first` is `true`, so static files cannot be served on a foreign host before the rule runs.
- `preview_urls` is `false`, and `deploy.yml` uses no preview URL and no other health check.
- Found nothing real that would answer 404 and that smoke would miss. One change outside smoke: a non-default port on our own names is now refused. No client in the repository uses one.

## 2. The rule holds

- The comparison reads `request.url` only. The call is the first statement in `fetch`. The answer is one fixed `new Response(null, {status: 404})` for every path and method. The tests check no headers, no body and no binding touched.
- I called `isOwnHost` with the production values on 25 addresses.
  - Refused: `evil.workers.dev`, `spectral-api.spectral-plane.workers.dev.example.com`, `spectral-view.spectral-plane.workers.dev`, a version-prefixed workers.dev name, `app.speck.page@evil.example` (the host is `evil.example`), our name in a path, query or fragment, `%2e` before a foreign suffix, a Cyrillic look-alike and its punycode, IPv4 as a number, two IPv6 literals, `app.speck.page:80` over https, two trailing dots, a host that is only a dot.
  - Accepted: only addresses whose parsed host is ours. These include userinfo before our host, percent-encoded or full-width dots, `:443`, one trailing dot, and `http:`.
- Over real HTTP (`npm run dev`, `curl` with a `Host` header): foreign hosts, `speck.page`, `xapp.speck.page`, an IP, a foreign host with `X-Forwarded-Host: app.speck.page`, and foreign hosts asking for `/index.html` and `/_app/index.html` all got `404` with 0 bytes and only `Content-Length: 0`. An empty `Host` got `400` and does not appear in the Worker's request log.
- A trailing-dot host is not a problem. `app.speck.page.` is the same DNS name. It serves the API's paths and not the app's pages, as before.
- `DEV_HOSTS` is not in `wrangler.jsonc`, `deploy.yml` or `infra/`. `deploy-guard` refuses a committed `.dev.vars`.

## 3. Tests

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/work-check lint` | 231 tasks ok |
| `npx vitest run --project workers own-hosts` | 22 passed |
| `npx vitest run --project workers` | 68 files, 1740 passed |
| `npx vitest run --project view` | 16 files, 446 passed |
| `npx vitest run --project smoke` (alone) | 55 passed |
| `npx vitest run --config vitest.browser.config.ts allow access-account-react` | 2 files, 25 passed |

Mutations, each run against `own-hosts` and reverted with `git checkout`:

| Mutation | Failed of 22 |
| --- | --- |
| Rule removed | 20 |
| Suffix match on our hosts | 3 |
| Any `*.workers.dev` accepted | 3 |
| Skipped for `OPTIONS` | 17 |
| Host read from `X-Forwarded-Host` | 2 |
| Host read from `Host` | 2 |
| Port not compared | 2 |
| Trailing dot not stripped | 1 |

No existing assertion was changed (read in the diff).

## 4. Local development

The README is right. With only `DEV_HOSTS=localhost,127.0.0.1` in `workers/api/.dev.vars`, `npm run dev` answered `/healthz` with `200` on both names. Without the file it answered an empty `404`. The file was removed afterwards.

## Blocking findings

None.

## Suggestions

1. `DEV_HOSTS` is split on commas without trimming, so `localhost, 127.0.0.1` (with a space) would silently drop the second name. Trim, or say "no spaces" in the README.
2. `result.md` says a `DEV_HOSTS` added by hand in the dashboard is removed by the next deploy. That is so for a plain variable. A Worker **secret** of that name would survive deploys. Only someone with access to the account can add one.
3. The account's subdomain is now written in one more place. `infra/MANUAL.md`, "Account workers.dev subdomain", could say that changing it means changing `API_ORIGIN` too. That file was out of scope here.

## Not verified

- Production: that Cloudflare puts these exact hosts in `request.url`. The post-deploy smoke checks both.
- The behaviour of a real custom hostname or route that reaches this Worker. None exists yet. D1 should try it once.
- A proxy that someone else runs and that sends requests to our real address is seen as our host. No host rule in the Worker can tell.
- The founder's connector settings outside the repository.
