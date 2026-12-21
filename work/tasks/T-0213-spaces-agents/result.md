---
id: T-0213
status: in-review
---

# T-0213 result: agents publish into a space and see the spaces of their person

## What I built

- `publishArtifact` (MCP `publish_artifact`, `POST /v1/artifacts`) takes an optional `space`. It goes through `spaceAccess(..., "edit")`, which uses `roleOf`, so only a Contributor or Admin passes. The page is owned by the space and is restricted. The write is counted against the space (`writeGuard` with the space as owner, and the space's words in `limitRefusal`). Without `space` nothing changes.
- The write re-checks the role in its own statement. `NewArtifact.intoSpaceBy` makes `ArtifactStore.create` (D1) add `spaceWriterSql` to the `INSERT … WHERE`: a live person (not suspended, not absorbed) with a Contributor or Admin row in a real space (its id is no account's), and a Contributor only while the space's creator is not suspended. If it fails, `create` returns `"no_space"`, the R2 file is deleted and the capability answers the unknown-space answer. The same is passed by `copyTemplate` (T-0210's route), where it only narrows a race.
- `listArtifacts` takes `space` (HTTP `?space=`, MCP field). It needs `view` by the rule. A Viewer and a Contributor list only shown pages (new `shownOnly` on `ArtifactStore.list`, using `SHOWN`), an Admin lists all. In a space's list `createdBy` goes through `seenLabel`, so another member's `user:<id>` becomes `person:<key>` (see "found" below).
- `whoami` gains `spaces: [{id, name, role}]` (from `listSpaces`, so it never shows a space whose creator is suspended to a non-Admin), for a person's key or connector.
- Adapters: `http.ts` passes `space` on the list; `mcp.ts` advertises `space` on `publish_artifact` and `list_artifacts` and explains it in the tool descriptions and in `whoami`'s. `workers/api/README.md` has a new bullet "Agents in a space (T-0213)" plus the route table rows.
- No tool or route was added for inviting, moving, visibility or making a space (a test lists the tools).
- `scripts/smoke`: one step (the e2e key names an unknown `space`: `404` "no such space", byte for byte; its page count does not change), with its line in the passing case of `smoke.test.mjs`. I added no failing-case row (its conditions are exact comparisons).
- No migration.

## Scope item 2: what already held, tool by tool

I wrote the tests first (`spaces-agents.test.ts`, "the tools an agent uses on a page of a space, by role"), over HTTP and MCP, for Viewer, Contributor, Admin, a member of another space and a person in no space, with refusals compared byte for byte to the answer for a page id that does not exist (same op, same caller). Result: **every tool already held; I changed nothing in them.**

| Tool | Viewer | Contributor | Admin | Non-member | Found |
| --- | --- | --- | --- | --- | --- |
| `get_artifact` (and `show_page`, `preview_page`) | reads | reads | reads | unknown | held |
| `read_artifact` | reads | reads | reads | unknown | held |
| `list_comments`, `add_comment` | yes | yes | yes | unknown | held |
| `set_comment_resolved` | refused | yes | yes | unknown | held |
| `read_state`, `wait_for_state` | yes | yes | yes | unknown | held |
| `set_state` | refused | yes | yes | unknown | held |
| `revise_artifact` | refused | yes | yes | unknown | held |
| `add_image`, `add_preview_image` | refused | yes | yes | unknown | held |
| `take_down_artifact`, `put_back_artifact` | refused | refused | yes | unknown | held; an Admin cannot put back a founder take-down (`taken_down_by_founder`) |

On an archived page a Viewer and a Contributor get the unknown answer on every op (B1), an Admin still manages it. `space-roles.test.ts` (T-0209) already covered most of this; mine adds `show_page`, `add_preview_image`, `wait_for_state` and pages made by an agent into a space.

What did not hold, and I changed: only in the new surface. A list of a space's pages would have shown other members' `user:<account id>` in `createdBy` (my account-id scan in the test caught it); fixed with `seenLabel`. `get_artifact`, comments and state already masked other members' ids.

## Decisions beyond the contract's words

1. `visibility: "public"` with a `space` is **not refused: it yields a restricted page** (criterion 3's words and the threat model's "restricted even when the call asks for public"). Without `space` it is still refused as today. The space check comes first, so a stranger asking for public learns nothing.
2. For a space call the unknown-space answer comes after the title and html are judged and before visibility is. Bad html is `invalid_request` for everyone, so nothing about membership leaks.
3. A caller with no person (house key, `founder`, `e2e`) naming a `space` gets the unknown-space answer. `space` on `list_artifacts` with the founder's `accountId`/`all` is `invalid_request` for the founder key, an unknown route for anyone else. `scope: "shared"` with `space` is `invalid_request`.
4. `whoami.spaces` is **left out when the person has no space** (not `[]`), because existing tests (`profiles.test.ts` and others) assert the exact answer, and "the existing suite passes unchanged". Role words are `viewer`/`contributor`/`admin`, as `MySpace`. Order is by lower-case name, as `listMySpaces`.
5. `copyTemplate` also passes `intoSpaceBy` (see above). It is a small change in T-0210 code, not asked for.
6. Writes other than the create (revise, state, picture, take-down) read the role at each call as for grants today, but their statements do not re-check the space role (the contract allows "in or with the writing statement"; a removal between the read and the write of one of these is the same window grants have). Only the publish re-checks, because only it creates a page owned by a space.
7. A Contributor's publish while the space's creator is suspended is refused (the page would not be shown), matching `roleOf`; an Admin's is allowed (manage).
8. `ArtifactStore.list` placeholders: `shownOnly` is `?7`, words moved to `?8…`.

## Acceptance criteria

1. Contributor's key, HTTP and MCP: owned by the space, restricted, counted against the space, not against the person; revised, read; listed with `space` and not without; `whoami.spaces`. `spaces-agents.test.ts` "publishing into a space with a Contributor's key" (3 tests): pass.
2. Role table, both adapters, Viewer/Contributor/Admin/non-member, refusals byte for byte the unknown answer: "who may publish into a space" and "the tools an agent uses…" (5 tests): pass.
3. Public yields restricted; a space at its limit refuses, the person's count unchanged, in both directions (the person's own limit does not stop a space publish and the space's does): pass.
4. Removing the membership row ends access at the next call, for publish, list, whoami and 8 routes plus MCP revise; also demotion, a revoked key, a suspended person, and the store's own re-check (`create` with a removed, Viewer, stranger, account-id, suspended-creator and suspended-person case: refused, nothing stored, no R2 file left): pass.
5. Commands, in `/home/user/spectral-plane/.worktrees/T-0213`:
   - `npm run check`: pass.
   - `npm run lint:react`: pass.
   - `npm run build:app`: pass.
   - `npx vitest run --project workers`: 64 files, **1630 passed** (was 1605; the new file has 25 tests; the three existing whoami assertions pass unchanged).
   - `npx vitest run --project view`: 444 passed, 1 failed, the known `sdk.test.mjs` "vendored files are byte for byte…" (worktree environment).
   - `npx vitest run --project smoke`: 55 passed.
   - `scripts/deploy-guard`: ok (2 wrangler configs).
   - Edits to existing tests: only `smoke.test.mjs` (one expected line).

## Not done, not verified

- Not run: `npm run test:browser` (no screen changed), the other `scripts/*.test.sh`.
- Concurrency of a role removal against a publish in production D1 is not exercised (Miniflare serializes batches); the check is one `INSERT … SELECT … WHERE` in the batch.
- The Browser Run stand-in is untouched: a restricted space page gets no public link and no screenshot call.
- An agent connector (OAuth) path was not tested separately: `whoami`/publish read `principal.account`, which a token gives as for a key.
- The app's Pages screen and `listMyPages` are untouched; a page an agent makes in a space shows there as any space page.
