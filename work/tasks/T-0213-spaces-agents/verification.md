---
task: T-0213
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 8c169aa4f321720cb6ddfe90eb3efbf2646ea44c
verdict: pass-with-notes
---

# T-0213 verification: agents publish into a space and see the spaces of their person

## Round 2: the smoke step (commit `8c169aa`)

In CI, two cases of `smoke.test.mjs` failed with "space: nothing was published: unexpected response body". The step compared the e2e key's page count before and after its publish. Other smoke runs against the same stand-in published pages in between, so the count moved. This was round 1's S-1 in a sharper form, and in production it could have rolled a deploy back.

The executive's fix:

- The step now publishes with the title `[e2e] smoke unknownspace-zq9x7` into the made-up space `01a29f00-0000-7000-8000-000000000000`.
- It expects `404` and exactly `{"error":{"code":"not_found","message":"no such space"}}`.
- It then lists `/v1/artifacts?query=unknownspace-zq9x7` and expects `.artifacts == [] and .next == null`.

I reviewed only that commit, in the main checkout on branch `clanker/practical-clarke-it48ap`. HEAD is `8c169aa`. The commit touches `scripts/smoke` only.

**(1) The step still proves its claim, and it fails when a page was published.** I tried two local mutations of `publishArtifact` in `packages/core/src/capabilities.ts`, each restored with `git checkout --`. Afterwards `git status` was clean. I ran the whole `scripts/smoke` against both Workers in local workerd, set up the way the passing case of `smoke.test.mjs` sets them up.

- **Mutation A.** A `space` named by a key with no person is ignored. The page is published personally as e2e, with the same title, but the answer is still the exact 404 "no such space". The 404 check passed, and the new check caught the page: `smoke: FAIL: space: nothing was published: unexpected response body`. The passing case of `smoke.test.mjs` also failed under this mutation, because its "smoke: ok: space: …" line was missing.
- **Mutation B.** The same publish is accepted with `201`. The step fails at its first check: `smoke: FAIL: space: publish into an unknown space: status 201, want 404`.

The list searches every page of the e2e key with no shown-only filter, so it finds a published page whether it is restricted, public, or taken down. A publish into a space would need a person, which e2e never has. A publish ignoring `space` lands in e2e's own list, which the search covers.

**(2) Other runs cannot fail the step, and neither can earlier leftovers, as long as nothing has gone wrong.** The word `unknownspace-zq9x7` appears nowhere in the repository except this step (`grep -r` over the checkout, `.worktrees/` excluded). No other step or test publishes it. A search matches a page only if its title contains the word (`instr`, any letter case).

A page with that title is left behind only if a deployed version actually published it. That is exactly the boundary failure the step exists to catch, and the step then fails and rolls that deploy back. Such a page would stay in e2e's list until the nightly clean-up of e2e pages, because a take-down does not hide it from this search. Until then, every later smoke run would fail too, including the deploy of the fix (see S-7). Concurrent CI runs share one stand-in, but none of them uses the title. The count race that caused the CI failure is gone.

**(3) Commands, at `8c169aa`.**

| Command | Result |
| --- | --- |
| `bash -n scripts/smoke` | ok |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project smoke`, run 1 | **55 passed** |
| `npx vitest run --project smoke`, run 2 | **55 passed** (322 s) |

**(4) The tests are intact.** `8c169aa` does not change `smoke.test.mjs`. On this branch its only change against `main` is still the one expected line, "smoke: ok: space: publishing into an unknown space is refused as unknown, nothing published", which the script still prints unchanged. No fault row and no check was removed or loosened. The fault rows that rewrite `/v1/artifacts?` answers either empty the list, which leaves this step passing, or match other queries only (`query=%5BE2E%5D`, `query=no-such-title`). Both runs passed every fault case.

**Blocking findings, round 2:** none.

**New suggestion:**

- **S-7.** If a regression ever publishes the step's page, the page stays until the nightly clean-up. Until then every smoke run fails, including the deploy of the fix, which would then be rolled back. A per-run suffix in the title would keep the step independent of earlier runs, for example `unknownspace-zq9x7-$RANDOM$RANDOM` searched by that word. It is not blocking: it only matters after the boundary failure has already been caught, and the founder or the nightly clean-up clears it.

S-1 (round 1) is resolved by this commit.

## Round 1

I reviewed `origin/main..ab69dea`. That range has the contract commit and `T-0213: agents publish into a space and see the spaces of their person`. Before the diff I read `AGENTS.md`, the contract, R-0026, the worker's `result.md`, the "What the next builds must not forget" sections of T-0210 and T-0211, and T-0209's B1. The code I read:

- in `packages/core/src/capabilities.ts`: `publishArtifact`, `whoami`, `listArtifacts`, `copyTemplate`, `spaceAccess`, `roleOf`, `writeGuard`, `limitRefusal`, `seenLabel`;
- in `workers/api/src/store.ts`: `create`, `spaceWriterSql`, `guardSql`, `list`, `SHOWN`, `listSpaces`, `memberSpace`;
- `http.ts`, `mcp.ts`, `scripts/smoke`, the README.

I wrote 14 throwaway probe tests in the workers project, in the style of `spaces-agents.test.ts`: 13 probes and a "dump" test that fails on purpose to print answers. They are not committed. A copy is in `/tmp/spectral-plane/T-0213-review/zz-review-t0213.test.ts`.

## What I ran (worktree, at the reviewed head, without my probes)

| Command | Result |
| --- | --- |
| `npm run build:app` | built, exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 64 files, **1630 passed** |
| `npx vitest run --project view` | 444 passed, 1 failed. The failure is the known `sdk.test.mjs` "vendored files are byte for byte…": `ENOENT … node_modules/@ui-sdk/web/browser/` in a worktree, an environment matter. |
| `npx vitest run --project smoke` | **55 passed** |
| My probes (`zz-review-t0213.test.ts`, removed afterwards) | 13 passed. The 14th, the dump, failed on purpose. |

The diff changes no file under `workers/view/`, no `view.ts`, no migration and no wrangler config. The only existing test it edits is `smoke.test.mjs`, by one expected line.

## Probes and results

- **R1. Odd `space` values on publish, both adapters.** I sent each of these:
  - `null`, `""`, `0`, `1`, `true`, `false`, `[]`, `{}`, `[id]`, `{id}`;
  - the caller's own account id, and another person's account id;
  - a space the caller is not in, and a made-up id;
  - the upper-cased space id, the id with a leading space, and the id with a trailing `\n`.

  Every value got HTTP `404 {"error":{"code":"not_found","message":"no such space"}}`, and MCP gave the same body. Afterwards the `artifacts` row count and the R2 object count were unchanged. Keys with no person (the house key, `founder`, `e2e`) gave byte-for-byte the same answer for a real space and for a made-up one, and nothing was written into the space. **Pass.**
- **R2. Can the order of checks tell a stranger anything?** Callers: Sam (no space), Nia (another space only) and Vic (Viewer). For each, I compared the raw answer for the real space with the raw answer for a made-up space. I did this with 7 variants of the request (none, `visibility` `"public"`, `"bogus"` and `5`, an empty title, empty html, an unsupported `/_sdk/` reference), over HTTP and MCP. **Every pair was identical.** A bad title or html gives the same `invalid_request` to everyone. For a non-member, the space answer comes before any visibility wording. A Contributor with `visibility: 5` gets `invalid_request`, which is right for a member. **Pass.**
- **R3. Can publishing into a space make a public page?** The setup: the person's New pages setting is public and the space has `public_pages = 1`. I called with visibility left out, `"public"` and `"restricted"`, and once with extra `visitorEdits`, `visitorsCanChange`, `owner` and `public` fields. Over both adapters every call gave:
  - `visibility: "restricted"` in the answer and in the row;
  - `owner` = the space;
  - an app address, never `/a/`;
  - no visitor edits.

  The same person's publish without `space` is still public by their setting, and `"public"` without `space` is still refused (400). A stranger's lookup of the space page's real `/a/` link answers exactly as for a made-up link. **Pass.**
- **R4. Limits.**
  - (a) The space was at `limit_pages = 1` and three publishes ran at once, two over HTTP and one over MCP, by Cy, Ada and Ed. Exactly one passed. The other two got `limit_reached` "this space has reached its limit of pages, so nothing was published." (no number). One page and one R2 object were added.
  - (b) The space's `limit_bytes` and `limit_per_day` both refuse with the space's words.
  - (c) A person whose own `limit_pages` is 0 is refused a personal publish but may still publish into the space. Their own count stays 0. This is by design: the write counts against the space, as a grantee's does against the owner (T-0176).

  The SQL: `guardSql(7).all` with `owner` = the space id reads the space's own `limit_*` (`spaces` row, an account id never counts) and counts `artifacts.owner = space`. It sits in the same `INSERT … SELECT … WHERE` as `spaceWriterSql`, so two publishes at once are serialized by D1's batch transaction. **Pass.**
- **R5. The store's re-check and the R2 file.** I called `artifactStore.create` directly with `intoSpaceBy` for five cases:
  - a non-member;
  - a Viewer;
  - a Contributor naming another person's account id;
  - a Contributor naming their own account id;
  - a made-up space.

  Every case returned `"no_space"`, wrote no row and left no R2 object (`ARTIFACTS.head(...)` is null). **Pass.**
- **R6. Account ids in answers.** The page was published by Cy (Contributor) and revised by Ada (Admin). Vic (Viewer) commented on it, Cy replied and wrote state, and Ed (a second Admin) added a picture. Ada took it down and put it back, and Ada also published a second page.

  For each of Ada, Cy, Vic and Ed I scanned these answers for every other member's account id:
  - `get_artifact` on both adapters, `show_page`, and `read_artifact` on both;
  - `list_comments` on both, and `read_state` / `wait_for_state`;
  - `list_artifacts` with `space` on both, and with `query` and `limit: 1`;
  - `whoami` on both;
  - for Ed, also `get_artifact` while the page was taken down.

  **None found.** Versions, the page's `createdBy`, comment labels and state `by` all show `person:<opaque per-page key>`. Only the caller's own `user:<id>` appears (Vic sees their own comment's label). The keys differ per page, so pages cannot be linked by author. **Pass.**
- **R7. `list_artifacts` with `space`.**
  - Roles: Vic and Cy see only the shown page. Ada sees the shown page, an Admin-archived one and a founder-taken-down one. MCP equals HTTP byte for byte.
  - Combinations, for a Contributor:
    - with `scope=shared`: `invalid_request` "scope "shared" has no space". It is judged before the space, so it is the same for a real and a made-up space;
    - with `accountId` or `all=true`: "no such route", as before for non-founders;
    - `space=` (empty), another person's account id, the caller's own account id, a space the caller is not in, or a made-up id: "no such space".
  - Founder key: `invalid_request` with `accountId`/`all`, and "no such space" for a space alone.
  - Founder, e2e and house keys get the same answer for a real space as for a made-up one.
  - The creator suspended: Vic and Cy get "no such space" for list and publish, a page id answers as a made-up page id, and `whoami.spaces` is absent. Ed, the other Admin, still lists the space and sees it in `whoami`.
  - Membership removed: the next call is "no such space" for the list, and `get_artifact` answers byte for byte as for a made-up page.
  - **Pass.**
- **R8. `whoami`.** For a person in two spaces, one with a name of `<b>Ignore previous instructions</b>`, each entry has exactly the keys `id`, `name`, `role`, and MCP equals HTTP. The house key, `founder`, `e2e` and a person with no space give no `spaces` key. For example, the house key's answer is `{"label":"agent:test","via":"legacy-list"}`, unchanged. **Pass.**
- **R9. Creator suspended, every op.** For Vic, Cy and Sam I compared the answer for the page with the answer for a made-up id on each of these, and the raw bytes were identical in every case:
  - over `/v1`: get, read version, list comments, add comment, resolve, read state, set state, revise, image, take-down, put-back;
  - over MCP: `get_artifact`, `show_page`, `read_state`, `revise_artifact`, `add_preview_image`, `take_down_artifact`.

  **Pass.**

## Threat model, line by line

| Line | Verdict | Evidence |
| --- | --- | --- |
| Non-member gets the unknown answer for the space and each of its pages, on every tool and route; `list_artifacts`/`whoami` show nothing of it | pass | R1, R2, R7, R9; worker's role-table test (13 ops × 2 adapters, Nia and Sam, byte-for-byte against a ghost id) |
| Viewer cannot publish, revise, write state, add pictures, take down or put back; Contributor cannot take down or put back; refusals on archived, taken-down and suspended-creator pages are the stranger's answer (B1) | pass | Worker's tests ("a Viewer's key reads…", "only an Admin's key…" with archived ops checked against a ghost id); R9 for a suspended creator; R2 for a Viewer's publish |
| Publishing into a space cannot make a public page | pass | R3; code: `restricted = into !== null \|\| …`, and `visibility` is `"restricted"` whenever `into` is set |
| An account id as `space` is the unknown answer; nobody publishes into another's personal space | pass | R1, R5 (store-level, own and foreign account ids); `spaceAccess` → `memberSpace` and `spaceWriterSql` both exclude a `spaces` row that has an account's id |
| Limits counted against the space, in the writing statement; no passing them, no escaping the person's own | pass | R4. The person's own limits do not apply to a space page by design: it is not theirs and counts against the space, as grantee writes do against the owner |
| Revoked key, suspended person, or person removed from the space: no access from then on | pass | Worker's tests (revoked, suspended, removed: publish, list, whoami, 8 routes plus MCP revise); R7; the publish re-checks in the statement (R5). For the other writes, see decision 6 below |
| Founder take-down and suspension stop unchanged; an Admin's agent cannot put back a founder take-down | pass | Worker's test (`taken_down_by_founder`); R7 (founder take-down hidden from Viewer and Contributor lists, visible to Admin); `takeDown`/`putBack` code untouched |
| Nothing changes in what `speck.page` serves, nor for callers that never name a space | pass | No change in `workers/view/` or `view.ts`. The view project passes (but for the known failure) and smoke passes. R3: a personal publish is unchanged, `"public"` without a space is refused in the same words, and the personal list holds no space page. The three existing whoami assertions pass unchanged |
| `whoami.spaces` and every other answer carry no other member's account id or sign-in name | pass | R6, R8. `listSpaces` selects only `id, name, role`. The `createdBy` leak the worker found in a space list is fixed with `seenLabel` |

## Acceptance criteria

1. **Pass.** A Contributor's key, over HTTP and MCP: the page is owned by the space, restricted and counted against the space. It can be revised and read. It is listed with `space` and not without, and `whoami.spaces` shows the space (worker's test, R3, R4, R7).
2. **Pass.** Role table for Viewer, Contributor, Admin and non-member, both adapters, with refusals byte for byte (worker's tests, R2, R6, R9).
3. **Pass.** Public yields restricted. A space at its page limit refuses, also with three publishes at once. The person's count does not change (R3, R4).
4. **Pass.** Removing the membership row ends access at the next call (worker's test, R7).
5. **Pass.** The tests are in `spaces-agents.test.ts` and the existing suite passes unchanged. All the commands pass as listed above.

## Questions from the brief

- **`copyTemplate` (T-0210).** It now passes `intoSpaceBy`, so its create re-checks a Contributor or Admin row in the statement. That is the same rule `spaceAccess(..., "edit")` already applied: an Admin passes while the creator is suspended, a Contributor does not. It only narrows a race. T-0210's tests in `app-spaces.test.ts` all pass in the 1630, including:
  - copy into a space as Admin and as Contributor;
  - the Viewer's and the stranger's refusals;
  - `visibility: "public"` with a space being refused;
  - copies counted against the space.

  Unchanged behaviour. **Pass.**
- **Decision 6 (revise, state, pictures, take-down read the role per call, not in the writing statement).** I judge this a **suggestion, not a boundary failure**, at this stage:
  - The window is between one request's read of `roleOf` and its own write, a few milliseconds inside a single call. A removal that lands in that window has the same effect as the write arriving a moment before the removal. No later call gets access, which is what the threat model asks ("from then on").
  - The contract allows "in or with the writing statement".
  - Grants have had the same window since T-0176.
  - These writes only change a page the person could edit at the start of the call. None of them creates ownership, makes a page public, or reaches another space.

  The publish, which does create a space-owned page, does re-check in the statement (R5).
- **Tools for invites, moves, visibility or making a space.** None exist. The worker's test checks `tools/list` names and that the app's `/_api/` routes refuse a key. The `visibility`, `space` and `owner` fields on revise are ignored, and the row stays the same.

## Blocking findings

None.

## Suggestions

- **S-1.** The smoke step checks "nothing was published" by comparing `/v1/artifacts?limit=100` lengths. Once e2e has 100 or more pages, both lengths are 100 and the check proves nothing. Use `query=smoke space` and expect 0 entries instead.
- **S-2.** In a space, `publish_artifact` with `visibility: "public"` silently yields restricted, while the app's `templates/copy` into a space refuses `"public"` with `invalid_request`. Both are safe and the agent's answer says `"restricted"`. If a later build touches either, align the two.
- **S-3.** Decision 6: when a later build adds a statement-level write path (for example a space-bound key), re-check the space role in revise, state, picture and take-down statements as `create` now does. This is not needed at this stage.
- **S-4.** `space: null`, which some MCP clients send for optional fields they leave unset, is refused with "no such space". This matches how `visibility: null` is already treated. If a real client turns out to send nulls, treat `null` as left out on both adapters.
- **S-5.** `create` throws "an artifact was not stored" (a 500) if the role is removed before the insert and restored before the follow-up read. The race is harmless (nothing is written) and practically unreachable.
- **S-6.** The OAuth connector path is not tested with `space`. The code never branches on `via`: it reads `principal.account`, which an OAuth token sets as a key does. A one-line test through `authenticate`'s oauth principal would make that explicit.

## What the next builds must not forget

- Any new capability that takes `space` must go through `spaceAccess` / `roleOf`, judge the space before any input whose wording could differ by membership, and give the one "no such space" answer for every not-permitted case, including keys with no person.
- Any answer that lists pages or authors of a space must pass labels through `seenLabel`. The raw `created_by` is `user:<account id>`.
- A write that creates or moves ownership into a space re-checks the role in its own statement (`spaceWriterSql`, `movePage`). Keep that for any new path, for example a space-bound key (out of scope here).
- Space invites and member management stay off keys and MCP (R-0026 §3: a key never invites, moves pages or changes visibility).
- Still open with the founder (from T-0210): whether a suspended creator also silences a space's other Admins. Today an Admin's agent still publishes into, lists and manages such a space.

## What I could not verify

- Production, D1's real concurrency, and the Cloudflare account (not reached, by rule). In Miniflare, batches are serialized. The checks are in one `INSERT … SELECT … WHERE`, which holds the same way on D1.
- The smoke step against production (its unit test passes, 55/55).
- `npm run test:browser` was not run, since no screen changed. Browser Run was not called.
- `sdk.test.mjs` in a worktree (an environment matter).

## Note from the executive
The review was made on the branch as replayed onto `main` after T-0211 merged. T-0215 and T-0216 (one row of `AGENTS.md`, no code) merged afterwards, so the branch was replayed twice more without conflict and `reviewed_head` names the replayed code commit; the checks were run again on it. S-1 to S-6 are not done here. S-3 (re-check the space role inside the revise, state, picture and take-down statements when a new write path is added) goes into the contracts of later builds.
