---
id: T-0213
title: "Spaces S6: agents publish into a space and see the spaces of their person"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Sixth build of Spaces (`docs/research/R-0026-spaces.md`; read all of it). The rule (T-0209), the app's routes (T-0210) and moving (T-0211, this branch's base) exist. This build lets an agent, through MCP and `/v1` with a publish key or a signed-in connector, work in a shared space of its person. R-0026 §3: "a key acts as its person and publishes into the personal space unless the call names a space where the person is Contributor or Admin. A key never invites, moves pages or changes visibility."

Read first: `work/tasks/T-0210-spaces-api/verification.md` and `work/tasks/T-0211-spaces-move/verification.md`, their sections "What the next builds must not forget", and T-0209's finding B1. Binding: every authorization goes through `roleOf`/`roleOfState`, never a raw space role alone.

## Scope
1. `publishArtifact` (MCP `publish_artifact`, `POST /v1/…` as today) takes an optional `space`: the id of a shared space. Allowed only where the caller's person has edit there by the rule (Contributor or Admin). The new page is owned by the space, starts restricted whatever the person's New pages setting or the call's visibility says, and counts against the space's limits. Without `space` everything is exactly as today.
2. The existing capabilities an agent uses on a page it names (`get_artifact`, `read_artifact`, `revise_artifact`, `list_comments`, `add_comment`, `set_comment_resolved`, state read, set and wait, `add_image`, `add_preview_image`, `show_page`, take-down and put-back) work on a page of a space by the person's role there, as the rule gives it: Viewer reads and comments; Contributor also revises, writes state and adds pictures; Admin also takes down and puts back. First find out, with tests, what already holds since T-0209 (the rule is in `roleOf`); change only what does not. Say in the result what you found for each.
3. `list_artifacts` takes an optional `space` and lists that space's pages for a member; without it, the personal space as today.
4. `whoami` gains `spaces`: the person's shared spaces as `{id, name, role}`, nothing else (no member ids, no creator).
5. An agent never invites, moves a page between spaces, changes visibility or creates a space: no such tool is added, and no existing tool gains that power for a space.
6. MCP and `/v1` answer the same way (AGENTS.md). Tool descriptions and `workers/api/README.md` say what `space` does, in one or two sentences each. `scripts/smoke`: one step, only if it can be done with what smoke already has (a key with no shared space): publishing with an unknown `space` is refused with the unknown answer and nothing is published.
- Out of scope: any React screen; invites to a space, members; the public-pages setting; the chat preview's look; a key bound to one space.

## Threat model
The boundaries are publish keys, take-down, what the public viewer serves, and who may read and act on a page.
- A key or connector whose person is not a member of a space gets, for that space's id and each of its pages, on every tool and `/v1` route, the same answer as for an id that does not exist. `list_artifacts` and `whoami` never show a space or page the person has no role in.
- A Viewer's agent cannot publish into the space, revise, write state, add pictures, take down or put back; a Contributor's agent cannot take down or put back. Refusals for a page that is not shown (archived, taken down, suspended creator) are the stranger's answer (B1).
- Publishing into a space cannot make a public page: the page is restricted even when the call asks for public and even where the space allows public pages; visibility stays a signed-in person's action in the app.
- Naming an account id (the caller's own or another's) as `space` is the unknown answer; nobody publishes into another person's personal space.
- Limits: a publish into a space counts against the space, in the writing statement; it cannot be used to pass the space's limits or to escape the person's own.
- A key that is revoked, or whose person is suspended or removed from the space, has no access to the space's pages from then on (the role is read at each call, in or with the writing statement for writes).
- The founder's take-down and the suspension stop are unchanged; an Admin's agent cannot put back a founder take-down.
- Nothing changes in what `speck.page` serves, and nothing for callers that never name a space.
- `whoami.spaces` and every other answer carry no account id or sign-in name of another member.

## Acceptance criteria
1. With a key of a space's Contributor: publish with `space`, the page is owned by the space, restricted, counted against the space; revise it; read it; it is in `list_artifacts` with `space` and not without; `whoami.spaces` shows the space and role. The same through MCP and `/v1`.
2. Role table of scope item 2 and the threat model, for Viewer, Contributor, Admin, non-member, through both adapters, with refusals byte for byte the unknown answer where the threat model says so.
3. Publishing with `space` and public visibility yields a restricted page. A space at its page limit refuses the publish; the person's own count is unchanged by space publishes.
4. Removing the membership row ends the key's access at the next call.
5. Tests in `workers/api/test/spaces-agents.test.ts`. The existing suite passes unchanged. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view` (the known `sdk.test.mjs` failure in a worktree aside), `--project smoke`, `scripts/deploy-guard` pass.

## Budget / stopping condition
About 110 tool steps. If the work does not fit, finish scope items 1, 3, 4 and the tests of item 2's current state, and say exactly what is left. If a rule here or in R-0026 cannot be built as written, stop and report; do not edit R-0026. Do not use `git stash`. Never run `playwright install`, never reach the Cloudflare account, never call Browser Run. Commit on this branch; do not push.
Review rounds: 0
