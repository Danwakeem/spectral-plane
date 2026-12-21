---
id: T-0230
title: "Agents: the space rule reaches the agent, and T-0229's review notes"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
Two things after T-0228 and T-0229 (FDN-097) went live, 2026-12-21.

**A finding by the executive, in its own Claude Code session connected to production:** the client shows the server's instructions cut at exactly 4,096 characters ("Spaces: if the person names no space, leave `space` out of publis… [truncated]"). The instructions are `LOOK_WORDS + LOOK_WORDS_FETCH + VIEW_URL_WORDS + SPACE_WORDS` = 4,886 characters, and `SPACE_WORDS` begins at about 4,030: in that client an agent never reads the space rule from the instructions. Tool descriptions are not cut there (the long `publish_artifact` description arrives whole). So the rule must live where it is read.

**T-0229's security review notes** (`work/tasks/T-0229-default-space/verification.md`): S-1 to S-6 and S-9 to S-11.

## Scope
1. **Where the rule lives.** The full space rule is in the description of `publish_artifact`, near its start (next to the sentence about `space`), not only at the end of the instructions. `whoami` and `set_default_space` keep a short pointer. In the server instructions, whatever is said about spaces sits inside the first 4,096 characters: either a short pointer placed early ("Which space a new page goes to: see publish_artifact"), or the rule moved before the long look text. Do not cut meaning from `LOOK_WORDS`; say in the result what the instructions' total length is and what lies past 4,096 now (it should be nothing an agent must have, or only text that is also in a tool description). A test pins that the space words of the instructions end before character 4,096 and that the full rule is in `publish_artifact`'s description.
2. **S-1.** The refusal when a default cannot be used reads: `the default space of this key or agent cannot be used now, so nothing was published. Ask the person which space to publish in, or whether to use their own pages (space "personal"); do not choose for them.` (adapt only for grammar).
3. **S-2.** The rule says "if the person has named no space in this conversation", and that while a default is set, the person's own pages need `space "personal"` on each publish, because leaving `space` out uses the default.
4. **S-9.** `"personal"` is accepted ignoring letter case (publish and set default, `/v1` and MCP); a test.
5. **S-3.** A `space` that is not a string on `set_default_space` / `PUT /v1/default-space` answers as the README says (the unknown-space answer), or the README is corrected: take whichever matches how an explicit `space` on publish already behaves, and say which.
6. **S-4, S-10.** README rows for `POST /v1/artifacts` (answer has `space`) and whoami (`defaultSpace`); the header comment of `workers/api/src/oauth.ts` names `unwrapToken`.
7. **S-5.** The smoke step's "nothing changed" check asserts something that can fail (or its line says only what it checks); keep its line in the smoke test's passing case.
8. **S-6.** The Access screen's success text speaks to the person: "your own pages", not "their own pages".
9. **S-11.** The held-session test also asserts clearing.
- Out of scope: S-7 (old rows of replaced grants), S-8 (carrying a default over a reconnect; a founder decision), any new capability.

## Binding rules
No authorization changes. FDN-027 for React code. Do not weaken or delete an existing test; list assertions you changed with the reason. Write in plain, short sentences; no em-dashes.

## Acceptance criteria
1. From a fresh `initialize` and `tools/list` against the local MCP endpoint (a throwaway test is fine; delete it): print the instructions' length, the offset where the space words end, and the space part of `publish_artifact`'s description. Put the output in the result.
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project smoke` (alone) and the browser test `access-account-react` pass.

## Budget / stopping condition
About 60 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Scratch files only under `/tmp/spectral-plane/T-0230/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`.
Review rounds: 0
