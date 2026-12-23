---
task: T-0236
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: c1862581f3c9c723b741687b02bbe23f995d3bd1
verdict: pass
---

# T-0236 verification

No blocking findings. Nothing in production and nothing in the Cloudflare account was called. Probes and mutations ran in copies under `/tmp/spectral-plane/T-0236-review/`, so the branch was never edited.

## A. speck.page is unchanged

- **Before and after, compared.** I ran main 5b23794 and this branch with the same rows and the same 1672 requests, each answer compared by status, headers and body.
  - Hosts: `https://speck.page`, with a trailing dot, over http, and the viewer's workers.dev stand-in.
  - Pages: a person's, a house page, a space's, a suspended owner's, a suspended space creator's, restricted, taken down, pinned, view only, one with preview tags.
  - Paths: page, preview picture, picture, state GET and POST (good, stale, unknown key, junk, too large), `/`, robots, favicons, SDK files, unknown paths; several methods.
  - Result: the same. I left out three values the local server makes: `date`, `connection` (it varies between runs on unread bodies) and the SDK files' `etag` and cache status. The SDK bytes match and `workers/view/assets` is not in the diff. Guest-write times were blanked.
- **The SQL.** `servable` holds the same three conditions as the text it replaces in `readLinked`, `readLinkedPage` and `readLinkedScreenshot`. Archiving and take-down both work by revoking the link. The state reads, the guest write and `readImage` keep their own conditions and only gain `onSiteSql`, which is true when no owner is given.
- **Changed assertions.** All honest.
  - The two `Host: evil.example` headers had to go: that host is now a 404 by contract. `X-Forwarded-Host` and `Origin` stay, and `sites.test.mjs` covers foreign hosts on every path.
  - The take-down test still asserts the same on both hosts. The config and migration lists gain the new entries only.
- **`deploy-guard`.** `header-constants.ts` and its pins are untouched. The expansions are pinned as exact lines, with the `sources` line pinned and allowed once. The host rule, the domain's origin and both header choices are pinned too. Not looser.

## B. Production hosts

- `ARTIFACT_ORIGIN` is `https://speck.page`, the only Custom Domain on `spectral-view` in `infra/MANUAL.md`. `VIEW_ORIGIN` is `https://spectral-view.spectral-plane.workers.dev`: the Worker's name and the account subdomain recorded there.
- Smoke reaches the viewer only at `https://speck.page`. Browser Run, the app and the chat preview use `VIEW_BASE`, the same origin. Link bots fetch the shared link, also there. I found nothing real that would answer 404.
- `DEV_HOSTS` is set only by the test harnesses. No config or workflow sets it, there is no `keep_vars`, and `origin.test.mjs` fails if the viewer's config has it.

## C. Inert

- `git grep` finds no `INSERT` or `UPDATE` of `domains` or `page_names` outside tests. The new RPC methods only read those tables. No HTTP route, MCP tool or cron names them.
- The migration creates two new tables and their indexes, and touches no existing table.

## D. The day a domain is live

A probe (289 checks) against both real Workers, with live domains for two spaces.
- **Refused, with the same status, headers and bytes as an unknown page:** another space's page, a person's page, the space creator's own personal page, a house page, a page moved away with a stale name, a restricted page, an unknown visibility value, a taken-down page, and pages of a suspended owner or space creator. Each was tried by `/a/` (GET and HEAD), `preview.jpg`, `/s/` by link and name (GET, a good POST, a junk POST), `/i/`, `/<name>` and `/a/<name>`. Nothing was written to them.
- **Names:** reserved names, a link-id shape, upper case, a dot, percent-encoding, trailing and double slashes, 64 and 8000 characters all answer 404, even with a `page_names` row for the reserved and malformed ones. One probe line expected `/s/roadmap/` to match the `/s/` 404; it gets the plain 404 because it is not a state path. That was my expectation, not a fault.
- **Hosts:** the four non-live states, a suspended owner, a suspended space creator (`/` and SDK files too), port 8443 and look-alikes answer 404 naming only speck.page. Case, a trailing dot and `:443` reach the domain, and the policy names the stored host. `X-Forwarded-Host` changes nothing. A live row for `speck.page` itself does not take over speck.page.
- **Home list:** a title of markup came out as text, no script, only named public pages of the owner. A pinned link shows the pinned version and title. A revoked page left the list at once.
- No preview tags. No cookie set; neither the cookie nor the path was logged.

## E. Tests

Mutations, each run against `workers/api/test/sites.test.ts` and `workers/view/test/sites.test.mjs`:

| Mutation | Caught |
| --- | --- |
| Owner dropped from: page read, screenshot, picture, state read, guest insert, list | yes, each |
| Owner dropped from `isLinkLive` | **no**, see suggestion 1 |
| Owner dropped from the name lookup only | no, and safe: see below |
| Non-live row allowed; list without `servable`; list limit raised | yes |
| Host rule skipped; SDK files first; policy origin from the request; sandbox dropped on the list; title not escaped | yes |
| `servable` without visibility, or without the revoked check | yes |
| `servable` without suspension | yes, by `limits.test.ts` and `space-roles.test.ts` (6 fail in the full project) |

The worker's claim about the moved-page check is true. The name lookup returns only a link hash, and every read after it is given the domain's owner, so a moved page still answers 404.

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | pass |
| `bash scripts/deploy-guard.test.sh` | 590 passed |
| `npx vitest run --project workers` | 69 files, 1783 passed |
| `npx vitest run --project view` | 17 files, 471 passed |
| `npx vitest run --project smoke` | 55 passed |
| `npx vitest run --config vitest.browser.config.ts sites state.test isolation images restricted` | 5 files, 56 passed |
| `scripts/work-check lint` | 233 tasks ok |

## Suggestions (none blocks)

1. **D2 or D3 should add one test line.** Nothing fails if `isLinkLive` loses its owner. A junk `POST /s/<another owner's link>` would then answer 400, not 404, which tells a stranger the page exists. The code is right today; my probe catches the mutation. Post junk in the "byte for byte" test.
2. **D3 must take: refuse our own names.** A live row for `x.speck.page` is served if a request reaches the viewer. Connecting must refuse `speck.page`, `workers.dev` and anything under them.
3. **D2 must take: delete the name when a page moves or is deleted.** A stale name is dead while the page is away, but it works again if the page moves back, and it holds the name in the old space.
4. **D3 must take: remove the domain when its space is deleted.** The read does not check that the owner still exists, so the domain would show "No pages yet."
5. **D3/D4 must take: redirect `http://` to HTTPS.** The policy names only `https://`, so styles, pictures and state would be blocked over http (the worker notes this too).
6. `deploy-guard` could pin `VIEW_ORIGIN` and refuse `DEV_HOSTS`, as it pins the other origins. Today a test holds both.

## Not verified

- That Cloudflare gives the Worker a custom hostname in `request.url`, and the real account's current workers.dev subdomain (read from `infra/MANUAL.md` only). Smoke does not check the viewer's workers.dev host, so a mistake there would only show on old links.
- The other browser test files; CI runs them.

## Re-check after the CI timeout fix

**What changed.** The review above was of a6d2f7a. After it, CI failed twice on one smoke test, "waits out two answers from the previous API and viewer", at its 30 s limit. Commit c186258 gives that one test 90 s and a comment. From a6d2f7a to c186258 the only other differences are this file and the contract's `status:` line. No product code and no line of `scripts/smoke` changed.

**Is the test weaker?** No.
- It still puts in two stale answers, runs the whole script, and asserts `smoke: PASS` and exit code 0.
- It checks no speed, so the limit only catches a hang. It is a whole passing run, and the other passing runs already have the smoke project's 90 s. `scripts/smoke` still ends each request at 20 s and each wait for a version at its own budget (30 s in this test).
- The two failing-gate tests beside it keep 30 s.

**Does it hide a slowdown from this task?** I found no sign of one. The smoke tests run the real Workers, so the new viewer code is in them. I ran three passing-run tests on main 5b23794 and on c186258, taking turns on one machine (4 cores), three times each:

| Test | main | c186258 |
| --- | --- | --- |
| waits out two answers | 8.2, 7.4, 7.3 s | 6.8, 7.4, 7.5 s |
| passes against both Workers | 8.1, 6.7, 6.5 s | 7.0, 6.6, 7.1 s |
| passes, says nothing of the mode | 7.0, 6.9, 6.4 s | 6.3, 6.7, 6.4 s |

The full smoke project also passed once on c186258: 55 tests, 131 s.

**Not explained.** Why CI took 26 to 32 s on this branch, against 10 to 15 s on the pull request before; those CI times were given to me, I did not read the logs. A slower runner fits, but is not proven. Running main's smoke job again on CI now, beside this branch's, would settle it.

**Verdict: pass.**
