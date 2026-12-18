---
task: T-0175
author: worker
---

## Summary
Invites are for private pages only (FDN-086). A public page refuses a new invite and refuses to accept a pending one, with one sentence; nothing is deleted, so grants keep working and pending invites come back to life when the page is made private again.

## What was built
- `packages/core/src/capabilities.ts`: `INVITE_PUBLIC_SENTENCE` (exported from `index.ts`); `makePageInvite` refuses a public page with `conflict` as its last check (after owner/manage, role, held, archive); `readInvite` answers a new `{kind: "public"}` after `unusable`/`own`/`already`, carrying no title and no name; `acceptInvite` answers the same `conflict` for it.
- `packages/core/src/store.ts`, `workers/api/src/store.ts`: `ArtifactState.visibility` (read by `stateOf`), `InviteFacts.pagePublic`, and `a.visibility IS NOT NULL` inside the one statement that spends the invite in `acceptInvite`, so a page made public between the read and the write cannot be joined.
- `workers/api/src/app.ts`: the invite page shows the sentence in place of Accept (`publicInvitePage`), also for an Accept post on a public page. The invite form post already shows the core's message with 409.
- `workers/api/app/src/components/sharing.tsx`: a public page shows the sentence in place of the invite form; People and Live invites with Remove and Revoke stay.
- `workers/api/README.md`: a "Private pages only" bullet in the invite section.
- Tests: three tests in `workers/api/test/page-invites.test.ts`; one assertion block added to `workers/view/browser-test/page-invites-react.test.mjs`.
- No migration; no change to `scripts/smoke` (it makes no invite).

## Threat model
1. **Refusal reveals nothing to someone who could not see the page.** "a public page refuses the form post…": the owner check runs first; a stranger's answer on the public page is byte-equal to the stranger's answer on the same page while private and to an unknown page's, and does not contain "public". The sentence is the last check, so a wrong token or role is answered as before.
2. **The invite page reveals no title or owner.** "accepting while the page is public…": the offer and the refused accept contain the sentence and neither the title ("Secret plans") nor the owner's name; a signed-out caller still gets only the sign-in sentence and an unknown link the unusable page.
3. **No grant gains or loses access.** "an existing grant keeps working…": a view and an edit grant, then the page is made public: both grants remain, the view grantee still lists it under Shared with me and opens it, the edit grantee's agent still revises it (201), the owner's people and invites lists are unchanged, the pending invite is still live. The accept test also shows no grant is made while public.

## Acceptance criteria
1. Form post on a public page refused, private works, stranger unchanged: "a public page refuses the form post…".
2. Accept refused while public, no grant, same link works after the page is private again: "accepting while the page is public…" (also: No thanks still answers).
3. Existing grant still listed and working: "an existing grant keeps working…".
4. Sharing on a public page shows the sentence and no invite form: an assertion block added to the existing `page-invites-react` browser test (no new test; about 1 s).
5. The commands below.

## Existing test expectations changed
None. No existing test invited on a public page (new pages are private by default).

## Verification (commands run in the worktree)
- `npm ci`, `npm run build:app`: built.
- `npx tsc --noEmit -p .`: no output (pass). `npx tsc -p workers/api/app/tsconfig.json`: no output (pass).
- `npm run lint:react`: no output after the command line (pass).
- `npx vitest run --project workers`: 57 files, 1472 tests passed (includes the 3 new tests).
- `npx vitest run --project smoke`: 1 file, 55 tests passed.
- `scripts/work-check lint`: `work-check: 170 task(s) ok`.
- `npx vitest run --config vitest.browser.config.ts page-invites-react`: 1 passed. This session's Chromium is older than CI's; CI is the browser check.

## Not verified or left out
- The sentence is duplicated in the React app (`PUBLIC_SENTENCE`) because the app does not import the core; the browser test asserts the same words.
- No change to how a page being made public treats pending invites in the Sharing list: they still show and can be revoked.
