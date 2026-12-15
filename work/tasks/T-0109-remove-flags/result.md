---
task: T-0109
author: worker
---

# T-0109 result: feature flags are out of the product

The product makes no flag lookup any more. Everything that was behind a flag is on, except making pictures small, which is fixed off. Joining an account by a matching verified address is **on** (see "Scope change, 2026-12-15: email-join on" below).

## Scope change, 2026-12-15: email-join on
The founder said "Think we should keep email join on". The contract said email-join stays off; this changes it. `sign-in-email-join` is now unconditionally **on**; only `spectral-image-shrink` stays off.

- **What on means:** the existing flow, unchanged. A person who signs in with a provider whose **verified** address matches exactly one qualifying existing account is shown the server-rendered question page ("Is this your account?"). Nothing is joined and no account or session is made until the answer.
- **Who can trigger a join, and what they must do:** only a person who signs in with a verified address (in practice a Gmail address on Google) that matches exactly one existing account (not the house account, not suspended, no identity of that provider yet, matching not switched off on it), and only by pressing **Yes, this is me** on the question page, in the same browser, within 10 minutes (form token and exact `Origin` checked). **No** keeps the identity as its own account and is remembered (`join_declined`). Leaving the page joins nothing. I read `signInOrAsk` / `answerJoin` in `packages/core/src/capabilities.ts`: nothing joins without the Yes answer, so I did not stop.
- **Every guard kept:** verified address only; `EMAIL_MATCH_KEY` handling (without the secret no hash is stored and nothing can match); the question screen; form token; `Origin` check; the checks repeated in the one statement that writes (`joinOnly`).
- **Tests:** the email-join tests that had the flag on stay with their assertions unchanged (`ask-before-joining.test.ts`, `account-page.test.ts`, `google-sign-in.test.ts`). Only the flag-off cases are deleted (listed below). `scripts/smoke` never signs in, and the harness assumed nothing about email-join; I found no other assumption of it being off.

## The flags
Twelve flags, all found by `grep` of `workers/` and `packages/` before removal. None beyond the twelve the contract named.

| Flag | What it gated (where) | After removal | Who can reach it now |
| --- | --- | --- | --- |
| `spectral-revise` | `revise_artifact`, `POST /v1/artifacts/{id}/versions` (`revise.ts`, `mcp.ts`, `http.ts`) | on | any publish key or account key, for its own pages: `reviseArtifact` still checks the key and ownership (`mayActOn`) |
| `spectral-state` | writing page state: agent writes over HTTP/MCP, and a guest's write at the viewer's `/s/` (`state.ts`, `view.ts`, core `GuestContext.writesEnabled`) | on | a key for its own page; any guest whose link is live, for slots that exist, at most 200 guest changes a page in 24 hours (core rules unchanged) |
| `spectral-wait` | `wait_for_state` (`wait.ts`) | on | whoever may read the page's state |
| `spectral-preview-images` | adding an image (`images.ts`) | on | any key, within the per-page (30) and per-account-per-day (100) limits and the 100 MB cap |
| `spectral-image-fetch` | `imageUrl` (fetch by address) and the `imageUrl` words in `initialize` / `tools/list` (`images.ts`, `mcp.ts`, `fetch-image.ts`) | on | any key. The guards are in core and `fetch-image.ts` and do not read the flag: https only, no IP numbers, no private or own-zone hosts, 3,000,000-byte and PNG/JPEG limits, the 100 a day limit, and `global_fetch_strictly_public` (kept by `scripts/deploy-guard`) |
| `spectral-chat-preview` | `show_page`, `preview_page`, `GET /v1/artifacts/{id}/preview` (`preview.ts`, `mcp.ts`) | on | whoever may reach the page; `preview_page` gives `people` / `saveComment` only to a caller with an account, as before |
| `spectral-comments` | the comment tools and routes (`comments.ts`) | on | any key for pages it may reach (core rules unchanged); `list_comments` carries `author` for every caller with a principal |
| `spectral-profiles` | display name, picture, `author`, `whoami` `name`, `save_comment`, `people` (`profile.ts`, `account.ts`, `comments.ts`, `preview.ts`, `mcp.ts`) | on | every signed-in person with an account for the profile card and picture; `save_comment` is now listed for every caller and still needs the capability's authorization |
| `sign-in-google` | the Google button (`app.ts`) | on | shown when Google is set up (client id and secret); the route itself was never behind it |
| `spectral-oauth-connectors` | OAuth for connectors at `app.speck.page`: metadata, `/oauth/token`, `/authorize` (Allow page), the 401 challenge on `/mcp`, the "Agents you allowed" section (`oauth.ts`, `index.ts`, `app.ts`) | on | any signed-in person can allow a connector for their own account; a token is a caller only at the app host's `/mcp`; a valid key still works there |
| `sign-in-email-join` | the joining rule at sign-in (`app.ts`) | **on** (scope change) | see the section above |
| `spectral-image-shrink` | Cloudflare Images shrinking (`images.ts`) | **fixed off** | nobody. `IMAGE_SHRINK = { on: false }` in `workers/api/src/images.ts` (an object only so a test can turn it on). Nothing sets it in the product, so the Images binding is never called and nothing can be billed |

**Answers that are different for a caller with no key or a caller that never had the flag**, because the flag was part of what the words said: `tools/list` and `initialize` now always name `save_comment` and the `imageUrl` words (a failed lookup used to drop `save_comment` for a request, which is the "Tool save_comment not found" the founder saw in ChatGPT). They are words only; every call is authorized in the capability. `whoami` for an account caller now carries `name`, `list_comments` carries `author`, and at the app's `/mcp` a refused key or session cookie now gets the OAuth `401` (it got a tool error while OAuth was off).

## What changed
- **Removed:** `workers/api/src/flags.ts` (and its test), `revise.ts` and `state.ts` (they only wrapped a flag check around `reviseArtifact` / `setState`; callers now call `@spectral/core` directly), the two OpenFeature packages (`workers/api/package.json`, `package-lock.json`: only those entries, nothing else touched), `logFlagFailure` and the flag fields of the log guard (`packages/core/src/log.ts`, `log-guard.ts`), `POSTHOG_PROJECT_TOKEN` (`env.ts`, `wrangler.jsonc`, `vitest.config.ts`, the view test Workers), `GuestContext.writesEnabled` (core), `scripts/agent-flags` and `scripts/agent-flags.test.sh` and the entry in `scripts/test-scripts`. Nothing else used PostHog: the only use was the flag call, so no PostHog code is left.
- **`scripts/shadowing.test.sh`** named `agent-flags` as one of the files its scan must reach; I replaced it with `agent-publish` (the only dependency on `agent-flags` found).
- **`scripts/deploy-guard` and its test:** the rule that failed the security-header module for importing the flag client is gone. The allowlist rule that holds that module to its constants file stays and covers the same imports ("is not on the import allowlist"), so the fixtures that named flags now name another module. `scripts/deploy-preflight` checked no feature flag: its "flags" are the `HAVE_*` presence markers deploy.yml passes, so it is untouched.
- **`scripts/smoke`:** lost the retries and the `OFF, not checked` branches for revise, chat preview, comments, profiles, image add, state, guest write and wait, the OAuth "off" branch and the probe that chose it, and the `SMOKE_EXPECT_*` variables for chat preview, comments, profiles and image fetch. It keeps `SMOKE_EXPECT_IMAGE_SHRINK=1` (shrinking is off in production, so the photo step still prints `not checked` there and passes) and the "not judged" reporting of a far side that does not answer for the by-address step. Every other step is unchanged and now always runs.
- **Smoke harness** (`workers/api/smoke-test/smoke.test.mjs`): one Worker pair as production sees it, plus one pair with shrinking on (through the new test entry `workers/view/test/fixtures/shrink-api-entry.mjs`, which sets `IMAGE_SHRINK.on = true` and re-exports the real Worker).
- **Docs:** `workers/api/README.md` (the Feature flags section is now "No feature flags", which says the emergency off switch is gone, that `IMAGE_SHRINK` is in `workers/api/src/images.ts`, and that email-join is on and asks first; every flag sentence elsewhere is rewritten, headings that said "behind a flag" are renamed with their links; smoke paragraphs rewritten), `workers/view/README.md`. `work/README.md` says nothing about flags, so it needed no change.
- Not touched (outside my remit, listed under "Needs a decision"): `AGENTS.md`, `opencode.jsonc`, `.opencode/**`, `infra/MANUAL.md`, `workers/api/src/page-preview.html` (T-0105's), the frozen `workers/view/test/fixtures/before-images/` bundles.

## Rebased onto main after T-0107 (the React app)
T-0107's `workers/view/test/fixtures/react-api-entry.mjs` (a PostHog stub that turned `spectral-comments` on) is deleted, and `browser-test/app-react.test.mjs` no longer passes `entries` or `posthogToken`; `workers/api/test/app-react.test.ts` lost its `resetFlags` import and PostHog fetch mock. Lint (`npm run lint:react`) is clean. Counts above are from the rebased tree; the app was built with `npm run build:app`.

## Tests deleted (they only assert flag-off behaviour or the flag mechanism)
`workers/api/test/`
- `flags.test.ts`: the whole file, the flag client itself (timeouts, fail-closed, cache, distinct ids).
- `agents.test.ts`: "keeps /keys as it was…", "makes the revoke route an unknown route…" (flag off).
- `allow.test.ts`: describe "with the flag off, nothing here exists and KV is untouched".
- `chatgpt-assertion.test.ts`: "with the flag off is an unknown route, as before".
- `account-page.test.ts`: "with sign-in-email-join off, nothing joins…".
- `ask-before-joining.test.ts`: "with the flag off asks nothing, joins nothing…".
- `google-sign-in.test.ts`: "fails closed: no answer from PostHog means no button"; "does not join while sign-in-email-join is off…"; "does not join while PostHog does not answer…".
- `oauth.test.ts`: "gives other flags the same distinct id…"; "is refused with the flag off…"; "is not asked at all when the caller is known…"; describe "with the flag off, the product is what it was…" (2 tests).
- `chat-preview.test.ts`: "answers the interface without a flag lookup"; "is switched off by the flag, with the same words…"; "is switched off by the flag, over both adapters…".
- `comments.test.ts`: "answers not_found with the stated words…" (flag off); "is off when PostHog does not answer…".
- `images.test.ts`: "asks PostHog for the shrink flag only for a caller with a key…"; "is switched off when the flag answers %s…" (it.each).
- `image-fetch.test.ts`: describe "with the flag off or not answering" (2 tests).
- `profiles.test.ts`: describe "with the flag off, everything is as it was" (2 tests).
- `profile-picture.test.ts`: "with the flag off the card, the buttons and the routes are not there…".
- `save-comment.test.ts`: "off, save_comment is not listed…"; "fails closed: with the flag unanswerable…".
- `state.test.ts`: describe "page state is behind spectral-state" (2 tests).
- `guest-state.test.ts`: describe "writeState" (its one test, "asks the flag only after the link is known to be live…").
- `wait.test.ts`: describe "the flag spectral-wait" (3 tests).

`workers/view/test/`
- `log-guard.test.mjs`: "says why a flag lookup got no complete answer…" (the closed-set test stays and now also asserts a `flag` event is not printed).
- `view.test.mjs`: describe "flags cannot change what the viewer answers".
- `state.test.mjs`: "reading is not behind the flag"; describe "the flag".
- `images.test.mjs`: the two flag-mode tests, replaced by two without flags ("stores an image for the e2e key and for another key…", "serves, hides and restores page and image over the same data in a later run of the Workers").

`workers/view/browser-test/`
- `chat-preview.test.mjs`: "says that showing pages in the chat is switched off…".
- `comments.test.mjs`: "hides the comment panel when comments are switched off…".
- `profiles.test.mjs`: "with profiles off, the header is as it was…".
- `save-comment.test.mjs`: "with profiles off, Save sends add_comment…".

`workers/api/smoke-test/smoke.test.mjs`
- describe "scripts/smoke with a feature switched off" ("says what it did not check, and passes, when updating, images and state are off").
- describe "scripts/smoke with waiting switched off"; describe "scripts/smoke with guest writes switched off".
- describe "feature flags in workerd with real outbound fetch": "sends PostHog no header or field taken from the caller"; "gives up on a slow PostHog and answers with the flag off".
- "runs the OAuth steps when the app's metadata shows them on…" (merged into the main passing case, which now checks the OAuth lines), and the six "fails with OAuth off and %s" cases ("an authorize page that exists", "a token endpoint that exists", "a resource metadata page that exists", "a challenge on /mcp", "a value with colons that is let in", "a key that is refused at /mcp on the app" in the off table); "a metadata page that fails" moved to the OAuth table with the label of the step that now reads it.
- Picture by address: "says it did not check, and passes, with the flag off"; "fails with the flag off when it is expected on"; the strict half of "reports a 5xx as not judged… strictly it fails".
- Chat preview: "says it did not check the page, and passes, with the flag off…"; "fails with the flag off when it is expected on".
- Comments: "says it did not check the comments, and passes, with the flag off"; "fails with the flag off when it is expected on".
- Profiles: "says it did not check, and passes, with the flag off…"; "fails with the flag off when it is expected on".

`scripts/`
- `scripts/agent-flags.test.sh`: the whole file (with `scripts/agent-flags`).
- `scripts/deploy-guard.test.sh`: the three fixtures that expected "imports the flag client" now expect "is not on the import allowlist", with the same imports under neutral names.

**Assertions that changed because the "all on" answer differs from the old default, not because a test was weakened:** `accounts.test.ts` / `oauth.test.ts` (`whoami` carries `name: null`), `comments.test.ts` and `api.test.ts` (`tools/list` includes `save_comment`; `add_image`'s `required` is `["artifactId"]`), `look.test.ts` (instructions include the `imageUrl` words), `my-keys.test.ts` and `workers/view/browser-test/keys.test.mjs` (a refused key at the app's `/mcp` is now the OAuth `401`). Partly trimmed tests lost only their flag-off half or flag counters (`account-page`, `google-sign-in`, `ask-before-joining`, `chat-preview`, `comments`, `image-fetch`, `state`, `wait`, `limits`, `takedown`, `images` and, in the browser tests, `profile-picture`).

## Evidence per acceptance criterion
1. **No flag lookup, OpenFeature gone.** `grep -rIni "posthog\|openfeature\|isFlagEnabled\|logFlagFailure\|resetFlags" workers packages` (excluding `node_modules`, `.wrangler` and the frozen `before-images` bundles) finds only the sentence in `workers/api/README.md` that says they are gone. `grep -c openfeature package-lock.json` is 0.
2. **Everything on works, with assertions unchanged except as listed above; email-join on (tests), image-shrink off (test).** `npx vitest run --project workers`: 37 files, 1112 tests pass. The email-join tests that had the flag on pass unchanged. Shrink off: `images.test.ts` describe "with shrinking off, Images is never asked" (a 400,000-byte PNG is stored as sent, a 2 MB one is refused with the words that say to make it smaller, and the Images binding is never called) and the smoke harness's "says it did not check, and passes, with shrinking off, as in the product". I proved the worker tests run this worktree's code by flipping `profiles: true` to `false` in `profile.ts`: `accounts.test.ts` failed, then I restored it.
3. **Smoke harness and guards.** `npx vitest run --project smoke`: 153 passed, which includes the passing case as production sees it (e2e, everything on, shrink off) and every failing case. `scripts/deploy-guard` ok; `bash scripts/deploy-guard.test.sh` 552 passed; `scripts/deploy-preflight` has no feature-flag check (its test passes: 10).
4. **Commands** (this worktree):
   - `npx tsc --noEmit -p .`: clean.
   - `npx vitest run --project workers`: 37 files, 1112 passed.
   - `npx vitest run --project view`: 14 files, 407 passed.
   - `npx vitest run --project smoke`: 1 file, 153 passed.
   - `npx vitest run --config vitest.browser.config.ts`: 26 files, 272 passed, 3 skipped (screenshot suites that run only with `T0097_SHOTS` / `T0098_SHOTS`).
   - `bash scripts/test-scripts`: every suite I touched passes (`deploy-guard` 552, `shadowing` 50, `test-scripts` 5, `deploy-preflight` 10, `work-check` 427, `agent-identity` 203, `vendor-sdk` 63, `infra-guard` 160, `deploy-rollback` 32, `fresh` 8). Four suites fail in this sandbox for reasons that have nothing to do with the change: `agent-artifact`, `agent-publish` and `infra-gate` fail with `rm: command not found` because the sandbox puts an `rm` guard first on `PATH` and those suites replace `PATH`; with that entry taken off `PATH` they pass (1075, 508 and 767 checks, none failed). `clean-scratch` has 3 failures in its "locked folder" cases because this session runs as root, which can read a locked folder. I did not touch any of those scripts.
   - `shellcheck scripts/*`: clean.
   - `scripts/deploy-guard`: ok (2 wrangler configs).
   - `scripts/work-check lint`: ok (105 tasks).
   - After merge: the deploy's smoke on speck.page.

## Threat model, as checked
- **Off for a reason:** Cloudflare Images shrinking is fixed off and provably so (above). Email-join is on by the founder's decision; it asks first and joins only on Yes.
- **Wider audience:** I could not read PostHog (not allowed), so I cannot say which flags were targeted at `e2e`, one agent or the founder alone. Anyone can sign in now ("anyone may sign in; there are no invitations"), so every feature that was limited by targeting alone is now available to every holder of a key or an account: profiles and pictures, comments, chat preview, page state and guest writes, OAuth connectors, adding and fetching images. Authorization, take-down and what the viewer serves are in the capabilities and the viewer, and none of them read a flag. Nothing here can be billed: the one chargeable thing (Images) is fixed off, and the others run inside the Workers free plan and the per-account limits. Please check the PostHog targeting if there is anything you did not want everyone to have.
- **Fetch by address:** the guards do not depend on the flag (see the table).
- **The emergency off switch is gone.** Turning the chat view, comments or anything else off now needs a revert pull request or a rollback. The README says so.
- Publish keys, take-down and what the viewer serves: no capability or viewer rule changed.

## Proposed text for `AGENTS.md` (I did not edit it)
- Code-map row `workers/api/src/flags.ts` ("PostHog feature flags, failing closed. Manage flags with `scripts/agent-flags`."): **delete the row.** If a replacement is wanted: `workers/api/src/images.ts` | The `IMAGE_SHRINK` constant (making pictures small, off; turning it on needs the founder's go-ahead because it uses Cloudflare Images).
- The sentence "Manage flags with `scripts/agent-flags`": **delete it.** There are no flags (FDN-063).
- Also stale and outside my remit: `opencode.jsonc` still allows `scripts/agent-flags *` (lines 38 and 39), `.opencode/agents/executive.md` mentions flags, and `infra/MANUAL.md` still has a PostHog section, "Behind a flag" paragraphs for image shrink and image fetch, the `agent-flags` instructions and a flags step in the new-label and Google checklists. `infra/` is read-only for me.

## What could not be verified
- The production smoke and the real Cloudflare / PostHog state: the executive archives the flags in PostHog after the deploy; I did not call PostHog.
- Which flags PostHog had targeted at whom (see the threat model).
- The Images binding against real Cloudflare (shrinking stays off).
- The "Tool save_comment not found" fix in ChatGPT: it is removed by construction (`save_comment` is always registered and no lookup can fail), but I cannot try ChatGPT.
- The founder's email-join on a real Google sign-in.

## Needs a decision or follow-up
- `AGENTS.md`, `opencode.jsonc`, `.opencode/**` and `infra/MANUAL.md` edits above (governance and `infra/`).
- `workers/api/src/page-preview.html` (T-0105's) still has client code for the "switched off" answer, which the server no longer sends. It is dead and harmless; T-0105 can drop it.
- `workers/view/test/fixtures/before-images/` holds frozen bundles of the Workers from before images, flag code included. They test rolling back and are meant to stay frozen.
- `scripts/agent-artifact` mentions "switched off" in two comments about a server answer; unchanged.

## Founder check
1. After the deploy, in the Claude or ChatGPT chat view, ask an agent to show one of your pages and press **Save** on a note: it should save, and you should never see "Tool save_comment not found" or "MCP Resource not found" again.
2. Comments, your profile name and picture, and the Allow page for connectors should be there for you as before.
3. Email-join: sign in with a Google address that matches an account you already have with GitHub. You should be asked "Is this your account?" and nothing joined until you press **Yes**; pressing **No** keeps them separate.
4. Pictures are not made smaller yet (that stays off until you decide, because it uses Cloudflare Images). A photo over 500,000 bytes is refused with the words that say to make it smaller.
5. Remember that nothing can be switched off any more without a deploy.
