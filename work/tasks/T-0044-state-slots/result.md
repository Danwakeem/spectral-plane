---
task: T-0044
author: worker
---

## Summary

An agent with a publish key can create, read, change and remove small named slots of state on a page it may revise (R-0007 §4 and Task S1). Pages and guests get nothing yet.

- **Core** (`packages/core`): `setState` and `readState`. They are the only place that validates and authorizes. Authorization is the rule of revising (`mayActOn`): `e2e` reaches only pages `e2e` made, and no other key reaches those. Store interface: `changeSlot`, `readSlots`.
- **Store** (`workers/api/src/store.ts`): one D1 `batch()` per change: insert the change only if the slot is still at `baseSeq`, the value differs and the page is under 100 slots (the number comes from the same statement, `MAX(seq) + 1`), then bring the slot in line with the newest change, then delete changes more than 1,000 behind. Migration `0005_state.sql` (add-only): `state_slots`, `state_changes`, both `ON DELETE CASCADE` to `artifacts`.
- **Adapters:** `POST /v1/artifacts/{id}/state` and MCP `set_state`; `POST /v1/artifacts/{id}/state/read` and MCP `read_state`. `set_state` goes through `workers/api/src/state.ts`, which asks the flag `spectral-state` after the key (the pattern of `revise.ts`). `read_state` has no flag.
- **Tooling:** `scripts/agent-artifact state ID [--after N]`, `state ID set KEY --base N JSON`, `state ID remove KEY --base N`. A step in `scripts/smoke`. `infra/MANUAL.md`: one line in the erasing procedure. `workers/api/README.md`: "Page state", the flag, the smoke, the script. `packages/core/src/log-guard.ts` knows the new flag name, so that a flag failure for it is logged like the others.

### Choices the design left open (what a caller sees)

1. **Error for a value over 2,048 bytes and for a 101st slot:** both `too_large` (HTTP 413), different messages. A bad name, a bad `baseSeq` and a missing `value` are `invalid_request` (400). Over both adapters the answers are identical (tests compare them).
2. **`value` must be present.** Leaving it out is `invalid_request`; `null` removes. (An agent that forgets the field must not remove a slot.)
3. **Removing a slot that does not exist succeeds** (`200`, nothing recorded, `seq` is the page's newest number). Without this a repeated removal could not "succeed twice". A removal from a number the slot has since moved on from is `conflict`. Consequence: a typo in a name on removal is not an error.
4. **Same value, any `baseSeq`:** if the slot already holds exactly that value (compared as the JSON text we store, so object member order matters), the answer is `200` with the slot's `seq`, whatever `baseSeq` the repeat names. This is what makes a repeat safe after other changes.
5. **Creating a slot that is gone, or sending `baseSeq > 0` for a slot that does not exist,** is `conflict` with a message that says to send 0. `baseSeq: 0` on a slot that exists with another value is `conflict` too.
6. **`read_state` without `afterSeq` returns `changes: []`.** `afterSeq: 0` returns every change kept (at most 1,000). R-0007 says only that `afterSeq` is optional.
7. **Flag off:** `set_state` answers `404 not_found` "page state is switched off right now" before the core runs, as `revise` does, so a wrong page or a bad value also reads "switched off" while the flag is off. Nothing is written.
8. **No log event** for state calls (the closed set of log events is unchanged); only the flag-failure name was added to the guard.

## Acceptance criteria

| # | Met by |
|---|---|
| 1 | `workers/api/test/state.test.ts`, "creates, reads back, changes and removes a slot, with the same answers over HTTP and MCP": every change is sent over HTTP and then over MCP and the two answers are compared; reads are compared; a second key changes the slot. Every JSON kind round-trips. `scripts/smoke` does the same against production with the flag on for `e2e`. |
| 2 | "refuses a change from an old baseSeq, and changes nothing" (the stored rows are equal before and after) and "answers the same change sent again with success, and records it once" (HTTP twice, then MCP; 1 change row; removals too). Smoke: conflict then repeat then history of three changes. |
| 3 | "refuses a value that is too large, a 101st slot and a bad name…": 2,048 bytes accepted, 2,049 and a 2,048-character multi-byte string refused; the 101st slot refused while changing and removing still work; nine bad names, six bad `baseSeq`, a missing `value`, bad JSON. Each is sent over both adapters and the answers must be equal. |
| 4 | "lets any key but e2e reach the pages of keys but e2e, and e2e only its own": `e2e` on a non-`e2e` page and the reverse get the one `no such artifact` answer for set (existing and new slot) and read, over both adapters, and the rows do not change; another non-`e2e` key works. No key, a bad key and a request with an `Origin` header are 401 and PostHog is not asked. |
| 5 | "writes nothing when it is off / not asked for at all / a PostHog failure, and still reads" (rows equal before and after; reading works); "is asked for the caller's label, after the key". "deleting a page deletes its state": the `artifacts` row is deleted and both tables lose that page's rows and only that page's. |

Also: "keeps the last 1,000 changes, and numbers on" (1,005 changes: 1,000 rows kept, seq 6 to 1,005, the counter goes on).

## How to verify

```
npm run check
npx vitest run --project workers
npx vitest run --project view
npx vitest run --project smoke
bash -n scripts/smoke
shellcheck scripts/agent-artifact scripts/smoke scripts/agent-artifact.test.sh
scripts/work-check lint
```

Results in this session (Node v22.23.5; the repo asks for 26, which only prints an EBADENGINE warning):

- `npm run check`: no errors.
- `--project workers`: 11 files, 471 tests passed (14 new in `state.test.ts`; `api.test.ts` and `rollback.test.ts` updated for the two tools and migration 0005).
- `--project view`: 9 files, 376 passed (no viewer code was touched; run because the view tests apply the API's migrations).
- `--project smoke`: 31 passed, including the new passing run and three new failing cases (a failing change, a conflict that is not refused, a read that loses a change) and the flag-off case.
- `bash -n scripts/smoke`: ok. `shellcheck` on the three scripts: clean.
- Browser suite: not run (nothing a browser sees changed).

### `scripts/agent-artifact.test.sh` could not be run to completion here

In this cloud sandbox the test fails 524 checks **before my change** (735 passed, 524 failed on `origin/main`'s version; its stub scripts report `/usr/bin/env: 'bash': No such file or directory`), and with a workaround that puts `bash` into its stub directory it hangs after reaching no failure. So its new "state" section (about 60 checks: show, `--after`, set, remove, refusal, three unknown outcomes, nine bad answers, eight malformed shows, the key as value, and 19 usage cases) is **not proven by that suite here**. Instead I ran the script itself against a stub `curl` for show, show `--after`, set, remove, a 409, a 500, a wrong key in the answer and bad usage, and compared the output with what the test expects (the exact text for show is the one in the test). That found one real bug (`jq -e` made `set ... null` a usage error), now fixed. CI on Linux with the real runner should run the full file; if it fails, the likely place is the new section, which is straightforward to fix.

## Limitations and follow-ups

- **The production smoke needs `spectral-state` to be on for the `e2e` key** (PostHog distinct id `e2e`), in the first deploy that contains this code, if the state steps are to be checked. The flag must exist (created off by the executive) before then; a flag that PostHog does not return is off. **When it is off:** the first state change is sent again up to 5 times, 3 seconds apart; if it is still answered exactly "page state is switched off right now" the smoke prints `smoke: state: OFF, not checked` and still passes (the deploy is not rolled back). Once the first change has worked, every later state step must pass, like updates. The state steps run on the page the take-down checks proved to be this run's own, and that page and its state are deleted by the nightly clean-up (the `ON DELETE CASCADE`).
- The migration is applied before the code deploys (`deploy.yml`); the code in production never names the new tables, so a rollback of the Worker is safe.
- The smoke's state steps are three extra D1 batches and a few reads: no measurable cost at this stage.
- A value is compared as stored JSON text, so `{"a":1,"b":2}` and `{"b":2,"a":1}` are different values; a repeat of the same call is always the same text.
- The clean-up's explicit `DELETE`s (`workers/api/src/cleanup.ts`) were not changed: the foreign key removes state with the `artifacts` row, which the new test shows for a delete of the same shape.

## Proposals

- `.claude/settings.json` / `opencode.jsonc` (governance files I did not touch): the executive's allow rule for `scripts/agent-artifact` may need `state` to be allowed for the executive only, as for the other subcommands (FDN-024).
- The log-event set is closed; if an operator wants to see state traffic like publishes, `state` would be a new event in `log-guard.ts` (not done; not asked).
