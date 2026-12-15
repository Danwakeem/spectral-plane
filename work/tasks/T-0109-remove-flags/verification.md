---
task: T-0109
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 3ddf0a5dbbd221aba26239a11395bcc16cab3aaf
verdict: pass-with-notes
---

# T-0109 verification

Round 1. HEAD 8725acf is one commit on origin/main (538bc72). Risk `boundary`. I reviewed `git diff origin/main HEAD` against the contract, including the amendment that turns email-join on. I read every product change closely: `packages/core`, `workers/api/src` and `scripts/smoke`. I sampled the test diffs. Nothing blocks. The notes at the end are suggestions.

## 1. Boundaries: pass
- **No capability's authorization relied on a flag.** In `packages/core/src/capabilities.ts` the diff changes only comments and drops `GuestContext.writesEnabled`. The guest write `writeState` keeps its order: the link's shape, the link being live, the body, then one write that checks the link again. The flag check was the only line removed. `reviseArtifact`, `setState`, `addImage`, `addComment`, `listComments`, `setCommentResolved`, `showArtifact`, `previewArtifact` and `whoami` are unchanged. The adapters now call them directly, without the flag wrapper (`revise.ts` and `state.ts` are deleted; `comments.ts`, `preview.ts`, `wait.ts` and `images.ts` are thinned).
- **Caller-specific rules are kept.** `previewPage` still gives `people` and `saveComment` only to a caller with an account (`ctx.principal.account`). `whoami` adds `name` only for an account caller. The profile routes, the picture routes and `pictureRequest` keep their session, form-token and exact-Origin checks; only the `profilesOn` line went.
- **OAuth.** `tokenLookup` still accepts a token only at `/mcp` on the app host. `isOauthPath` still answers on the app host only. `/authorize` and the agent revoke route keep their own checks. The only change is that the 401 challenge and the routes are always on.
- **Image fetch.** The fetcher is still given only when `ctx.principal` is set. The guards (https only, no IP, no private or own hosts, size and type limits, the daily limit) are in the core and in `fetch-image.ts`, and none of them reads a flag. `global_fetch_strictly_public` is still enforced by `scripts/deploy-guard`.
- **Take-down and the viewer.** `git diff origin/main HEAD -- workers/view/src` is empty. The take-down and put-back routes are unchanged apart from comments.

## 2. Image shrinking is provably off: pass
- `git grep IMAGES -- workers/api/src workers/view/src packages/core/src` finds one place that uses the binding: `images.ts:37-38`, `const shrink = IMAGE_SHRINK.on && ctx.principal && env.IMAGES`. That is the only call to `imagesShrinker`.
- `git grep IMAGE_SHRINK` finds `IMAGE_SHRINK.on = true` in only two places: `workers/api/test/images.test.ts` and the test fixture `workers/view/test/fixtures/shrink-api-entry.mjs`. Neither is reachable from the Worker's `main` (`src/index.ts`).
- The test "with shrinking off, Images is never asked" passes with a working Images double: `calls` stays `[]`, and a 2 MB PNG is refused with "make it smaller yourself". In the smoke harness, the case as production sees it passes and prints `made small: not checked`.

## 3. Email-join: pass
- `finishSignIn` now passes `emailJoin = person.email !== undefined`. Before, this was AND-ed with the flag. `joinAnswer` passes `emailJoin = true`.
- `signInOrAsk` (core, unchanged) joins nothing. When rule 3 holds it creates a pending question; otherwise it calls `signInOwn`, which always passes `joinAccountId: null`.
- `answerJoin` is the only caller that passes a `joinAccountId`. It does so only on `answer === "yes"`, after the token format, the form-token hash, `takePendingJoin` (single use and the expiry time), a new read of the candidates, the same-account check and the suspension check, and then it writes with `joinOnly: true`. Origin, content type and body size are checked in the adapter and are unchanged.
- No other caller of `store.signIn` passes a join target (`git grep joinAccountId`).
- **The tests ran this worktree's code.** I set `joinAnswer`'s `emailJoin` to `false` in `workers/api/src/app.ts`. Eight tests in `ask-before-joining.test.ts` then failed. I restored the file from a copy, and `git status` was clean afterwards.

## 4. No flag lookup remains, and the smoke: pass
- `flags.ts` is gone. A case-insensitive search for `posthog|openfeature|isFlagEnabled|logFlagFailure|resetFlags|POSTHOG_PROJECT_TOKEN|isGuestFlag|isOauthEnabled` over `workers`, `packages`, `scripts`, the vitest configs, the package files and `.github` finds only the README sentence saying they are gone. `grep -ci openfeature package-lock.json` is 0. `wrangler.jsonc` no longer has the token. `.github` sets no `SMOKE_EXPECT_*` variable.
- `scripts/smoke` loses the retry loop, the `OFF, not checked` branches, the OAuth on/off probe and the `SMOKE_EXPECT_*` variables except `SMOKE_EXPECT_IMAGE_SHRINK`. The remaining steps are the old "on" branches, de-indented. With everything on, production (key `e2e`, no session) gives the same answers the harness's passing case runs against: the real Workers in workerd with `production: true`.
- The image-by-address step still reports a far side that does not answer as "not judged". The photo step prints "not checked" while shrinking is off.
- So I expect the production smoke to pass, and the flag-lookup failures of the last two deploys can no longer happen.

## 5. Deleted and changed tests: pass
- I sampled `comments`, `accounts`, `my-keys`, `api`, `look`, `guest-state`, `image-fetch`, `limits`, `takedown`, `log-guard` and the browser and view fixtures. Every deleted case was a flag-off case or a test of the flag mechanism: distinct ids, the PostHog request body, cache and timeout, `asked` counters.
- In `takedown.test.ts`, the guard that made PostHog unreachable is gone. It only proved that take-down never asked PostHog, which is now true by construction.
- The "on" assertions are unchanged. The four groups of changed assertions follow from everything being on:
  - `whoami` now has `name: null` for an account key. `accounts.test.ts` had profiles off.
  - `tools/list` now includes `save_comment`, and `add_image` requires only `["artifactId"]`.
  - `initialize` now gives `LOOK_WORDS + LOOK_WORDS_FETCH`.
  - A refused key or a session cookie at the app's `/mcp` now gets the OAuth 401. `my-keys.test.ts` had OAuth off.

## 6. Commands (this worktree, HEAD 8725acf)
- `npx tsc --noEmit -p .`: exit 0.
- `npm run lint:react`: clean.
- `npm run build:app`: ok, run before the Worker suites.
- `npx vitest run --project workers`: 37 files, 1112 passed.
- `npx vitest run --project view`: 14 files, 407 passed.
- `npx vitest run --project smoke`: 1 file, 153 passed.
- `npx vitest run --config vitest.browser.config.ts`: 26 files, 272 passed, 3 skipped (the opt-in screenshot suites).
- `shellcheck scripts/*`: clean.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `bash scripts/deploy-guard.test.sh`: 552 passed, 0 failed.
- `bash scripts/deploy-preflight.test.sh`: 10 passed. The "flags" it names are the `HAVE_*` presence markers, not feature flags.
- `scripts/work-check lint`: 105 tasks ok.
- After the probe, `git status` shows only this file.

## Suggestions (none blocks)
1. **Wider audience, not verifiable here.** Guest writes at the viewer's `/s/` were evaluated with the distinct id `guest`, and `sign-in-google` and `sign-in-email-join` were evaluated as guest flags too. If PostHog had any of these off for `guest`, they are now on for everyone: every live link with slots now takes guest writes, within the 200-a-day limit per page. The same applies to OAuth connectors and profiles for every signed-in person. Before the executive archives the flags, compare PostHog's current targeting with this list and confirm the founder wants each of these on for everyone. Authorization holds either way.
2. `answerJoin`'s `if (ctx.emailJoin !== true)` and the core's fallback "imageUrl … not available" (when no fetcher is given) are now reached only by a keyless caller or not at all. They are harmless; leave them for a later change if wanted.
3. `app.ts` has two comments that lost punctuation in the edit: "What /keys says after an agent is revoked fixed words" and "The section "Agents you allowed": A KV …". These are cosmetic.
4. The stale flag mentions are already known and out of scope: `AGENTS.md`, `opencode.jsonc`, `.opencode/**`, `infra/MANUAL.md` (the PostHog section, the agent-flags steps, and the "Behind a flag" paragraphs for shrink and fetch), and the dead "switched off" handling in `page-preview.html`.

## Round 2 (CI fix)
On the PR, CI failed only on `state.test.ts > an agent's slots > keeps the last 1,000 changes, and numbers on`: it timed out after 5294 ms against the 5 s default. HEAD 3ddf0a5 adds a fix on top of 8725acf and the verification commit.
- `git diff 8725acf HEAD -- . ':!work'` changes one file, `workers/api/test/state.test.ts`, by +2 and -1 lines. The fix is one comment line and a `30_000` timeout on that one test. No assertion was changed, removed or skipped, and no other test was touched.
- `git diff origin/main HEAD -- workers/api/test/state.test.ts`: this test's body is the same as on main. T-0109 removed the file's `beforeEach` (the flag reset and the `fetch` mock that answered the flag lookup), and with it the flag check before each write. Each of the test's 1,010 writes now does the same work as before or less. So T-0109 did not make the test slower, and the CI timeout came from a slow runner: earlier green runs of main took 2421 to 3983 ms.
- `npx vitest run --project workers workers/api/test/state.test.ts` passed 10 of 10 tests. The 1,000-changes test took 1800 ms.
- Verdict on the delta: pass. The verdict above stands.
