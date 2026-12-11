---
task: T-0044
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 735876830bc07273d1a0b036a3d6abab07fd9e32
verdict: pass-with-notes
---

## Criteria

I reviewed head `c59319bb52a7f6adc10a32fd7c6582c7438e31a4` (`git rev-parse HEAD`). `git status --short` was empty. I diffed against `origin/main` after `git fetch origin main`: 20 files, +1079/−13. I read the contract before `result.md`, and I read R-0007 §4.1 to §4.3, §5.4, §9 and §11 "Task S1".

Commands run in the worktree (all passed):

```
npm run check                        -> tsc: no errors (exit 0)
npx vitest run --project workers     -> 11 files, 471 tests passed
npx vitest run --project view        -> 9 files, 376 tests passed
npx vitest run --project smoke       -> 1 file, 31 tests passed
bash -n scripts/smoke                -> ok
```

I also ran my own workerd test in a scratch copy, `/tmp/spectral-plane/T-0044/review/workers/api/test/zz-review.test.ts`. Its results are quoted below as "scratch".

1. **Create, read, change and remove a slot over HTTP and MCP, with the same answers: met.** In `workers/api/test/state.test.ts`, the helper `both()` sends every change over HTTP and then over MCP and checks `structuredContent` against the HTTP body. The test "creates, reads back, changes and removes a slot…" does all four operations and compares the reads (`read_state` against `POST …/state/read`). Both adapters call the same functions: `changeState` (`workers/api/src/state.ts`) and `readState`. See `http.ts` (the `/state(\/read)?` route) and `mcp.ts` (`set_state` and `read_state`). The scratch test confirms that the path's `artifactId` wins over one named in the body: a body naming page `b`, sent to page `a`, wrote to `a`, and `b` had 0 slots.
2. **`conflict` from an old `baseSeq`, and a safe repeat: met.** The store's batch (`workers/api/src/store.ts`, `changeSlot`) inserts the change only when `slotSeq = baseSeq`. The test "refuses a change from an old baseSeq" checks that the stored rows are equal before and after, for bases 0, 1, 3 and 99, and for a removal. The test "answers the same change sent again…" sends the change over HTTP twice and over MCP once, and finds 1 change row. Scratch: a repeat of `{x:2}` with an old base, and with base 0, returned `200 … seq 2`, and no row was added.
3. **Limits, with the same error over both adapters: met.** A value over 2,048 bytes and a 101st slot both get `too_large` (413). A bad name gets `invalid_request` (400). The same test refuses nine bad names, six bad `baseSeq` values and a missing `value`, each over both adapters, and requires equal answers. The 2,048-byte boundary and multibyte values are tested. The history cap is enforced in the same batch (`DELETE FROM state_changes WHERE … seq <= newest - ?2`). The test "keeps the last 1,000 changes" makes 1,005 changes and finds 1,000 rows, with seq 6 to 1005.
4. **Who reaches a page's state: met.** Both capabilities authorize in the core (AP-009):
   - `setState` uses `actableState`, the same helper that `takeDownArtifact`, `putBackArtifact` and `addPreviewImage` use (`packages/core/src/capabilities.ts:338-342`).
   - `readState` calls `mayActOn(ctx.principal, state.createdBy)` directly (`capabilities.ts`, in `readState`).
   - Both apply the rule of revising, `(label === "e2e") === (createdBy === "e2e")` (`capabilities.ts:115`).
   - `read` has no flag and is authorized exactly like `set`.

   Every way across that rule gets the single answer `404 no such artifact`: `e2e` on another key's page, and `agent:test` or `agent:other` on an `e2e` page. That holds for set (an existing slot and a new one), for read, and over both adapters, and the rows are unchanged ("lets any key but e2e reach…"). Scratch evidence:
   - With `Origin: https://speck.page`, `Sec-Fetch-Site: cross-site` or `Sec-Fetch-Site: none`, all four entry points (HTTP set, HTTP read, MCP `set_state`, MCP `read_state`) answered `unauthorized` "a valid publish key is required" (401 over HTTP; `isError` over MCP). 0 change rows were written. This holds because both adapters build the context with `context()`, which drops the principal on those headers (`workers/api/src/context.ts:16`).
   - With no key, or with a bad key, the answer is 401, and PostHog is not asked (author's test).
5. **Flag off writes nothing, and deleting a page's row deletes its state: met.**
   - `changeState` asks `spectral-state` after the key and before the core, in the same way as `revise.ts`. I compared the two files.
   - The author's tests cover flag off, flag missing and a PostHog 500. In each case the rows are equal before and after, and reading still works.
   - Scratch: with the flag off, my own page, an `e2e` page, a page that does not exist, and a bad name all got exactly `404 "page state is switched off right now"`, over both adapters. So the flag-off answer does not reveal whether a page exists. A keyless caller still gets 401 first. No rows were added.
   - The migration declares `ON DELETE CASCADE` on both tables (`workers/api/migrations/0005_state.sql`). The test "deleting a page deletes its state" deletes the `artifacts` row and finds that both tables lost that page's rows only. The nightly clean-up deletes the `artifacts` row (`workers/api/src/cleanup.ts:25`), so it removes state as well.

**Take-down (R-0007 §5.4)**, scratch, on an `e2e` page:
- After a take-down, the `e2e` key still read state (200) and changed it (200, seq 2).
- `agent:other` got `404 no such artifact`.
- After put-back, the state read `a = 2`.

This matches §5.4: state is kept while a page is down, and agents can still read it. Revising a page (201) left its slot in place (scratch).

**CI:** for this head there is one check run, `work-check (ubuntu-latest)`, which started at 13:58:31Z. Steps 1 to 15 had `success`, including Shellcheck, Types and lint, Tests and Browser tests. Step 16, "Tests of the scripts that changed", started at 14:00:26Z. It was still `in_progress` at 14:15:29Z, past the job's `timeout-minutes: 15` (`.github/workflows/work-check.yml:24`). This step waits for the background run of `scripts/test-scripts`, which includes `scripts/agent-artifact.test.sh`. The previous pull request that changed that test (#65) took about 7 minutes for the whole job. This points to the script suite hanging or running far slower on the runner, which is also what the author saw locally with a workaround. Its log is not available until the job ends. **Merging needs this check green.** If it times out, the new `state` section of `scripts/agent-artifact.test.sh` (or the script) must be fixed before merge. I could not run that suite here.

## Adversarial checks

not applicable

## Alignment

- **AP-009:** validation and authorization happen only in `setState` and `readState`. The adapters only parse input and map the `Result`. `state.ts` wraps the write path in the flag, as `revise.ts` does.
- **AP-003:** the work follows the existing patterns: the `revise` flag wrapper, the `not_found` answer for a page the caller may not reach, a `baseSeq` conflict modelled on `baseVersion`, and a safe repeat. The flag-off message follows the existing form.
- **AP-014:** the work uses D1 only. Each change is one `batch()`, as §4.3 requires.
- **R-0007 §4.2 shapes:** the routes, tools, bodies and success bodies match the design.
- **R-0007 §9:** the flag is asked after the key. Reading, authorization, validation and the limits have no flag.
- **The design's "removal" rule:** removal is `value: null` with `baseSeq`.
- **Out of scope, as the contract says:** `workers/view/src` was not touched, and there is no guest path.
- **Docs:** `workers/api/README.md` ("Page state", the flag paragraph, the smoke paragraph and the script lines) is accurate against the code, with one exception: the "same OFF rule as updates" wording in the smoke paragraph (see Suggestions). The one new step in `infra/MANUAL.md`'s erasing procedure is correct.
- **`scripts/agent-artifact`:** key handling is unchanged. The key comes from `load_key` and is passed to curl on stdin. Nothing new goes into argv or the environment from the key. `change_state` refuses arguments that contain the key, and `show_state` refuses to print an answer that resembles the key.

## Blocking issues

None in the feature: every criterion holds when it is used over HTTP and MCP, and the three boundaries hold.

**A precondition for merging, outside this verdict:** CI for this head had not finished. The step that runs the script tests was still running after the job's 15-minute timeout (see Criteria, "CI"). Do not merge until `work-check` is green for this head.

## Suggestions

- **Smoke: later state steps are not retried when the flag is off.** Later revise steps are retried: `revise over_http "revise: conflict"`, `scripts/smoke:629`. The state steps change, conflict, repeat and remove are not: they call `state_set` directly (`scripts/smoke`, after line 770). So a PostHog blip in the middle of a run fails the smoke and rolls back a healthy deploy. The README's "the same `OFF` rule as updates" overstates the match. The fix is to wrap those steps in `revise`.
- **`scripts/agent-artifact state ID remove KEY --base N` on a page that has never had a change.** The API answers `200 {…, "seq": 0}` (`store.ts`, the `unchanged` path returns the page's newest seq, which is 0). The script requires `seq >= 1` (`is_receipt` and jq `. >= 1` in `change_state`), so it reports "outcome is unknown" for a removal that actually succeeded.
- **Choice #3 lets a mistyped slot name on removal succeed silently.** Example from the scratch test: `typo` with `baseSeq 7` gave `200 seq 1`. This is acceptable at this stage. The tool description could say that removing a missing slot succeeds.
- **The smoke-test case "a state read that forgets a change"** rewrites the first `"seq":3` in the body, which is the top-level `seq`, not a change. The smoke still fails at the right step (`state: read after`), but the case's name is slightly misleading.
- **The value is compared as stored JSON text, so object member order matters (choice #4).** Scratch: `{p:1,q:2}` then `{q:2,p:1}` with base 0 got `conflict`. This is documented in `result.md` but not in the README or the tool description. It is worth one line in the README.

## Round 2 (fix commit 10323cf)

Scope: only `git show 10323cf` (parent `c59319b`, which round 1 reviewed). It changes two files: `scripts/agent-artifact` (1 line) and `scripts/agent-artifact.test.sh` (2 lines).

**1. The state value is now validated on stdin** (`scripts/agent-artifact:149-150`): `printf '%s' "$svalue" | jq -s 'length == 1'`, which replaces `jq -n --argjson value "$svalue"`. `printf` is a shell builtin, so a value that holds the key no longer reaches a child's argv before the key check at line 547. After that check, the value still goes to jq with `--argjson` (line 549), but by then it is known to be free of the key. I compared the old and new checks on jq 1.7 with 22 inputs. They agree on every input. Both accept: an object, an array, a string, an integer, `-1.5e3`, `true`, `false`, `null`, a value with surrounding spaces, a value with a trailing newline, a 24-digit integer, and `nan`/`NaN`. Both reject: an empty value, a value of only spaces, `not json`, `1 2`, `{}{}`, `{"a":`, `"x"y`, `[1,]` and `1 // c`. Normal use is unchanged. Accepting `nan` was already true before this commit, and a person or agent does not send it.

**2. The fake API error now escapes its quotes.** `api_error` builds the JSON with `printf '%s'`, so the unescaped `"wish.1"` made the stub body invalid. The expected output still asserts the API's own message, with plain quotes, so nothing is weakened.

**3. The bad-answer loop now asserts the prefix "the API answered HTTP 200 with".** For the `seq: 5.0` case, the script correctly says "with a number that is not a plain integer" (line 564). Every other case says "without a usable answer" (lines 562 and 569). Each case still checks exit 3 (outcome unknown), the HTTP 200 message, and empty stdout. The loop no longer checks which of the two messages each body gets. That is a small loss, and it doesn't hide a wrong outcome. Suggestion: give the `5.0` case its own exact assertion.

Commands run in the worktree at `10323cf`:

```
PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null 2>&1 | tail -3
                                     -> agent-artifact.test: 986 passed, 0 failed (27 s)
shellcheck scripts/agent-artifact scripts/agent-artifact.test.sh
                                     -> no output, exit 0
```

The case "state set: the key as the value" (test lines 745-746) passes. It exits 1 with "contains the publish key".

**Verdict (round 2): pass-with-notes, unchanged.** The commit blocks nothing. The round 1 precondition still applies: `work-check` must be green on CI for this head before merging.

## Round 3 (CI workflow fix)

Scope: only `git diff 10323cf..HEAD -- .github/workflows/work-check.yml` (commits `de25368` and `7358768`; head `735876830bc07273d1a0b036a3d6abab07fd9e32`). I ran stand-in commands in a scratch directory, with each step's body saved as a script file and run with `bash --noprofile --norc -eo pipefail FILE`, as GitHub Actions runs it.

**(a) The start step records the result in both cases.** A stand-in suite that exits 0 wrote status `0`, and one that exits 3 wrote status `3`. The step itself exited 0 both times. The old form, `(cmd; echo $? >status) &` under `bash -e`, wrote no status file when the stand-in failed. That is the cause of the stall, reproduced.

**(b) The collecting step can't loop forever.** I extracted its body from the workflow and changed only the limit from 480 to 3. Status `0` gave exit 0, status `3` gave exit 3, and no status file gave exit 1 after about 3 s. The log is printed first in all three cases, and with no status the process list follows it. An empty status file, which needs a read between file creation and the write, gives `exit ""`, which is exit 2. That still fails. The limit is 480 s inside the job's 15-minute `timeout-minutes`.

**(c) `env --default-signal=INT` is valid.** `env --version` says GNU coreutils 9.4, the version on ubuntu-24.04. `env --help` lists `--default-signal[=SIG]`. When the parent ignores INT (`trap '' INT`), a child shows `SigIgn: …0002`. Run through `env --default-signal=INT`, it shows `SigIgn: 0`. Only INT's handling changes. The arguments, environment, stdout/stderr redirection and exit status pass through unchanged. I didn't reproduce the runner's ignored INT here (a background job here doesn't ignore it), so the fix for the two INT tests is shown by the mechanism, not by a runner run.

**(d) The YAML parses.** `ruby -ryaml -e 'YAML.parse_stream(File.read(ARGV[0]))' .github/workflows/work-check.yml` exits 0.

**(e) No check is weaker.** A failing suite now makes the job fail with the suite's own status. Before this fix it hung until the job's time limit. A hung suite fails with exit 1. The `if: always() && steps.scripts.conclusion == 'success'` condition is unchanged.

Suggestion, not blocking: write the status to a temporary name and `mv` it into place, so the collecting step never reads an empty file. Today that case fails safely.

**Verdict (round 3): pass-with-notes, unchanged.** Nothing blocks. The precondition still applies: `work-check` must be green on CI for this head (it shows the two INT tests passing on the runner) before merging.
