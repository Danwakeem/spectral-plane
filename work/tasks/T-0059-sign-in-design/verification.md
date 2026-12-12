---
task: T-0059
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 4dab719352b08e48563ceea58cd20a7ea289b4de
verdict: pass-with-notes
---

## Criteria

1. **Walk-through from arriving to the page in "my pages", nothing per person (or exactly what)** → holds. R-0010 §3 (lines 166-183) has eight numbered steps for the recommended design, from `speck.page` to a taken-down page, and says exactly what the founder does per person (send an invitation link) and how links are made. Step 7's **Open** depends on S9: A, which is the recommendation, so it is consistent.
2. **Decisions with options, recommendation, reply; nothing decided; every charge or resource named** → holds. §1 S1-S12 each has options, a marked recommendation and a reply line. The report says "Nothing here is decided" (line 38) and its status line says the same. Each charge or resource is named as the founder's: the Custom Domain and DNS record, the GitHub OAuth App, two Worker secrets (§0 line 34, S12, §8), $5 a month for email on Workers Free (S3, §10), a KV namespace for OAuth (§4.3 line 216), and a Google Cloud project as an account with a second provider (S3, §5). The framework is left to the founder, with FDN-027 noted (S11).
3. **Today's code cited to file:line; outside claims marked read or inferred** → holds. I checked the citations the design depends on most, at `4dab719` (code under `packages/`, `workers/` and `scripts/` is the same as at `beb3353`):
   - `packages/core/src/capabilities.ts:137`: `mayActOn` is `(principal.label === "e2e") === (createdBy === "e2e")`. Any non-`e2e` key acts on any non-`e2e` page, as the report says. It is used at `:249, :286, :324, :378, :505`.
   - `capabilities.ts:50-51`: `viewUrl` is "Returned here and nowhere else; only its link hash is stored". `:215` stores `createdBy: ctx.principal.label`. `:7` and `:10` hold the 1 MiB and 500 kB limits.
   - `packages/core/src/auth.ts:57-79`: `authenticate` checks `KEY_…` secrets, then `PUBLISH_KEY_HASHES`. `:6-11`: the result is only a label (plus `via`).
   - `workers/api/src/context.ts:16`: a request with `Origin` or `Sec-Fetch-Site` gets no principal.
   - `workers/api/src/http.ts:35`: the `WWW-Authenticate` header is `Bearer` alone.
   - `workers/api/src/store.ts:38`: `links` stores `link_hash` only. `:200`: take-down revokes all of the page's links.
   - `packages/core/src/store.ts:156-206`: the store interface has no list method.
   - `workers/api/src/flags.ts:126`: anything other than `e2e` or `agent:…` becomes `guest`, so `founder` and a future `user:…` would too. The report's warning in §6.1 is correct.
   - `workers/view/src/header-constants.ts:10,17,18`: `sandbox allow-scripts`, `connect-src {state}`, `form-action 'none'`. `workers/view/src/index.ts:3-4, 132-151, 166` match.
   - `scripts/smoke:118-119,149-150`: a `Set-Cookie` anywhere fails the smoke. `scripts/deploy-guard:305`: `routes` and `custom_domain` are forbidden. `scripts/infra-gate:343-345,475-479` match.
   - Docs: `R-0001:20,47`, `R-0003:175-183`, `R-0009:222,236,287`, `infra/MANUAL.md:38,81-85,451-462`. Migrations end at `0005`, so `0006_accounts.sql` is the right next number.

   Outside claims are marked `[read]`, `[inferred]` or "search summary", with sources in §11 and gaps in §12. I re-read https://claude.com/docs/connectors/building/authentication.md myself. It confirms §4.2 and §4.3 as written:
   - `static_headers` on Free, Pro, Max, Ultra, Team and Enterprise;
   - `authorization` among the allowed header names;
   - on Team and Enterprise an Owner enters one credential for the whole organisation;
   - `401` with `resource_metadata`, `resource` equal to the MCP URL, DCR or CIMD with `none`, PKCE S256, the redirects `claude.ai/api/mcp/auth_callback` and port-agnostic `localhost`/`127.0.0.1`, form-encoded token requests, 10 s endpoint limits, refresh-token rotation.

   Small gap: a few sentences about today's code carry no line, for example "The viewer sets no cookie and has no code to read one" (R-0010:310). They are true (`workers/view/src/index.ts:3-4`; smoke `:119`), so this is a suggestion.
4. **Build tasks ordered; first ready for a contract** → holds. §9 orders seven tasks and says which need founder set-up (4 onward) and which are `risk: boundary`. Task 1 names:
   - the files, input, answer shape and sort order;
   - the visibility rule, which is `:137` applied to a list;
   - five acceptance criteria a person or agent can check end to end, including the post-deploy smoke;
   - its threat-model note.

   I confirmed `GET /v1/artifacts` does not collide with an existing route: `http.ts:143` needs a path segment after `/v1/artifacts/`, and `:67` is POST only.
5. **`scripts/work-check lint` passes** → holds: `work-check: 56 task(s) ok` (run in the worktree before and after writing this file).

## Adversarial checks

Not applicable (`risk: standard`). I still read the threat model (§7) against the three boundaries, as asked.
- **Publish keys:** after task 2 a house key acts on fewer pages than today (only ownerless or house-owned pages), and a person's key acts on fewer still. Nothing widens what a key can do, except that `list_artifacts` lets a leaked house key list page ids. The report names this (§7 line 322, task 1 threat model). Because `readArtifact` already works with an id, a listing turns a leaked key into "read every page" instead of "read pages whose id you know". That widening is stated and accepted, not hidden.
- **Take-down:** it still hides a page from everyone. The new powers are the `founder` key taking down any page and suspension. They sit with a key that can already take down any non-`e2e` page today.
- **What the viewer serves:** unchanged except a constant redirect at `/` (task 7, marked boundary). Sign-in is kept off `speck.page`, and the session cookie is `__Host-` on another host. This is the right call given that `speck.page` serves untrusted HTML.

None of these opens a boundary.

## Alignment

- The report fits the contract's objective and scope, and changes only `docs/research/R-0010…`, `result.md` and the contract's status line (`git diff origin/main HEAD --stat`).
- It respects AP-009: all rules go in `capabilities.ts`, and a new adapter only parses and renders. It respects AP-025: every resource is the founder's, and no cloud resource was read or created.
- It keeps the open framework decision open (S11). Proposing to add a fourth boundary to `AGENTS.md` is correctly left as a proposal in `result.md`.

## Blocking issues

None.

## Suggestions

1. **Same-site cookies (threat model, §6.2 and §7 line 319).** `app.speck.page` and `speck.page` are the *same site*, so `SameSite=Lax` gives no protection against a request started from a stranger's page on `speck.page`. Only the exact-`Origin` check and the form token do. The design has both, but §7 lists `SameSite` as if it were a defence against that host.
   - Consider `SameSite=Strict` for the session cookie, and keep `Lax` only on the short-lived OAuth `state` cookie, which must survive the redirect back from GitHub.
   - Name that cookie with the `__Host-` prefix too, so that a page on the parent domain cannot plant a `state` or invitation value (cookie tossing, which leads to login CSRF), if the viewer's header set is ever lost.
2. **Secrets in URLs and logs.** The invitation code (`/join/<code>`), GitHub's `code` and `state`, and a key shown once all pass through the new adapter. Task 4's contract should say that none of them is logged or sent to PostHog, in the same way as links (`packages/core/src/log-guard.ts`). It should also say that the invitation code is dropped from the address after it is read, for example by moving it into the cookie and redirecting to `/`.
3. **Suspension (S2, task 3)** says "its pages go down". The report doesn't say whether that means take-down rows (which put-back can undo) or a check at view time inside `resolve` (`workers/api/src/view.ts:15`). The second changes what the viewer serves. Task 3's contract should choose one and quote the boundary.

Smaller points:
- For task 1's contract, write down the cursor's form (opaque, encoding `createdAt` and `artifactId`) and how `live` is computed (latest take-down against put-back).
- Recommend two-factor sign-in on the founder's GitHub account, since it becomes the key to the house account (`HOUSE_GITHUB_ID`).
- Add line references for the few uncited code statements noted under criterion 3.

## What I could not check

- `docs.github.com` was unreachable from this session too (`getaddrinfo ENOTFOUND`). GitHub PKCE support, the number of callbacks an OAuth App has and the fact that it is free remain unverified, as the report says.
- I did not try `modelcontextprotocol.io`, `developers.openai.com` or `support.google.com`, after the session told me to stop once one host failed. The ChatGPT claim (search summary only) and Google's rules remain unverified.
- The Cloudflare claims (Email Service pricing, Custom Domain behaviour) were not re-read.
- Whether `scripts/infra-gate` accepts an extra `AAAA` record for `app.speck.page` is not traced (the report flags this for task 4).
- Cookie and sandbox behaviour is from the standards and was not tested in a browser.
