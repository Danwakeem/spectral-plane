---
id: T-0231
title: "Agents: a reconnected agent keeps its default space"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-098 (the founder, 2026-12-22): "Yes, carry the default space over on reconnect". Today (T-0229, FDN-097) a default space is stored for one OAuth grant. When the person connects the same agent again (a new Allow for the same `client_id` of the same account), the earlier grants are ended (`replace`, `packages/core/src/capabilities.ts` near line 4309) and the new grant starts with no default, silently. After this task the new grant has the default of the grant it replaces.

## Scope
1. **Carry over.** When a new Allow ends earlier grants of the same client of the same account and makes the new grant, the default space of the replaced grant becomes the default of the new grant, and the rows of the replaced grants are removed (T-0229 review note S-7, the part about replaced grants). If several replaced grants hold a default, take the one set last (`set_at`). Find where the new grant's id is first known (`workers/api/src/oauth.ts`, the Allow path) and do it there through a capability or store method, not in the adapter's own SQL (AP-009). If the new grant's id cannot be known at Allow time without changing the OAuth library's storage, stop and report what is possible before building.
2. **No new rights.** The carried row is only a row: the publish re-checks the role as today, and a default that can no longer be used refuses the publish as today. Carrying over does not check or change membership.
3. **Only a replace.** A first Allow of a client, an Allow of a different client, another account's Allow of the same client, and a grant that the person revoked on the Access screen (its row is already deleted) all start with no default, as today. A key is not touched.
4. **Order.** If the carry fails, the Allow still succeeds and the new grant has no default (as today); a failure must never leave a default on a grant that is not the replacing one. Say in the result what happens when the Allow is made but the grant is never used.
5. **`listDefaultSpaces`** (`workers/api/src/store.ts`, `LIMIT 100` with no order): leave as is unless the carry needs it; note it if not changed.
6. **Docs.** `workers/api/README.md`: one or two sentences where the default space and the Allow are described. No change to the words agents read (`look.ts`): the instructions have 3 characters of room.
7. **Tests** (workers project, next to T-0229's `default-space.test.ts` or the Allow tests): a reconnect keeps the default and a publish with no `space` through the new grant lands in that space; the old grant's row is gone; a first Allow, a different client and another account get none; a default carried to a space the person has since left refuses the publish as an unusable default. No browser test, no smoke step.
- Out of scope: carrying a default between different clients, keys, a default per account, any change to the Access screen.

## Threat model
- A different agent inheriting a default: the carry is keyed by the same account and the same `client_id` that the Allow rule already uses to pick the grants it ends; nothing else matches.
- A client that only claims another's `client_id`: the Allow rule and the library decide which client this is, as today; this task adds no new way to name a client.
- Pages landing where the person did not intend: the person set this default for this agent and did not clear it; the publish answer still names the space; an unusable default still refuses. A held session (FDN-096) can make an Allow: say in the result whether a held session's Allow carries a default, and if it does, whether that lets a held session point anything anywhere it could not before (it must not set a new space, only keep the one the person set).
- Stale rows: rows of replaced grants are removed; a row never grants a role.
- Oracle: no answer changes for a caller who is not a Contributor or Admin of a space.

## Binding rules
No `setTimeout` or `setInterval` in product code. No new migration unless truly needed (then add-only, and say why). Do not weaken or delete an existing test; list any assertion you had to change with the reason. Do not roll back past T-0209. Do not touch governance files.

## Acceptance criteria
- Each rule in Scope 1 to 4 holds and is shown by a test that fails without the change.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers`, and alone `npx vitest run --project smoke` pass.
- README matches behaviour.

## Budget / stopping condition
Small: one store method or statement, its call in the Allow path, tests, README. Stop and report if the grant id is not known at Allow time, or if a rule here cannot hold.

Review rounds: 0
