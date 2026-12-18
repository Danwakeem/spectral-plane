---
id: T-0172
title: The publish check handles empty comments the way a browser does
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
T-0162 made the publish check (`sdkRefusal` and its loading-positions scanner in `packages/core/src/sdk.ts`) ignore prose and fail closed on shapes it cannot follow. Its second review left one gap: the empty comments `<!-->` and `<!--->`. A browser closes such a comment at once; the scanner treats it as an open comment and skips what follows, so markup after it that a browser would load is not checked. Read `work/tasks/T-0162-*/verification.md` (both rounds) for the exact finding.

## Scope
- Make the scanner end `<!-->` and `<!--->` where the HTML standard's comment states end them ("abrupt closing of empty comment"), so what follows is scanned. Check the neighbouring comment endings the standard defines (`--!>`, `<!--` nested inside a comment, a comment at end of input) and make the scanner agree with the standard or fail closed; say in result.md what each does.
- Tests in `workers/api/test/sdk-prose.test.ts`.
- Out: any other change to what the check allows; the viewer's headers; a new parser dependency.

## Threat model
1. A page hides a loading element (a script, link, img, iframe or similar pointing off-site or at an unpinned SDK path) after an empty comment so the check skips it and the page publishes. After this task the check must refuse it exactly as it would without the comment.
2. The fix must not open the opposite hole: text inside a real comment (`<!-- <script src=…> -->`) stays ignored, and a real unterminated comment still fails closed.
3. The viewer's security headers remain the second line of defence and are not changed here.

## Acceptance criteria
1. For each of `<!-->` and `<!--->` followed by a loading element the check refuses today without the comment, the check refuses with the comment too; a workers test shows each.
2. A page with an empty comment followed only by allowed markup publishes.
3. Every existing test in `sdk-prose.test.ts` passes unchanged.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke` and `scripts/work-check lint` pass.

## Budget / stopping condition
About 60 tool steps. Stop and report if agreeing with the standard needs a full tokenizer rewrite.
Review rounds: 2
