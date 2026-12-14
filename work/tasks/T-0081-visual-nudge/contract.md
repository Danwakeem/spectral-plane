---
id: T-0081
title: Tell agents to fill a page with visuals that load, and close three notes from the T-0080 review
status: in-progress
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-009, AP-017]
---

## Objective
The founder asked ChatGPT for a page with no style named (check C of R-0013). The page came out as text cards with one small SVG and its own stylesheet; the founder found it lacking visuals. Agents are not told that a page cannot load pictures from the web, nor what to use instead. Founder direction, 2026-12-14: nudge agents to make SVG graphics and charts where they help. This task is the wording; uploaded pictures and chart building blocks are designed in T-0082.

Start from `LOOK_WORDS` (imported in `workers/api/src/mcp.ts`; used as the MCP `instructions` and in `publish_artifact`'s description), `workers/view/README.md` (the security policy a page is served with) and `docs/research/R-0013-default-look.md` §3 and §4.

## Scope
- **The wording agents receive** (the MCP instructions and `publish_artifact`'s description, and `revise_artifact`'s if it carries the same words). Add, in plain short sentences an agent of any vendor can act on:
  - a page cannot load pictures, fonts or scripts from other sites, and a preview image address (`/i/…`) does not show inside the page either, so never link them;
  - make the page visual with what does load: inline SVG (charts, diagrams, timelines, icons, an illustrated header), CSS shapes and gradients, and small `data:` images; use a chart or diagram wherever the content has numbers, rankings, dates or steps; do not leave a page as text cards alone;
  - keep the existing sentence about the default look, and make it firmer in one respect: with no style asked for, link the look and add only the few rules the visuals need, not a whole stylesheet of your own.
  Keep the whole instruction short (aim for under 1,200 characters added); every word is sent to every agent on every connection. State only what is true of the viewer's policy today; check it against `workers/view/src/index.ts`.
- Update the tests that pin this wording, and `workers/api/README.md` where it quotes or describes it.
- **Three notes from T-0080's review** (`work/tasks/T-0080-identities/verification.md`, suggestions 1 to 3):
  1. the core's `signIn` refuses a GitHub subject that is not a safe integer (one workerd test: subject `9007199254740993` is refused and opens no account);
  2. reword the `workers/api/README.md` line that says an account made in the migration gap "has no session" before its next sign-in: the old code can have made one, the new code does not find it, so that person is signed out once and nobody reaches another account;
  3. add `EMAIL_MATCH_KEY` and its one command to `infra/MANUAL.md` beside `GITHUB_CLIENT_SECRET` (documentation only; no `.tf` file changes).
- AP-009: validation stays in the core; the adapters only pass the wording through.
- Out: the viewer Worker and its policy, the look's files (0.1.0 is frozen), any new capability, `.github/`, governance files.

## Acceptance criteria
1. An agent that connects over MCP reads, in the instructions and in `publish_artifact`'s description, that outside pictures do not load and what to use instead; the default-look sentence is still there. A test shows both.
2. The wording says nothing false about what the viewer serves (each claim matches the policy in `workers/view/src/index.ts`).
3. The three review notes are done as listed, with the one new test.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke` and `scripts/work-check lint` pass. If the smoke pins the instruction's wording, its tests are updated with one passing and one failing case.
5. After merge (the executive and the founder): the deploy's smoke passes, and the founder repeats the prompt in an agent that is not Claude Code and says whether the page has visuals.

## Budget / stopping condition
About 60 tool steps. Stop and report if the wording cannot be changed without changing the viewer or the look's frozen files.
Review rounds: 0
