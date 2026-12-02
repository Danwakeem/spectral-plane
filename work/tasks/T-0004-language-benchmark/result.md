---
task: T-0004
author: architect
---

## Summary

I built a repeatable benchmark for choosing the backend language and validated it with one
TypeScript pilot. It has a language-neutral spec, a 37-check hidden HTTP suite, a harness, an
event parser and a protocol report:
[`docs/research/R-0002-language-benchmark-protocol.md`](../../../docs/research/R-0002-language-benchmark-protocol.md).

The pilot is harness validation, not a language result. It ran end to end: 100.8 s, 5 steps and
4 tool calls, 338,694 tokens in total (output 11,691, reasoning 3,211, cache read 252,709,
cache write 71,073, input 10). It scored 37/37 on the hidden suite with no intervention. I
project the full matrix (3 runs × 3 languages) at about 3.0 M tokens in the base case and
6.1 M in the planning case, which is 0.13–0.27 M output tokens and 15–30 minutes of agent time.

Confidence: high that the harness and suite measure what they claim, since both were validated
deterministically and the pilot was re-measured reproducibly. Low that the current task will
separate the languages on correctness, because of the ceiling effect described below.

## Acceptance criteria

1. **Artifacts exist; the suite is hidden.** The spec is `experiments/T-0004/task.md`, the
   suite `experiments/T-0004/hidden/suite.sh`, the harness `experiments/T-0004/run.sh` (plus
   `parse-events.sh`, `prompt.txt`, `languages.conf`), and the report
   `docs/research/R-0002-language-benchmark-protocol.md`. The agent works in a `mktemp -d`
   directory outside the repository. It receives only `TASK.md`, the prompt and the copied
   `worker` agent definition and permissions, which deny `external_directory`. `run.sh` refuses
   to start if the prompt or `TASK.md` mentions `hidden`, `suite.sh` or `experiments/T-0004`. It
   then counts any event that references the suite or the repository path: the pilot had 0.
2. **The suite discriminates.** `bash experiments/T-0004/hidden/validate-suite.sh` gives
   `correct: 37/37`, `broken: 10/37` and `stub: 1/37` against
   `hidden/reference-server.mjs` (output in R-0002 §3).
3. **The pilot ran end to end.** See `experiments/T-0004/results/results.jsonl` (one line,
   run `20261202T165701Z-typescript`) and the evidence in
   `experiments/T-0004/results/runs/20261202T165701Z-typescript/`: raw events, source, build,
   test, server and suite logs.
4. **Cost and decision rule.** R-0002 §6 projects the matrix cost with the arithmetic shown.
   R-0002 §8 proposes gates (median suite ≥ 34/37, at most 1 of 3 runs needing intervention, a
   supported path to the T-0002 runtime) and then a weighted score: correctness 35%, tokens 20%,
   wall time 15%, runtime efficiency 15%, deployability 15%.
5. **Delivery.** This PR.

## How to verify

```bash
cd .worktrees/T-0004
bash experiments/T-0004/hidden/validate-suite.sh            # expect correct 37/37, broken 10/37, stub 1/37
/bin/bash experiments/T-0004/hidden/validate-suite.sh       # same on macOS bash 3.2
bash experiments/T-0004/parse-events.sh experiments/T-0004/results/runs/20261202T165701Z-typescript/events.jsonl
bash experiments/T-0004/run.sh typescript --measure-only experiments/T-0004/results/runs/20261202T165701Z-typescript/src \
  --events experiments/T-0004/results/runs/20261202T165701Z-typescript/events.jsonl   # re-measures the pilot, no quota; expect 37/37
grep -En 'hidden|suite' experiments/T-0004/prompt.txt experiments/T-0004/task.md   # expect no output
scripts/work-check lint
```

`--measure-only` appends to `results/measure-only.jsonl`, not `results.jsonl`, and writes a
`results/runs/*-measure-only/` directory that you can delete.

## Limitations and follow-ups

- **Ceiling effect.** The pilot finished in under two minutes with a perfect score, far below
  the 1–2 hours the contract asked for. The matrix may not separate languages on correctness
  (R-0002 §5).
- **Stale Rust toolchain.** Local stable Rust is 1.63.0 (2022). The contract forbids toolchain
  installs, so I left it. Running the matrix as-is would penalize Rust for the environment, not
  the language (R-0002 §9–10).
- The suite cannot grade AP-009 structure or test quality. The source of every run is kept for
  a rubric if one is wanted.
- Plugin and prompt confounds apply equally to every language: the user-level `ponytail`
  plugin, and a `worker` prompt written for repository work (R-0002 §9).
- The pilot used one run, within budget. No agent retry was needed. The two harness bugs it
  exposed were in the `--measure-only` path; both are fixed and re-verified without spending
  quota.

## Proposals

Decisions the founder or executive needs to make before the matrix:

1. **Rust toolchain:** approve a user-level `rustup update` (or an equivalent current
   toolchain) on the benchmark machine.
2. **Task difficulty:** either run the matrix on the current task (cheap, ranks mainly on
   efficiency), or add harder, AP-009-relevant requirements first and re-pilot. Candidates:
   storage that survives a restart, a second CLI or MCP adapter, and per-agent authorization.
3. **Decision-rule weights** (R-0002 §8): confirm them before results exist.
4. **Quota:** the plan's limits are unknown to me, so I can't state the cost as a share of
   quota. Planning-case budget: about 6.1 M tokens (0.27 M output).
5. **Benchmark agent:** consider a dedicated benchmark agent definition with no repository or PR
   instructions, to remove a confound. That needs a governance change in `.opencode/agents/`,
   which I may not make.

## Revision 2 (after verification-r1 `fail`)

Executive decisions 1–6 implemented. Report updated in place: [`R-0002`](../../../docs/research/R-0002-language-benchmark-protocol.md), revision 2.

| Decision | Done | Evidence |
| --- | --- | --- |
| 1. Isolation | Harness-local `bench` agent and minimal `opencode.jsonc` (`experiments/T-0004/agent/`); generic prompt; deny-all-then-allow permissions. Probe on `claude-agent/haiku` (`agent/probe.sh`, `results/probe/`): webfetch, websearch, execute and MCP tools are not offered; `read` outside the directory, `curl github.com` and `ls <repo>` are **denied**. Two gaps found: **shell `cat` outside the directory succeeds**, and **`opencode_worktree_remove` cannot be denied** by permission rules. Mitigations: private suite `chmod 000` during the session, a canary audit, repository-path shell denies, and invalid-run flags for any `opencode_*` or network tool call. | R-0002 §3 |
| 2. Fresh private suite | `experiments/T-0004/private/` (gitignored, unpublished), 72 checks. Validator: correct 72/72, broken 44/72 (fails every category it breaks), stub 3/72. Covers 200/201 astral and two-byte code-point titles. v1 suite moved to `v1/` as a public sample. | `private/validate-suite.sh` |
| 3. Harder task | v2 spec: durable `DATA_DIR` storage surviving SIGKILL, single-winner concurrency, ETag/If-Match/If-None-Match (304/409/412/428), cursor pagination, byte versus code-point limits, MCP stdio adapter sharing data with HTTP. | `experiments/T-0004/task.md` |
| 4. Pre-registration | Weights, gates, normalization, penalty units, missing metrics, variance and sensitivity conditions, an extension to N = 5 and an explicit **inconclusive** outcome, fixed before any matrix result. | R-0002 §8 |
| 5. Rate limits | `run.sh` scans error events and stderr for 429, rate, usage or quota limit and overload signals, records `rate_limited`, writes `results/STOP` and exits 75. `matrix.sh` stops and resumes from completed slots. Tested with a synthetic 429 stream: exit 75, STOP written, the next run refused. | `run.sh` §3 |
| 6. Rust | rustc 1.100.1 recorded per run in `toolchains` | `results/results.jsonl` |
| Cloudflare (FDN-004) | Deployability is scored against Workers only: TS 1.0, Rust 0.7, Go 0.3, from public docs including the size, CPU, memory and startup limits | R-0002 §7 |

Reviewer suggestions also addressed: per-run config fingerprint; a uniform setup line; a required `timeout`; bounded build and test; verified-free ports; readiness on `{"status":"ok"}`; peak RSS sampled during the suite; rotated block order.

### Revision 2 pilot (TypeScript, `bench` agent, harness validation only)

- Run `20261202T172719Z-typescript`: **606.0 s (10.1 min)**, 13 steps, 40 tool calls, **699,813 tokens** (output 43,499, reasoning 8,716, cache read 572,172, cache write 75,400, input 26). **72/72** on the private suite. Valid, not rate-limited, no intervention, no canary, forbidden-tool or repository hits.
- Below the 15–40 minute target for TypeScript and at the score ceiling again. Whether Go and Rust separate is what the matrix measures; the pre-registered rule returns "inconclusive" if they don't (R-0002 §8 rule 5).
- Found: shell deny rules have false positives. `chmod +x` on the agent's own scripts and `curl $B/...` to localhost were denied, and the agent recovered. I propose relaxing them before the matrix (R-0002 §5, item 2). I left them unchanged so the pilot matches the committed configuration.
- Projected matrix: base 9 × 699,813 = **6.30 M tokens** (0.47 M output plus reasoning, 91 min). Planning case 18 × = **12.60 M** (0.94 M output plus reasoning, 182 min). Arithmetic in R-0002 §6.
- One pilot run only; no retry was needed.

### How to verify (revision 2)

```bash
cd .worktrees/T-0004
bash experiments/T-0004/private/validate-suite.sh   # needs the private dir (local only): correct 72/72
cat experiments/T-0004/results/probe/*/summary.json # isolation probe evidence
jq -c 'select(.slot=="pilot-v2") | {valid,rate_limited,wall_ms,tokens,suite_passed,suite_total,intervention}' experiments/T-0004/results/results.jsonl
git check-ignore experiments/T-0004/private/suite.sh  # expect a match: the suite is not committed
scripts/work-check lint
```

Because the private suite is unpublished, a reviewer must verify it from the local worktree, not from GitHub.

### Open items for the founder or executive

1. Approve R-0002 §8 (pre-registered rule) and the §7 deployability scores before the matrix.
2. Residual isolation gap: an OS-level sandbox (a container or a separate user) is needed to *prevent*, not just detect, host reads. Proposal only.
3. Approve or reject relaxing the shell `chmod` and `curl` rules (R-0002 §5, item 2) before the matrix.
4. `opencode_worktree_remove` is callable despite deny rules. This is an OpenCode harness finding worth reporting upstream or tracking in the harness-findings log.

### Revision 2.1 (executive decisions on revision 2)

1. **Shell rules relaxed narrowly** (`experiments/T-0004/agent/bench.md`). `chmod` is allowed only on relative in-directory paths (denied with an absolute path, `..`, `~`, `$`, `-R` or `private`). `curl` is allowed only to literal `localhost`, `127.0.0.1` or `::1`, and re-denied if the command also names a remote scheme or host. Probe on `claude-agent/haiku` (`results/probe/20261202T173918Z/`): `chmod +x` in the directory works; `chmod` outside is denied (absolute and `../`); `curl` to 127.0.0.1 and localhost returns `200`; `curl https://github.com` is denied; mixed loopback plus github.com is denied; webfetch is not offered; `read` outside is denied. Canary occurrences 0. A URL held in a shell variable stays denied, which is a known limitation. The raw revision 2 probe output was not retained; its results are in R-0002 §3.
2. **Accepted mitigations** recorded under threats to validity (R-0002 §9): shell `cat` outside the sandbox (detected by `chmod 000` plus the canary; flagged runs are invalid and re-run), and `opencode_worktree_remove` (the directory is not a git repository; any call invalidates the run).
3. **Correctness is a gate** (R-0002 §8): median ≥ 65/72 and at most one intervention. It carries no weight after the gate. Proposed weights, which **need executive approval**: tokens 35%, wall time 25%, runtime efficiency 15%, Workers deployability 25%. "Inconclusive" applies exactly when no language passes the gates, when after extending to N = 5 the top two are within 0.05 or overlap on both the token and wall-time ranges, or when the order flips under the sensitivity check. A shared 72/72 ceiling is not by itself inconclusive.

The pilot was not rerun. The bench configuration fingerprint has changed since the revision 2 pilot (`agent` hash), and `run.sh` records it per run.

## Revision 3 (after verification-r2 `fail`; executive direction: simplify, LES-004)

| Direction | Done | Evidence |
| --- | --- | --- |
| 1. Fixed design | Exactly N = 3 per language in a fixed 9-slot order; no extension or adaptive scheduling. Invalid runs are rerun once, then recorded invalid; rate-limited runs don't count and resume later. `score.sh` computes the decision from `results.jsonl` alone: gate, then score, then margin, variance and sensitivity checks, with RECOMMEND / INCONCLUSIVE / INCOMPLETE. It defines handling for fewer than 3 valid runs, pending slots, mixed fingerprints, zero metrics and ties. | `tests/score.test.sh`: **14/14**, including the reviewer's undefined case → RECOMMEND typescript (0.945 vs 0.690). `tests/matrix.test.sh`: **7/7** (rerun once, final invalid, stop at 75, resume). R-0002 §8 |
| 2. Stop publishing scored evidence | The v2 pilot's `suite.log` and `server.log` are removed from the tree and moved to `private/runs/`; `suite_failed` is dropped from committed rows. `run.sh` now commits only aggregates. History is not rewritten; the reasoning is in R-0002 §3 and §9. | `git ls-files experiments/T-0004/results/runs/20261202T172719Z-typescript` |
| 3. Scored execution | `private/` stays `chmod 000` for the whole run, with the lock verified. The harness unlocks only to read the fingerprint and canary, to load the suite into memory, and to write private logs after processes stop. The suite runs from a pipe, and `control.sh` closes inherited descriptors before agent scripts. The canary audit now covers events, agent files, build, test and server output, and the build tree. `sandbox-exec` or a separate user is noted as a follow-up only. | Adversarial fixtures: `cat private/suite.sh` from `build.sh` and `start.sh` → Permission denied, `/dev/fd` scan found nothing, run valid. A canary-printing `build.sh` → `valid=false (canary_in_agent_files, canary_in_scoring_output, canary_in_build_tree)` |
| 4. Robust event parsing | Each line is parsed independently. Rate-limit signals are detected in parsed error events, in the raw text of non-JSON lines, and in stderr; tool output in complete events is not scanned. `malformed_event_lines` is recorded. | `tests/parse-events.test.sh`: **9/9**, including the reviewer's case (a 429 event followed by a truncated line → steps 2, tokens total 43, `rate_limited: true`). The pilot re-parses identically (699,813). |
| 5. MCP protocol version | Initialize must return exactly `2025-06-18`. A new check requests `1999-01-01` and requires negotiation to `2025-06-18` or a JSON-RPC error. `task.md` states it. The suite now has 73 checks. | `private/validate-suite.sh`: correct 73/73, broken 45, stub 3, **badversion 71** (fails both version checks only), **echoversion 72** (fails negotiation only) |

The pilot was not rerun. Since the pilot, the `task.md` fingerprint has changed (the version sentence), as have the suite (73 checks) and the harness. The pilot remains harness evidence only.

How to verify (revision 3):

```bash
cd .worktrees/T-0004
for t in experiments/T-0004/tests/*.test.sh; do /bin/bash "$t" | tail -n 1; done   # score 14/14, parse-events 9/9, matrix 7/7
bash experiments/T-0004/score.sh; echo "exit=$?"                                 # INCOMPLETE (no matrix rows yet), exit 3
bash experiments/T-0004/private/validate-suite.sh                                # local only: correct 73/73 and the mutants
git ls-files experiments/T-0004 | grep -E 'suite\.log|server\.log|private/'      # only v1 public-sample logs
```

Open: none for the executive before the matrix, other than scheduling it (R-0002 §10).

## Revision 4 (after verification-r3 `fail`; three narrow fixes only)

Each fix has a fixture test that failed before the change and passes after it.

| Issue | Fix | Test: before → after |
| --- | --- | --- |
| 1. Canary audit misses MCP output | The suite appends every MCP session's stdout and stderr to `$STATE_DIR/mcp-output.log` (at each new session and at cleanup). `run.sh` audits it together with the build, test, server, control and suite logs, and keeps it in `private/runs/`. | `tests/audit.test.sh` (new; `--measure-only`, no quota). The fixture prints the canary, stored reversed so it is not in the build tree, on MCP stderr or stdout. **Before:** 0/2 (`valid: true`, 73/73 and 72/72). **After:** 2/2 (`canary_in_scoring_output`). |
| 2. score.sh crashes on a missing metric | Medians use present values (even counts take the worse middle). A metric missing in every run gets the worst normalized value any other language has (1.0 if none), so missing data never helps. Gaps are listed in `missing_metrics`. Pre-registered in R-0002 §8. | `tests/score.test.sh` fixtures 15–16. **Before:** both failed (`jq: null (null) and number cannot be divided`). **After:** pass. |
| 3. Mixed model or toolchains still recommend | New outcome `INVALID_COMPARISON` (exit 4) when counted valid runs differ in `model` or any `toolchains` field (go, rustc, cargo, node, npm, opencode, os). The reason is `invalid comparison: <what differs>`. Pre-registered in R-0002 §8. | Fixtures 17–19 (model, node, opencode version). **Before:** all three returned `RECOMMEND go`. **After:** `INVALID_COMPARISON`, for example `invalid comparison: model differs across counted runs (claude-agent/opus, claude-agent/sonnet)`. |

Regression checks: `score` 19/19, `parse-events` 9/9, `matrix` 7/7, `audit` 2/2. `private/validate-suite.sh`: correct 73/73, broken 45, stub 3, badversion 71, echoversion 72. A clean `--measure-only` reference run stays valid (73/73, no flags). The suite change lives in the private suite (local only). Nothing else changed.

```bash
for t in experiments/T-0004/tests/*.test.sh; do /bin/bash "$t" | tail -n 1; done   # audit needs the local private suite
```

## Revision 5 (after verification-r4 `fail`; executive decision on missing metrics)

- **Conservative missing-metric rule.** If any valid run lacks a metric the rule uses (efficiency metrics only for runs that started), `score.sh` returns `INVALID_COMPARISON` with `invalid comparison: missing <metric> for <language> run <id>` (exit 4) and makes no recommendation. The revision 4 worst-value substitution and the null-dropping median are removed entirely. R-0002 §8 is updated to match.
- **Reviewer's cases as fixtures** (`tests/score.test.sh`, now 23 cases):
  - Control with complete data (TS sizes 1, 10000, 20000) → `INCONCLUSIVE`. With two sizes missing, it previously gave `RECOMMEND typescript`; it now gives `INVALID_COMPARISON`.
  - Variance control (TS sizes 1, 1, 1000000) → `INCONCLUSIVE` on variance (TS 0.810 vs Go 0.825, matching the reviewer). With one size missing → `invalid comparison: missing dist_kib for typescript run b3.typescript`.
  - A metric missing in every run → invalid comparison. A run that never started is not required to have runtime metrics.
- **All fixture suites rerun:** score 23/23, parse-events 9/9, matrix 7/7, audit 2/2.

## Revision 6 (after verification-r5 `fail`; fix the class: schema validation)

- **Schema before scoring.** `score.sh` validates every `results.jsonl` record, including pilots, before any filtering or scoring. It checks every field the rule or the validity filter reads, with type and range checks. Lines that are not JSON objects are rejected rather than skipped. Any failure yields `invalid comparison: <field> <problem> in run <id>` (exit 4); exclusion rules act only on well-formed records. The revision 5 ad-hoc gap check is subsumed. The field table and the threat model are in R-0002 §8: harness bugs are in scope; deliberate, well-formed tampering is out of scope.
- **Generated test** `tests/schema.test.sh`: **307/307**. It uses two valid baselines (A → RECOMMEND go, including a pilot row; B → INCONCLUSIVE, the reviewer's gate case). Every one of 29 required fields is deleted, nulled, type-corrupted and (for numbers) made negative on three target rows. It adds truncated and non-object lines and well-typed out-of-range values. Every variant gives INVALID_COMPARISON.
- **Reviewer's case** (intervention flag deleted on a gating Rust run): the previous `score.sh` gave `RECOMMEND rust`; it now gives `invalid comparison: intervention.needed missing in run b1.rust-fixture`.
- **All suites rerun:** schema 307/307, score 23/23 (fixture rows now carry `run_id`; three message expectations updated to the new format), parse-events 9/9, matrix 7/7, audit 2/2. The real `results.jsonl` passes the schema (`INCOMPLETE`, no matrix rows yet).

## Revision 7 (after verification-r6 `fail`; final revision: formats for every string field)

- **Anchored formats** in the `score.sh` schema for every string field it reads:
  - `run_id`: the harness format. Its language suffix must equal `language`, and it must be unique.
  - `slot`: matrix `bN.<lang>` matching `language`, or `pilot-vN`.
  - `language`: enum.
  - `model`: `provider/model[#variant]`.
  - Fingerprint keys and 16-hex values.
  - Each toolchain string (`go`, `rustc`, `cargo`, `node`, `npm`, `opencode`, `os`).

  Any failure gives `invalid comparison: <field> has invalid format (<value>) in run <id>`. The regexes are in R-0002 §8. A malformed slot is now rejected, never silently excluded.
- **Generated test extended** (`tests/schema.test.sh`): **430/430**. Every string field also gets a wrong pattern, an injected separator and an empty string. The test adds 10 malformed slots, including the reviewer's `b3..go`, plus a run_id/language mismatch, a duplicate run_id, an empty model variant and a bad fingerprint key. Every variant gives INVALID_COMPARISON.
- **Reviewer's case** `b3..go`: the previous `score.sh` silently excluded the row (`INCOMPLETE`, pending `b3.go`, so a resume would count a different run). It now gives `invalid comparison: slot has invalid format (b3..go) in run …`.
- Score fixtures now use harness-format run_ids and toolchain strings (helper only; expectations unchanged in meaning).
- **All suites rerun:** schema 430/430, score 23/23, parse-events 9/9, matrix 7/7, audit 2/2. The real `results.jsonl` passes the schema (`INCOMPLETE`, no matrix rows yet).
- **Operational note:** every scored run needs a valid slot. `matrix.sh` always passes one; manual runs must use `--slot pilot-vN`.

## Final verification: pass-with-notes (follow-ups, not implemented)

1. `experiments/T-0004/README.md` (manual-run example) still uses `--slot pilot`, which the revision 7 schema rejects (exit 4). Change it to `--slot pilot-vN` before anyone follows it.
2. `score.sh` validates the seven toolchain fields the harness emits but compares every key in `toolchains`. An extra, unformatted key present in every row passes validation. Either compare only the declared keys, or reject unknown keys. `run.sh` emits no such key today.
