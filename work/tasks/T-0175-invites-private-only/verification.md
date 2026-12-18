---
task: T-0175
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 95ac45be591cf7ffe7075886f9e17c17bd8b6e65
verdict: pass
---

# T-0175 verification

One round. The risk is `boundary` (authorization). I reviewed `git diff 2a85e72...95ac45b` on branch `t-0175-invites-private-only`. `2a85e7270012dbf05c68a4c297c909ddb1177e21` is the merge base with `origin/main`. I read the contract and its threat model before `result.md`. Then I read the whole diff: core, both stores, `app.ts`, `sharing.tsx`, the README and the tests.

My own probes were a scratch vitest file in the workers project, `workers/api/test/zz-probe-t0175.test.ts`. It had 4 cases and used the helpers of `page-invites.test.ts`. All 4 passed, and I then deleted the file. The only tracked file I changed is this one.

## How "public" is represented

- Migration `0021_visibility.sql` adds `artifacts.visibility TEXT`: NULL means public and `'restricted'` means private.
- Every writer writes only those two values: `publishArtifact`, `setVisibility`, `copyTemplate` (`visibility: restricted ? "restricted" : null`) and `store.setVisibility`.
- So in `acceptInvite`'s spend statement, `a.visibility IS NOT NULL` is "private", and in `inviteOf`, `a.visibility IS NULL` is "public". These are the same tests the viewer's serve statements use (`a.visibility IS NULL`, `isPublic`).
- `stateOf` maps `'restricted'` to `"restricted"` and anything else to `null`. If an unknown value ever appeared, the core would treat it as public (refuse the invite) while the store treated it as private. That fails closed in the core, and no such value is written.

## Threat model

1. **The refusal reveals nothing to a caller who could not already see the page.**
   - `makePageInvite` runs `personOf`, then `pageToShare` (owner and `manage`, else `not_found`), the role, `held`, archived, and only then `visibility === null`.
   - Probe "make": I took eight callers' answers while the page was private, made it public and took them again. They were deep-equal (status and bytes), and no answer contained "public". The callers were:
     - a view grantee's session;
     - an edit grantee's session;
     - a stranger's session;
     - the owner's key as a Bearer with no session;
     - the owner with a wrong form token;
     - the owner from a foreign Origin;
     - a signed-out post;
     - `makePageInvite` called in the core with an edit grantee's session.
   - On a public page, a bad role still gets `invalid_request`.
   - `readInvite` and `acceptInvite`: the `public` kind comes after `unusable`, `own` and `already`. Probe "read/accept": I took these answers on a private page and again after making it public, and they were deep-equal:
     - for a used, a revoked and an unknown link: GET, Accept and No thanks over HTTP, plus `readInvite` and `acceptInvite` in the core;
     - for a live link: a signed-out GET and Accept, and an Accept made with a key and no session;
     - a view grantee opening a live link: `already` in both states.
   - Also in that probe, a live link on a public page answers `unusable`, not `public`, when the owner is suspended or the page is archived.
2. **The invite page reveals no title or owner.**
   - `{kind: "public"}` carries no fields, and `publicInvitePage()` is fixed text.
   - Probe: the HTML for a live link on a public page contains neither the title "Top secret", nor the owner's name "Dana", nor the artifact id.
   - The only person who learns "public" holds a live, usable link. Before this change that person was shown the title and the inviter, which is strictly more.
3. **No existing grant gains or loses access.**
   - `roleOf`, `grantOf`, `listShared` and the revise path are unchanged; the diff touches only invite code and `stateOf`'s added field.
   - Probe "public page", after the page was made public:
     - the edit grantee's Shared-with-me list holds the page with role `edit`;
     - the view grantee's key reads it (`GET /v1/artifacts/<id>`, 200);
     - No thanks answers 200;
     - Revoke answers 200, and the revoked link then gives the unusable page;
     - Remove answers 200, and one grant is left.
   - The worker's test additionally shows an edit grantee's revise answering 201 on the public page.

**Race (read, then write).** Probe "race": I made the page public with a direct UPDATE after `readInvite` answered `offer`. `store.acceptInvite` then returned null, no grant was made and the invite was not spent. After I set `'restricted'` again, the same call returned the artifact id and made one grant. This shows both that a page made public in between cannot be joined and that a private page still can.

## Acceptance criteria

1. **Pass.** The form post on a public page answers 409 with the sentence and makes no row, and a private page makes the link. The stranger's answer is unchanged (worker test, and my 8-caller probe above). The app's form post goes through `makePageInvite` only.
2. **Pass.** Accept on a public page shows the sentence, makes no grant and leaves `used_at` null. After the page is private again, the same link offers and accepts (303). This is in the worker test and in my race probe. `inviteAnswer` maps `conflict` to `publicInvitePage()`; `acceptInvite` returns no other `conflict`.
3. **Pass.** Grants still list and work: the worker test and my probe, for both view and edit.
4. **Pass.** In `sharing.tsx`, a public page shows the sentence in place of the form, and the People and Live invites sections stay outside the conditional. The browser-test assertion was added. My rough local run passed (1 passed); CI is the real browser check. There is no `useEffect` and no timer in `sharing.tsx`, and `lint:react` is clean.
5. **Pass.** In `git diff --numstat`, the test files show additions only (`76 0`, `7 0`), so no existing expectation changed. `scripts/smoke` makes no invite. The command results are below.

AP-009: `app.ts` decides nothing itself; it maps the core's `Result` codes. `/_api/` revoke and remove are unchanged and call the capability. The README's "Private pages only" bullet is accurate against the code: it gives the order of checks, says the refusal is made in the spend statement, and says nothing is deleted.

## Commands (worktree, HEAD 95ac45b)

- `npm run build:app`: `✓ built in 395ms`
- `npx tsc --noEmit -p .`: exit 0, no output
- `npm run lint:react`: exit 0, no findings
- `npx vitest run --project workers`: `Test Files 57 passed (57)`, `Tests 1472 passed (1472)`
- `npx vitest run --project smoke`: `Test Files 1 passed (1)`, `Tests 55 passed (55)`
- `scripts/work-check lint`: `work-check: 170 task(s) ok`
- `npx vitest run --project workers zz-probe-t0175` (my scratch probes, deleted afterwards): `Tests 4 passed (4)`
- `npx vitest run --config vitest.browser.config.ts page-invites-react` (rough; this session's Chromium is older than CI's): `Tests 1 passed (1)`

## Blocking findings

None.

## Suggestions (non-blocking)

- **A stale answer in a narrow race.** `acceptInvite` falls back to `readInvite` after a failed spend. Suppose the page is made private between the spend statement (which saw it public) and that `readInvite`. Then `readInvite` sees `offer`, and the person gets the "can't be used" page although the link still works. A reload fixes it. This leaks nothing.
- **Accept on a public page that is full.** At 50 grants, Accept on a public page now shows the public sentence rather than the unusable page. Either answer is harmless.
- **One place for the store mapping.** `stateOf` maps any value other than `'restricted'` to public, while the spend statement uses `IS NOT NULL`. That is consistent today because only NULL and `'restricted'` are ever written. A shared helper, like `isPublic` in the store, would keep the two from drifting if a third value is ever added.
