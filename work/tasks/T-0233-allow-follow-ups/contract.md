---
id: T-0233
title: "Connecting an agent: say when it replaces a connection, and help an agent reach your own pages"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder connected ChatGPT twice to the same account (2026-12-23), hoping for one connection per space. The second Allow replaced the first (same client, by design), silently: Access showed one row, and the old ChatGPT conversation kept trying its dead connection and reported an authentication error; it also claimed the publish tool had no way to choose the person's own pages. A fresh conversation worked. Nothing was wrong on the server, but three places could have made it plain. Plus small notes from T-0232's review. This branch is based on T-0232 (the Allow page with the space choice).

## Scope
1. **Allow page: say when it replaces.** When the Allow rule's `replace` list is not empty (this account already allows this client), the Allow page (`workers/api/src/app.ts`) shows one plain note, for example: "You already allow this agent. Allowing again replaces that connection: the old one stops working." Not shown otherwise. Text only, no script.
2. **Allow page: an old default that cannot be used** (T-0232 review S-1). When the replaced connection's default space can no longer be used, say so in one short line near the choice (the old default space can no longer be used, so new pages go to your own pages unless you choose), without naming a space the person can no longer see. When the person can publish in no space at all (no control shown), the unusable default must not be carried: the new grant starts with no default.
3. **Allow page: the paragraph** (S-3). Split the long paragraph for space members into two or three short sentences or a short list, and say the agent can comment on the person's own pages too if that is true. Keep every claim true; do not add or drop a right.
   - Changed (the founder, 2026-12-23: "Make the Allow page paragraph shorter"): shorter replaces "split into two or three sentences": two short sentences, for a member and for a person in no shared space.
4. **Allow page: a failed read** (S-5). If reading the spaces or the carried default fails, the page still shows, without the control (and the Allow then behaves as with no field).
5. **Access screen wording** (S-2): `workers/api/app/src/routes/access.tsx`, the sentence under "Agents you allowed" ("An agent you allow can publish, read, change and take down your pages…") gets the same truth in one sentence: your own pages and the spaces you belong to, as your role allows. Add that connecting the same agent again replaces its earlier connection. FDN-027 applies (no effects, no timers).
6. **The unknown-space answer helps.** On `publish_artifact` / `POST /v1/artifacts` and `set_default_space` / `PUT /v1/default-space` only, the unknown-space answer's message becomes: `no such space. For the person's own pages pass space "personal"; whoami lists the spaces.` It must stay ONE answer for every unusable value (not a member, Viewer, unknown, an account id, junk), byte for byte the same among them, over HTTP and MCP, so it tells nothing about whether a space exists. Other routes keep `no such space`. Update the tests that pin the bytes for these two routes, and say which.
7. Two spaces with the same name in the select (S-6): leave as is; note it.
8. **Docs**: `workers/api/README.md` for 1, 2 and 6.
9. **Tests** (workers project): the replace note shown only on a reconnect; the unusable-default line and that nothing is carried when no space is usable; the page survives a failed read (if it can be forced in a test without new machinery; otherwise say so); the new unknown-space bytes are identical across the unusable values on both routes and both adapters. Browser: none new, unless the existing `access-account-react` or `allow` test asserts the changed words (then update it).
10. Screenshots at device scale 2 after the page settles, under `/tmp/spectral-plane/T-0233/shots/`: the Allow page on a reconnect (phone width and desktop), and the Access section (desktop).
- Out of scope: several connections of one tool with different defaults (a founder question), limiting which spaces an agent reaches, the words in `look.ts` (the instructions have 3 characters of room; tool descriptions are not changed here).

## Threat model
- Oracle: the replace note tells the signed-in person only about their own account's connection to this client; it must not appear for another account's grants of the same client. The unusable-default line names no space. The unknown-space answer stays one answer.
- The Allow page stays script-free with its security headers; all names are escaped text.
- No change to who may set a default or publish where.

## Binding rules
No script on the Allow page. No `useEffect`/`useLayoutEffect`/`useInsertionEffect`, no `setTimeout`/`setInterval` in product code. No migration. Do not weaken or delete an existing test; list each changed assertion with the reason. Do not touch governance files.

## Acceptance criteria
- Scope 1 to 6 hold, each shown by a test that fails without the change (5 by the lint and the existing browser test still passing).
- `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, `npx vitest run --project workers`, and alone `npx vitest run --project smoke` pass; browser tests `allow` and `access-account-react` pass with `npx vitest run --config vitest.browser.config.ts <names>`.

## Budget / stopping condition
Small. Stop and report if the unknown-space answer cannot stay one answer, or if a claim in the paragraph cannot be made true and plain.

Review rounds: 0
