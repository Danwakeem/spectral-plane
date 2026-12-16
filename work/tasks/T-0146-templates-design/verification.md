---
task: T-0146
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: bb24265aa6f6b27ca1c0708eaa89ce0caf93da25
verdict: pass-with-notes
---

# T-0146 verification

Design only, risk `standard`. Two reviews of `docs/research/R-0022-templates.md`:

- **Round 1** reviewed revision 1 at f97297f6b4f17cb570f0ba65556e12b648fe22e1. The verdict was pass-with-notes, with nine suggestions.
- **Round 2** reviewed revision 4 at bb24265. That revision records the founder's decisions of 2026-12-16 (§0). For this round I:
  - read `git diff f97297f..bb24265` and the whole document;
  - compared it with what T-0148 shipped (1ccb80b on main: `workers/api/README.md` "View only by link", `capabilities.ts` `writeState` and `setMyPageVisibility`, `store.ts`, `workers/view/src/index.ts`, `mcp.ts`);
  - checked Build 2 against the core as it is on main.

I changed no tracked file; the only change in the worktree is this file. I ran no test and called no service.

## Criteria

1. **The report exists and covers the seven points, with file references: pass.**
   - §1 covers what a template is, §2 and §3 view only by link and private copies, §4 the board, §5 the boundaries, §6 integrations, and §7 the build order.
   - The founder's decision 4 ("no agent involved") replaced contract point 2 on how an agent learns to run a copy. §0 records this, and §1 offers an optional visible note in the board's HTML instead.
   - I spot-checked these references on the branch: `capabilities.ts:31-32, 36, 335, 338, 341-361, 834, 951, 2635`; `mcp.ts:106-109`; `state-example.ts`; `preview-policy.ts:10-34`; `app.ts:45, 115`; `README.md:218, 383, 385, 387, 388, 466, 467, 697-701`; `R-0020:286`; `wrangler.jsonc:33`; `MANUAL.md:76`. All match. `workers/view/src/index.ts:98` is the status map that T-0148 extended with `refused: 403`.
2. **The first slice names capability, routes, MCP changes, migration and tests, with no cloud resource and no charge: pass.**
   - Build 1 is migration `0023_visitor_edits.sql` and the setting. It shipped as T-0148.
   - Build 2 has `listTemplates` and `copyTemplate`, `GET /_api/templates` and `POST /_api/templates/copy`, no MCP change and no migration. Its tests and its smoke step are named.
   - No build adds a binding, a resource or a charge.
3. **The founder decisions are listed: pass.**
   - §0 quotes the founder for each of decisions 1 to 9.
   - Everything after §0 is marked as a proposal.
   - What is still open is in §8, each item with a proposal. I found nothing presented as a founder decision that the founder did not make.
4. **`scripts/work-check lint` passes: pass.** On bb24265 with this file added: "work-check: 139 task(s) ok", exit 0.

## Folded in from round 1

Each of the nine notes is either folded in or no longer applies:

- `publishArtifact` is not reused (§1).
- "Only a session can ask for public", with the key and New pages case stated (§5).
- The `agent.` prefix, the guide, the `template` field and the `page_templates` table are gone. The founder's decisions replaced them with view only by link and the per-page setting, which T-0148 shipped. Round 1's notes on these (injection through cards, a cascading delete, existing `agent.*` slots, the guide's compatibility) no longer apply.
- Build 1 got a smoke step and its own criteria.
- The report now says outright that Build 2 needs two capabilities and two routes.

## Against what T-0148 shipped

There is no contradiction in substance:

- Off by default for every page.
- 403 `refused`.
- The check runs in the write's own D1 batch.
- The setting is set only through the session route `POST /_api/pages/visibility`, and is cleared when a page is made private.
- `visitorsCanChange` is in the `/s/` read and in the `/_api/pages` objects.
- No checkbox on bulk **Make public…** or on the New pages default.
- The label and the sentence match.

The branch is based before 1ccb80b, so §2 "What exists today" and §7 Build 1 still read as future work. Two details differ from what shipped:

- **Smoke.** §7 Build 1 proposes a standing page whose link is a CI secret, to check "on" in production, and says the step fails if the secret is missing. T-0148 does not check "on" in production (README, "View only by link", Tests).
- **Setting-only request.** T-0148 also accepts `visitorsCanChange` with no `visibility`. That request changes only the setting, and answers `409 conflict` on a private page.

Both are proposals that the shipped task refined, not boundary mistakes. They are corrections for the record (below).

## Build 2 against AP-009 and the public rule

Build 2 can be built as written:

- `copyTemplate` is a session capability with the form token (`personOf(…, true)`), so it never accepts a key. Only a signed-in person in the app can make the copy public, which keeps the rule for public pages.
- The copy is owned by the person's account, so their key can `set_state` it (`mayActOn`: `owner === principal.account`).
- The starting slots are written through `changeSlot`, labelled `user:<account>`.

## Findings

None blocking.

Corrections for the record (non-blocking):

1. **§7 Build 1 (and the open line in §2).** Add one line saying that Build 1 shipped as T-0148 (1ccb80b), with the two differences above: "on" is not checked in production, and the setting-only request form exists.
2. **§8, first item, and Build 2 criterion 2.** The coordinator relays that the founder chose "Browse first, Private disabled for the board". If the founder said so, quote it in §0 and drop the hedge "or enabled, if the founder chooses to build Build 3 first". I could not see the founder's words, so I am not asserting it.

## Suggestions for the Build 2 contract

1. **Store change.** The store's `create` (`NewArtifact`) has `visibility` but no `visitor_edits`. Say how the copy gets its setting: either extend `create`, or call `setVisitorEdits` after the create. Either way there is no migration.
2. **Validate in the core.** Per AP-009, `copyTemplate` itself should:
   - refuse `visibility: "restricted"` for a template that needs state (a flag on the template, for example `needsState`), not only show Private disabled in the dialog;
   - refuse `visitorsCanChange: true` with `restricted`, as `setMyPageVisibility` does.
3. **Order of writes.** Say the order: create, then the setting, then the starting slots. A failure part way leaves an ordinary page that the person can take down; state that this is acceptable or say how it is undone.
4. **Limits.** Make "account limits apply as for a publish" (pages, writes a day, storage) a criterion, with an unknown template id answering `not_found`.
5. **Criterion 1.** For "ticked, it accepts" a guest change: the board never writes, so name the test as a direct `POST /s/` in workerd or the view tests, not as a click on the board.
