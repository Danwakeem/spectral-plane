---
task: T-0176
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ffd866ebfbbc49e721bedd6b9a740a43681199cf
verdict: pass-with-notes
---

# T-0176 verification

One round. The risk is `boundary`. I reviewed `git diff 7c75d1a...ffd866e` on branch `t-0176-invite-edit-followups`. `7c75d1a259fd47c57738a9808cc8dd6f48a4b666` is the merge base with `origin/main`. I read the contract and its threat model before `result.md`. Then I read the whole diff: `capabilities.ts`, `app.ts`, both READMEs and the three test files. I also read the code the diff relies on: `readInvite`, `personOf`, `offerPage`, `inviteAnswer`, `store.inviteOf` and `store.acceptInvite`.

My probes, none of them committed:
- Two scratch vitest files in the workers project: `workers/api/test/zz-probe-t0176.test.ts`, which used the helpers of `page-invites.test.ts`, and `zz-probe2-t0176.test.ts`, which used the helpers of `page-roles.test.ts`. I deleted both.
- A node fuzz script under `/tmp/spectral-plane/T-0176/`. It runs `occurrences()`, taken out of `capabilities.ts` with awk and esbuild, against the merge base's loop.

The only tracked file I changed is this one.

## The two departures from the contract's wording

**(a) No detour, the name step is drawn in the Accept answer.** I agree with it. Before this change, `GET /invite/<secret>` (`offerPage`, `v.needsName`) already drew the name form inline for a nameless person, and `decision=name` already re-drew the offer with no redirect. The only gap was a direct `decision=accept` post. Fixing it inside `acceptInvite` closes that gap in the core (AP-009), and nothing new accepts a return address. Threat 1 is about a redirect, and this design has none, so the threat cannot arise.

**(b) KMP instead of "stop at the second match".** I agree with it. The refusal text says "occurs K times", and an existing test pins "occurs 2 times". Stopping at the second match would report 2 for a text with three or more matches, so the message would change. KMP keeps every count and is linear.

## Acceptance criteria

1. **Name first, then accept, and the list shows the name.** Holds.
   - The new test in `page-invites.test.ts` covers it. My probe checked further:
     - Accept by a nameless person answers 200 with no `Location`.
     - The only form `action` in that answer is `/invite/<the same secret>`.
     - The name post answers 200 with `location: null`, and its form action is the same path.
     - Accept after the name answers `303 /pages/<id>`.
     - The owner's `/access` shows `name: "Gus G"` (worker's test).
   - A named person is unchanged: every existing test in `page-invites.test.ts` passes.
   - Nothing is spent by the detour. `used_at` and `used_by` stay null, and there are no grants (worker's test, and my probe over every case below).
2. **Limit message.** Holds.
   - The test in `page-roles.test.ts` checks that the message has no owner id, name, key or digit, and that the owner's own message is byte-exact as before.
   - My probe also covered the picture path over HTTP and revise over MCP:
     - Grantee: "the owner of this page has reached their limit of stored pages and images, so nothing was saved. Ask them to free space."
     - Owner: "this account has reached its limit of 1 bytes … Free space is not possible yet; ask the person who runs the service."
   - A grantee whose own account is at its day limit can still revise the shared page (`ok: true`). The rule did not change.
3. **Count answers, and the 500,000-character case.** Holds. The new test covers zero, one, two, three, overlapping and the 500,000-character text. The existing tests in `revise-edits.test.ts` are unchanged: the diff adds 22 lines and deletes none, and they all pass.
4. **Existing tests.**
   - `git diff --numstat` on the test files shows only additions: 34 lines in `page-invites`, 19 in `page-roles`, 22 in `revise-edits`. No expectation changed.
   - Both README lines are accurate:
     - API README: `needs_name` only for a link that would be offered, and the owner-limit wording.
     - Viewer README: `<!-->` and `<!--->` are empty comments. `packages/core/src/sdk.ts:232` and `:243` implement exactly that.
5. **Commands.** All pass except one browser test, which is environmental (see below).

## Threat model

1. **No open redirect, no swapped link.** Holds. Accept-with-no-name, the name post and the GET page each draw the form with `action="/invite/${esc(secret)}"`, where `secret` is the path's own 64-hex value (`inviteAnswer(request, env, secret)`). No response has a `Location`. I posted the extra fields `next`, `return` and `redirect` with `https://evil.example/`, `/evil` and `//evil`: they were ignored, and there was no `Location`.
2. **The detour accepts nothing, spends nothing and reveals nothing new.**
   - `acceptInvite` calls `readInvite` before `store.acceptInvite`, and it answers `needs_name` only when the kind is `offer`. Every other kind falls through to the same code a named person runs.
   - My probe compared a nameless and a named person posting Accept, with the per-person "Signed in as" line cut out. Status and bytes were equal, and no name step was drawn, for links that were:
     - used
     - unknown
     - revoked through the app
     - expired
     - already granted ("You already have access")
     - to a public page (200, the public sentence)
   - The nameless person had no `used_by` and no grant anywhere.
   - A nameless owner on their own link gets "This is your own invite link", not the name step. This is the same path as before.
   - The `needs_name` answer is byte-equal to what `GET` shows that same person (worker's test), so it reveals nothing beyond the page: the inviter's name and the role, never the title.
   - Signed out → 403. Wrong form token → 403. A key in `Authorization` with no session → 403. A suspended nameless account → 403, with no name step and no inviter name. All of these fail in `readFormSession` or `personOf` before the new code, as they did before.
3. **The limit message reveals nothing.** Holds.
   - `limitRefusal(…, byGrantee)` is called with `owner !== ctx.principal.account` at all four write sites that use the page owner's guard: revise pre-check (`:945`), revise add (`:977`), picture early (`:1732`), picture write (`:1790`).
   - `publishArtifact` (`:414`, `:432`) and `copyTemplate` (`:3046`, `:3067`) guard the caller's own account and keep the default `false`.
   - The grantee texts are constants: no account, login or number. The page-pictures text drops the number too, although that number is global and not the owner's.
4. **Same count answers.**
   - My fuzz ran 240,008 cases, 40,000 per alphabet:
     - `{a,b}`, `{a}` and `{a,b,c}`
     - `{😀, a}`
     - lone surrogates `{\uD83D, \uDE00, a}`
     - `{é, e, U+0301}`
   - Texts were 0 to 30 code units and needles 1 to 6. Edge cases were `""/"a"`, `"aa"/"aa"`, `"aaa"/"aa"`, `"ababa"/"aba"`, `"abababab"/"abab"`, `"x"/"xy"`, and a reversed surrogate pair inside `😀😀`.
   - The fuzz compared both `first` and `times` with the merge base's loop: `indexOf`, then `indexOf(…, first + 1)` and `at + 1`, so the old loop advanced by one and counted overlaps. Result: `cases 240008, mismatches 0`.
   - Both compare UTF-16 code units, as `indexOf` does. `editsOf` refuses an empty or ill-formed `oldText`, so `m ≥ 1`.
   - Speed:
     - 500k `a` / 100k `a`: `{first: 0, times: 400001}` in 12 ms.
     - 500k `a` / the almost-matching needle: 16 ms.
     - At 50k / 10k, the old loop took 106 ms and KMP 1 ms. At 500k / 100k the old loop did not finish within 5 minutes.

## FDN-027, AP-009

No React code and no timer were added. The only diff in `workers/api/app/` and `workers/view/` is the README line. The authorization decision (`needs_name`, and which limit text) is made in `packages/core`. `app.ts` only maps `outcome: "needs_name"` to the existing `offerPage`.

## Commands, in order, in the worktree at `ffd866e`

- `rm -rf workers/api/app-dist && npm run build:app` → `✓ built in 416ms`
- `npx tsc --noEmit -p .` → no output, exit 0
- `npm run lint:react` → no warnings, exit 0
- `npx vitest run --project workers` → `Test Files 58 passed (58)`, `Tests 1515 passed (1515)`
- `npx vitest run --project view` → `Test Files 16 passed (16)`, `Tests 445 passed (445)`
- `npx vitest run --project smoke` → `Test Files 1 passed (1)`, `Tests 55 passed (55)`
- `scripts/work-check lint` → `work-check: 172 task(s) ok`
- `npx vitest run --config vitest.browser.config.ts`, on the fresh build → `Test Files 1 failed | 33 passed (34)`, `Tests 1 failed | 347 passed | 3 skipped (351)`.
  - The one failure is `app-comment-write-react > on a phone > has the Page and Comments tabs, the compose card in a bottom Sheet…`: `locator.waitFor: Timeout 8000ms exceeded`.
  - I retried that file alone once. It failed the same way, with 10 passed.
  - This is the phone test the executive named as environmental (this session's older Chromium). The branch changes no React, app or viewer code, so CI is the check for it.

## Blocking findings

None.

## Suggestions (not blocking)

1. **The full-page case answers differently for a nameless person.**
   - When a page already has 50 grants, `readInvite` still says `offer`; only the store's spend statement checks the count. So:
     - a named person's Accept gets the unusable page;
     - a nameless person's Accept gets the name step;
     - after choosing a name, that person gets the unusable page.
   - This reveals nothing that `GET` does not already show the same person. It is the pre-existing gap between `readInvite` and the spend conditions, now reachable from Accept.
   - Probe: 50 grants inserted, then `full page named: 200 unusable` and `nameless: 200 name step`.
2. **A narrow race on the "already" and "public" cases.** Between `readInvite` and `store.acceptInvite`, a grant could be removed or the page made private. A nameless person could then be granted without a name. It is narrow, it opens no boundary, and the only effect is the old behaviour (a nameless grantee).
3. **The two storage messages disagree on freeing space.** The grantee's storage text says "Ask them to free space", while the owner's says "Free space is not possible yet; ask the person who runs the service." Consider matching the wording.
