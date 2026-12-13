---
id: T-0065
title: Close the storage gap and the wrong refusals before a stranger can get a key
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
Anyone may sign in (R-0010 S1: B) and the next task gives them a key. Before that, close what the reviews of T-0062 and T-0064 left open: a person must not be able to grow our storage past their limit, and refusals must say what is true. Read `work/tasks/T-0062-limits-suspension/verification.md` "Suggestions" 1 to 4 and 6, and `work/tasks/T-0064-my-pages/verification.md` "Suggestions".

## Scope
- **Files of refused updates (T-0062 suggestions 2 and 3):** when `reviseArtifact` (and a restore, if it writes a file) is refused after its file was written (a conflict on the base version, a limit, any definite refusal), the file is removed again, as publish and image already do. No R2 object is left that no version row names. If a removal cannot be made safe for some path, count the file against the account's storage instead and say so in the result. Make `workers/api/README.md` say exactly what happens.
- **Put-back refusal (T-0062 suggestion 1, T-0064 suggestion 1):** `putBackArtifact` refuses with the founder-specific answer whenever any open take-down of the page is the founder's, not only when the latest is. Give that refusal its own stable marker in the `Result` (a distinct error code or reason field, following what `Result` already offers; do not invent a second pattern, AP-003) and make `workers/api/src/app.ts` choose its sentence by that marker, not by matching message text. HTTP and MCP keep answering the same way as each other.
- **Take-down of a page already down (T-0064 suggestion 2):** refuse it without adding a row, with an answer that says the page is already taken down. A founder take-down of a page its owner took down must still work (the founder's must take force).
- **Storage message (T-0062 suggestion 6):** name the account's real limit.
- **README rollback floor (T-0062 suggestion 4):** add the missing case.
- Tests where `AGENTS.md`'s table puts them. No new smoke step unless one of these can be shown with the `e2e` key.
- Out: the keys page, OAuth, the viewer, `infra/`, governance files, `.github/`, cleaning up orphan files that already exist in production (report how many there could be and how one would find them; do not delete).

## Threat model
- A person with a key must not be able to store more bytes than their limit by racing or by sending updates that will be refused.
- Removing a refused update's file must never remove a file a version row names (two updates with the same bytes, a retry of the same request, a restore of an old version).
- The founder's take-down stays in force through every change here; an owner still cannot put it back by any order of take-downs and put-backs.
- A refusal still tells a caller nothing about a page that is not theirs.

## Acceptance criteria
1. A test sends several updates on the same base version at once: one succeeds, and afterwards the number of R2 objects equals the number of version rows plus images (no orphan), with the page still serving the winning version's bytes.
2. A test refuses an update for the storage limit and for the daily limit: no new R2 object stays.
3. An owner who takes the page down again after the founder did, and then tries to put it back, gets the founder-specific refusal over HTTP, MCP and in the app's sentence.
4. Taking down a page that is already down adds no row and says so; the founder can still take down a page its owner took down.
5. Existing tests pass with no assertion weakened; `scripts/deploy-guard`, `scripts/infra-guard`, `npx tsc --noEmit -p .` pass.

## Budget / stopping condition
About 90 tool steps. If removing a refused file safely needs a schema change or a change to how files are named, stop and report the options instead of building one.
Review rounds: 0
