---
task: T-0065
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8dc4100d48b1b021a1d7060abab60736dcbad448
verdict: pass-with-notes
---

## Round 1 (2026-12-13), at 8dc4100d48b1b021a1d7060abab60736dcbad448

Scope: `git diff origin/main..HEAD` (base 5edc0bb, 17 files), with risk class `boundary`. I read the contract before `result.md`, then probed the code adversarially in workerd and re-ran every suite.

**No blocking issues.** All three boundaries hold for every state that the current code, or the code of T-0062 and later, can produce:
- **Take-down:** a refused take-down leaves the page unserved. The founder's take-down takes force in any order and cannot be undone by the owner over HTTP, MCP or the app.
- **Publish keys:** nothing in the change touches them.
- **What the public viewer serves:** unchanged. Every version still serves its own bytes after every race I tried.

One take-down edge case exists only on older data (see Suggestions, item 1). It does not block, but I recommend the one-line fix before more people get keys.

## Acceptance criteria

1. **Pass.** `revise.test.ts` "keeps one file per version when several updates on the same base are sent at once" sends 8 updates at once. The answers are `[201, 409 x7]`. The R2 files equal the files named by the version and image rows (2 files), and the page serves the winner's bytes. `limits.test.ts` "are never passed by racing updates…" does the same at the storage limit.
2. **Pass.** `limits.test.ts` "leave no file behind when the write itself is refused after the file was written (storage, then daily)" skips the early `breach` check, so the file is written and `addVersion` refuses. Every row and every R2 object stays as it was. The plain refusals were already covered by the existing tests, which compare all blobs.
3. **Pass.** An owner's take-down after the founder's is now refused (409, no row written). Two tests cover the refusal of the owner's put-back:
   - `limits.test.ts` "is refused with the founder's own answer…" checks the founder's number, a later owner row (written directly, as older data may hold it) and a made-up number. Each gets `409 taken_down_by_founder`, with the same body over MCP.
   - `my-pages.test.ts` checks that the app redirects to `?done=founder`, chosen by the error code (`workers/api/src/app.ts:229`). The app no longer matches the message text.
4. **Pass.** `takedown.test.ts` "refuses a take-down of a page that is already down…" covers the following:
   - HTTP and MCP refuse it the same way, and no row is added.
   - The founder can take down a page that its owner took down, and the owner cannot put that back.
   - The founder's second take-down of the same page is refused.
   - After a put-back, the page can be taken down again.
5. **Pass.** All suites, `deploy-guard`, `infra-guard` and `tsc` pass. I read each changed existing test (see the next section): none is weakened.

## Changed existing tests

- **`revise.test.ts`:** the file count after a race goes from 3 to 2. This is the contract's intended change. The overlapping-retry test gains assertions (2 files, the bytes shown).
- **`limits.test.ts`:**
  - The `STORAGE` regex now matches the account's own limit in bytes. The test sets 216 bytes, and the old message wrongly said "100 MB".
  - The "taking the page down again" test now asserts that the owner's take-down is refused (409, no row). It then writes the owner's later row directly, and every following assertion is unchanged. This is stronger, not weaker.
- **`takedown.test.ts`:** multiple take-down rows are now created by a put-back in between, or by a direct row (`legacyTakeDown`).
  - The tests that check a receipt is the request's own still get A's number from the real `RETURNING id` while B's row lands between the write and the answer. The held store now signals when its row is written, so the ordering is deterministic.
  - "Gives each of many simultaneous take-downs its own number" is replaced by "exactly one writes". The old property no longer holds by design.
- **`cleanup.test.ts`, `rollback.test.ts`:** the extra rows (2 and 3 per page) are written directly after the first take-down. The cascade and old-code checks are unchanged.
- **`workers/view/test/view.test.mjs`:** the second MCP take-down is now asserted to be refused. The page is put back, and the rest of the test follows. The log list gains the one `put_back 200` that was added. Refused calls were never logged, so the list is still exact.
- **`scripts/agent-artifact` wording (outside the contract's scope):** the change is acceptable and accurate.
  - A 409 is a 4xx, so `refusal` gives exit 1, as the help now says.
  - The old advice for an unknown take-down ("take the page down again and use the new number") would now be refused. Leaving it unchanged would have been wrong.
  - The test's matched sentence appears verbatim in the script (`scripts/agent-artifact:263`).

## Threat model, as probed

My probes ran in workerd, from a temporary `workers/api/test/zz-probe.test.ts` that I removed afterwards. All passed unless noted.

- **File removal never touches a named file.** `putFile` names each file `v<n>-<randomUUID>.html`, so no two requests share a key. A restore writes no file (`written === null`), so it removes nothing. Removal runs only after `addVersion` returned a definite `false` or a limit name. In that batch, the `INSERT` of the version and the `UPDATE` of the artifact both depend on `current_version = base`, and the batch is one transaction, so no row can name the key. `removeUnusedFile` still re-checks `versions` and `images` before it deletes. Because no other request can write a row with this key, there is no race between that check and the delete.
  - **P1:** 8 updates with identical bytes from the same key at once (retries) all answer 201 (deduplicated). The files equal the named files, and every version reads with 200.
  - **P2:** 4 rounds of 6 racers (two identical updates, a different update, a restore of v1, a restore of the current version, a stale base). Afterwards the files equal the named files, every version reads, and the viewer serves the current version's bytes.
  - **P3:** `addVersion` writes and then throws (unknown outcome). The file is kept and served. A retry answers 201 and removes only its own new file.
  - **P4:** `addVersion` throws without writing. The file is kept as an orphan, as `result.md` and the README say.
  - The author's test "never removes a file a version names" covers two restores at once, and a direct `removeUnusedFile` call on a named key.
- **Take-down semantics.**
  - **P5:** I ran 5 rounds of 8 concurrent take-downs, alternating between the founder and the owner. Each round ended with exactly one open founder row and the page down. The owner's put-back with every row number gave `taken_down_by_founder` over HTTP and MCP. A later take-down by the owner gave 409.
  - **P7:**
    - The founder can take down a suspended account's page. Suspension does not revoke links, so the condition passes.
    - Owner down, then founder down, then the founder's put-back: the page is live, and the owner can take it down again.
    - The owner cannot put back the founder's take-down at any point.
  - **Smoke compatibility:** `scripts/smoke` takes down a fresh page (line 710), puts it back (725), and later takes it down again (944) and puts it back (959). Each take-down meets a live page, so the expected 201s hold. No other caller in `scripts/` or `.opencode/` takes a page down twice.
- **The new code `taken_down_by_founder`.** It is returned only after `actableState` succeeds, so a non-owner never sees it.
  - **P6:** another account's key, a house key and `e2e` all get `404 not_found` on the founder's take-down of a person's page. They get it for both put-back and take-down, over HTTP and MCP. The take-down body equals the one for an unknown id.
  - HTTP maps the code to 409. MCP returns the same object (tested by the author and by my P5).
- **Rules.**
  - The diff adds no `setTimeout` or `setInterval` in product code, and no `\u` or `\x` escapes.
  - No migration was added.
  - Authorization stays in `packages/core`. The store's `byFounder` condition follows the pattern `putBack` already used since T-0062, and the core decides who is the founder.

## Mutation checks (each switched off, then restored from a copy; `git status` clean afterwards)

| Mutation | Result |
| --- | --- |
| `removeUnusedFile` never deletes (`store.ts:337`) | 7 tests fail in `revise.test.ts` and `limits.test.ts`, including "keeps one file per version…" and "leave no file behind…" |
| `removeUnusedFile` deletes without the row check | 1 test fails: "never removes a file a version names…" |
| `takeDown` condition replaced by `WHERE ?4 = ?4` (always write) | 4 tests fail: "exactly one of many simultaneous take-downs", "refuses a take-down of a page that is already down…", the my-pages "older data" test, and the limits "taking the page down again" test |
| `putBackArtifact` never gives `taken_down_by_founder` | 4 tests fail in `limits.test.ts` and `my-pages.test.ts` |

## Commands (at 8dc4100)

- `scripts/deploy-guard && scripts/infra-guard`: ok (2 configs), ok
- `shellcheck scripts/*`: exit 0
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: 19 files, 654/654
- `npx vitest run --project smoke`: 60/60
- `npx vitest run --project view`: 11 files, 397/397
- `npm run test:browser`: 9 files, 77/77
- `bash scripts/agent-artifact.test.sh`: "823 passed, 700 failed" both at HEAD and at a separate detached worktree of origin/main (5edc0bb, under `$TMPDIR/spectral-plane/T-0065/`, then removed with `git worktree remove`). The failures match except for the script path, and 11 take-down failures appear in each. The cause is the sandbox ("rm: command not found" on the test PATH). The author's claim is confirmed.
- Probes P1 to P8 and the four mutations above
- `scripts/work-check lint`: run after writing this file

## Suggestions (non-blocking)

1. **The founder's take-down on older data where a founder row is open but the page is live.** `store.takeDown` (`workers/api/src/store.ts:441-443`) writes the founder's row only if no founder take-down is open, and it does not look at the links. Probe P8 built that state as T-0061's code could leave it: the founder takes down a house page, another take-down follows, and that one is put back (no founder sweep then). The page was public, and the founder's new take-down answered `409 "this page is already taken down"`.
   - **Not reachable now:** since T-0062, no put-back leaves a founder row open while a link is live, so only data from the T-0061 window can hold this state.
   - **Ways around it:** a house key's take-down works, because a link is live. The founder can put back the latest number, which sweeps its own rows, and then take the page down.
   - **Fix:** make the founder branch `NOT EXISTS (open founder row) OR EXISTS (live link)`.
   - **Check production before merge:** `SELECT DISTINCT f.artifact_id FROM takedowns f JOIN links l ON l.artifact_id = f.artifact_id WHERE f.created_by = 'founder' AND f.undone_at IS NULL AND l.revoked_at IS NULL` should return nothing.
2. **The unknown-outcome hint in `agent-artifact`.** It says what to do when the latest take-down is "yours" or the page is up. It does not say what to do when the page is down by someone else's take-down. The reasonable action is to do nothing.
3. **Concurrent receipts.** The receipt tests now write B's row directly. That is the only way to get two open rows today, and A's number still comes from the real `RETURNING id`. If a future change allows several take-downs again, restore a concurrent API-level version of this test.
4. **Other limit messages.** The pages and daily-limit messages still name the defaults. The author documents this and proposes a fix.
5. **Old orphans in production.** `result.md` describes how to find them: list R2 under `artifacts/` and compare it with `versions` and `images` `r2_key`. Nothing was deleted, as the contract required.
