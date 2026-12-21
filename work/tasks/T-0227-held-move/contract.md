---
id: T-0227
title: "Spaces: a held session cannot move pages between spaces"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-096 (the founder, 2026-12-21): a session inside the hold of a join by address is limited on space management, as it is on keys and invites, so that a wrong join cannot take the account over before its owner notices. T-0225's security review (S-1, `work/tasks/T-0225-held-space-actions/verification.md`) proved a hand-over the hold does not stop: a held session accepts an invite to another person's space and moves the account's own pages into it (`moveMyPagesToSpace`). The pages then belong to that space, its Admin reads them, and after the hold the owner, a Contributor there, cannot move them back. The same works for a held Admin moving a space's pages into a foreign space. The executive reads FDN-096 as covering this; the founder is told and may narrow it.

## Scope
1. `moveMyPagesToSpace` in `packages/core/src/capabilities.ts` (AP-009): a held session moves no page from one space to another, in either direction and whatever the spaces (Personal included): refused with the existing `held` error, before any write. Order as in T-0225: answers that today tell a caller nothing new stay byte for byte the same for a caller who would be refused anyway (unknown space, not a member, not allowed to move); only a caller who would otherwise succeed gets `held`. If the capability answers per page (`results`), decide whether `held` is one answer for the whole call or per page, take the simpler one that leaks nothing, and say which.
2. Moving a page between folders inside one space is not touched.
3. `workers/api/src/app-react.ts`: the move route answers `403` with code `held` like the other space routes (T-0225's `spaceError`).
4. The Move dialog (`workers/api/app/src/components/` — find the "Move to a space…" dialog of T-0214) shows the app's existing held sentence (`heldWords` in `lib/api.ts`) when the server answers `held`, for one page and for the bulk bar.
5. Accepting a space invite from a held session stays allowed (it only gives the account access to something; the harm was the move). Say in the result if you disagree, with the reason; do not build it.
6. Tests in the workers project (where T-0211 and T-0225 test the move and the hold): a held session's move into a shared space, out of a shared space to Personal, and between two shared spaces is refused and the page's space is unchanged; the same account's session by the older way succeeds; a held caller who is not allowed anyway gets the same bytes as an unheld one. No new browser test.
7. `workers/api/README.md`: the move route lists `held`.
- Out of scope: MCP and `/v1` (say in the result whether an agent's key can move a page between spaces, and if so that a held session cannot make a key), rename, the length of the hold.

## Threat model
- The attacker of T-0225: controls a provider account whose address matches the victim's, is joined to the victim's account, and inside the hold moves the victim's pages into a space the attacker administers (reads them, keeps them after the hold), or strips a shared space of its pages by moving them out.
- Oracle: `held` must not tell a non-member that a space exists nor tell a member anything new about pages they cannot move.
- The hold is read from the session at each call.
- Partial writes: in a bulk move, no page moves when the session is held.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. No migration. Do not weaken or delete an existing test; if an existing assertion must change, list it with the reason.

## Acceptance criteria
1. The refusal has tests that fail when the check is removed (say what you tried).
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project smoke` (alone) and the browser tests `spaces-react` and `bulk-react` pass.

## Budget / stopping condition
About 60 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Scratch files only under `/tmp/spectral-plane/T-0227/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`.
Review rounds: 0
