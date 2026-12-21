---
id: T-0229
title: "Agents: a stored default space for each agent and key"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-097 (the founder, 2026-12-21): "Let's build the stored default space too". Asked which, the founder chose: **one default per agent or key** (not one per account), changed by **the person in the app, and by the agent when the person tells it**. T-0228 (this branch's base) gave agents words to keep a named space for one conversation; that is a soft control. This task stores the choice, so that a publish with no `space` from that agent or key goes to its default space, in every conversation, enforced by the server.

## Scope
1. **What a credential is.** A person's publish key (`account_keys`, `keyId`) and a connected agent (an OAuth grant, `grantId`, see `listMyAgents`). First find out whether a call that arrives through OAuth can be tied to its grant in the capability context (`workers/api/src/oauth.ts`, `mcp.ts`, `context.ts`, the principal). If a grant cannot be identified per call without changing the OAuth library's storage, stop and report what is possible (for example a default per OAuth client of the account) before building.
2. **Storage.** One add-only migration (`0028`), a table keyed by account and credential (kind `key` or `agent`, id) holding the space id and when it was set. No row means no default. `workers/api/test/rollback.test.ts` stays right. Rows of a revoked key or agent are never read (remove them when the key or agent is revoked if that is one statement; otherwise leave them and say so).
3. **Capabilities** (`packages/core/src/capabilities.ts`, AP-009; exported; HTTP route and MCP tool for the agent side, both answering the same way):
   - `setMyDefaultSpace` for the calling credential (MCP tool `set_default_space`, `PUT /v1/default-space`): `space` is the id of a shared space where the person is Contributor or Admin, or `"personal"` to clear. A space the person may not publish in (not a member, a Viewer, unknown, an account id) is the one unknown-space answer of T-0213, byte for byte. A house key with no person has no default (refused as today's `space` is for such a key).
   - Publishing (`publishArtifact`): with `space` left out, the credential's default is used when the person may still publish there (the write re-checks the role as for an explicit `space`). `space: "personal"` publishes to the person's own pages whatever the default. When a stored default can no longer be used (removed from the space, lowered to Viewer, space deleted, creator suspended), the publish is **refused** with a plain message that names no space and says to choose a space or `"personal"`; nothing is published and the default is not silently changed. (Never publish into Personal or anywhere else by surprise.)
   - The publish answer says where the page went: `space: {id, name}` or `space: null` for the person's own pages (the name read in the same statement or one more read; T-0228 left this out). `whoami` adds `defaultSpace: {id, name} | null` for the calling credential.
   - For the person in the app (session only, form token, `Origin`, `no-store`, in `workers/api/src/app-react.ts`): the Access screen's lists of keys and agents carry each one's default space, and one route sets or clears it for a key or agent of the caller. A **held** session (FDN-096) is refused with `held`: it must not point a credential at a space.
4. **The app** (`workers/api/app/src/routes/` Access screen): each key and each agent row shows "Publishes to: Personal" or the space's name, with a control to change it among Personal and the spaces where the person is Contributor or Admin. Follow the screen's existing patterns; FDN-027.
5. **Words.** Update T-0228's `SPACE_WORDS` and tool pointers in `packages/core/src/look.ts`: with no space named, leave `space` out (it goes to this agent's default space, or the person's own pages when none is set); when the person wants a space to stick beyond this conversation ("from now on", "always"), call `set_default_space`; say where each new page went, from the answer; `"personal"` for their own pages. Keep it short.
6. **Docs.** `workers/api/README.md`: the route, the tool, the table, the rules above; `scripts/smoke`: one step (setting an unknown space as default is refused as unknown and nothing changes), with its line in the smoke test's passing case.
7. **Tests** (workers project): each rule of item 3 (who may set; unknown-space bytes; default used; `"personal"` overrides; a default that became unusable refuses and publishes nothing; one key's default does not affect another key or agent of the same account; held session refused in the app; a revoked credential's row is not read); MCP and `/v1` answer the same. One browser test of the main path only (set a key's default on the Access screen, then a publish with that key lands in the space), added to an existing React test file if one fits; say the added time.
- Out of scope: a default for the app's own "New page" flow, defaults for `list_artifacts`, moving existing pages, per-account defaults.

## Threat model
- Pages landing where the person did not intend: a default pointing at a shared space makes every later page readable by that space's members. Hence: only the person (unheld session) or the credential itself sets it; the answer always names the space; an unusable default refuses rather than redirects.
- A held session (a wrongly joined sign-in) pointing the victim's agents at an attacker's space: refused.
- One credential changing another's default: an agent or key sets only its own; the app route acts only on the caller's own keys and agents (another account's id answers as unknown).
- Oracle: setting or reading a default never tells a caller whether a space they are not a Contributor or Admin of exists.
- Stale rows: a revoked key's or agent's default, or a default for a deleted space, grants nothing; role is re-checked at each publish in the writing statement.
- Space names are text written by people: shown as text, never instructions.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. The migration is add-only. Do not weaken or delete an existing test; list any assertion you had to change with the reason. Do not roll back past T-0209.

## Acceptance criteria
1. Each rule of scope item 3 has a test that fails when the rule is removed (say which you tried).
2. `npm run check`, `npm run lint:react`, `npm run build:app`, `scripts/deploy-guard`, `npx vitest run --project workers`, `npx vitest run --project smoke` (alone), and the browser test file you touched pass.
3. A screenshot (2x) of the Access screen with a key and an agent row showing their default, wide and phone width, in `/tmp/claude-0/s/646247094658/scratchpad/t0229-*.png`.

## Budget / stopping condition
About 160 tool steps. Do not use `git stash`. Never run `playwright install` or `npm run test:browser`, never reach the Cloudflare account. Scratch files only under `/tmp/spectral-plane/T-0229/`. Commit on this branch; do not push. Write `result.md` next to this contract and set `status: in-review`. If scope item 1 cannot be done as written, stop there and report.
Review rounds: 0
