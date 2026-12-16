---
id: T-0158
title: A private copy of the board template can be made from Browse
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009]
risk: standard
---

## Objective
On Browse, Private is disabled for a template that keeps its data in state ("Private boards need the app's state view, coming next."), and `copyTemplate` refuses it. T-0157 built that view: the owner's page in the app (`/pages/<id>`) now reads and writes its state. The founder asked for templates to offer "the option to make it public or private" (2026-12-16). Allow the private copy, and make the board useful as a private page.

## Scope
- `packages/core/src/capabilities.ts` (`copyTemplate`) and `packages/core/src/templates/index.ts`: a restricted copy of a `needsState` template is allowed; its starting state is written as for a public copy; `visitorsCanChange` stays refused for a restricted copy. Remove `needsState` and its message only if nothing else uses them.
- `workers/api/app/src/routes/browse.tsx`: Private is enabled with the line "Only you, signed in to this app."; a private copy lands on `/pages/<id>` (already the code path), where the board shows its cards.
- `packages/core/src/templates/board.ts`, the "How it works" prompt only where the page is not on a public address: instead of "(paste this page's public link here)", name the page in a way an agent with the owner's key can use (the page's id, which the frame's address carries, and its title), and leave out or reword the "Anyone who has the link can read this board" sentence for that case. On a public address the prompt is byte-for-byte what it is today. No change to the board's look.
- Two notes from T-0157's review: `workers/api/README.md` "Restricted pages" says the owner's view in the app gives a restricted page its state; `readMyPageState` passes a guest's slot through as `"guest"`, as `/s/` does, while never passing an account id to the page.
- Tests: workers tests for the private copy (allowed, state written, `visitorsCanChange` refused, its `/a/` and `/s/` answer as unknown) and the guest label; extend the existing browse browser test or the page-state browser test by one private-copy path only if it adds under 10 s, otherwise say which existing tests cover it. Update `scripts/smoke` only if a step asserts today's refusal.
- Out of scope: invited editors; any new template; a throttle on the bridge.

## Acceptance criteria
1. A signed-in person picks the board on Browse, chooses Private and lands on their new page in the app with the five lanes and example cards; the page is listed in Pages as private and its public addresses answer as unknown.
2. With the owner's key, `set_state` on that page changes a card and the board in the app shows it after its next read.
3. The prompt in the private board names the page so an agent can find it, holds no link, key or secret, and the public board's prompt is unchanged (a test compares it).
4. No new timer or effect; no header or policy change; `npm run build:app`, `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `npx vitest run --project smoke` if smoke changed, the touched browser tests and `scripts/work-check lint` pass.

## Budget / stopping condition
About 50 tool steps. At most 10 s of added browser time. Stop and report if a private copy needs any change to the viewer or to a security header.
Review rounds: 2
