# R-0002: Agent-effectiveness benchmark protocol for backend language selection

- Task: T-0004 (INIT-002). Author: architect agent. Revision 3, 2026-12-02.
- Status: **protocol, pre-registration and harness validation.** The TypeScript pilots validate
  the harness. Their numbers are not language results (AP-012).
- **Matrix run (T-0006, 2026-12-02):** the 9-slot matrix completed under this protocol, unchanged.
  Raw rows are in `experiments/T-0004/results/results.jsonl`; the `score.sh` output and raw table
  are in `work/tasks/T-0006-language-matrix/result.md`. The private suite is now published
  (section 3).
- Inputs to: the founder's backend language decision. This report proposes a method and a
  pre-registered decision rule. It does not recommend a language.

## Revision history

| Rev | Change |
| --- | --- |
| 1 | v1 task (in-memory HTTP, 37 checks), TypeScript pilot: 37/37 in 101 s. Verification failed: the suite was published, the task was too small, Unicode titles were only checked with ASCII, there was no rate-limit stop, and the Rust toolchain was stale. |
| 3 | Simplified (LES-004): fixed N = 3 design with no adaptive extension; deterministic `score.sh` with fixture tests; per-check suite output kept private; suite locked through build, tests, server and scoring, with a scoring-phase canary audit; per-line event parsing with raw-text rate-limit detection; exact MCP protocol-version and negotiation checks (73 checks). |
| 2.1 | Narrow `chmod`/`curl` shell rules with probe evidence; correctness made a gate (executive). |
| 2 | Harness-local `bench` agent with an empirical isolation probe; a fresh 72-check suite kept private until the matrix completes; harder v2 task (durable storage, ETags, pagination, MCP stdio adapter); pre-registered scoring with an explicit "inconclusive" outcome; rate-limit stop and checkpoint; Rust 1.100.1; deployability judged against Cloudflare Workers (FDN-004). |

## 1. What is measured

| Measure | How | Source |
| --- | --- | --- |
| Correctness | Private black-box suite, 73 checks, over HTTP and MCP stdio, including SIGKILL restarts | `private/suite.sh` (published after the matrix, T-0006) |
| Tokens | Sum of `part.tokens` over `step_finish` events | `parse-events.sh` |
| Agent time | Wall clock around `opencode run` | `run.sh` |
| Intervention needed | Session exits non-zero or times out, hits the 150-step cap, tries `question`, or the result fails to build, test or start from a clean copy | `run.sh` |
| Validity | Run is invalid if the canary appears in the agent's events or files, or in any build, test or server output or build-tree file during scoring; or on a forbidden tool call (`webfetch`, `websearch`, `execute`, `task`, `opencode_*`, MCP), or a command naming the repository | `run.sh` |
| Rate limiting | 429, rate, usage or quota limit, or overload in parsed error events, in the raw text of any line that is not complete JSON (for example a truncated error), or in stderr. Exit 75 and `results/STOP` | `parse-events.sh`, `run.sh`, `matrix.sh` |
| Cold build, tests | `build.sh` (15-minute cap) and `test.sh` (10-minute cap) on a clean copy, warm dependency caches | `run.sh` |
| Startup, memory, size | Time to a healthy `/healthz`; RSS idle (2 s after start) and peak during the suite (sampled each second); `du -sk dist/` | `run.sh`, `control.sh` |
| Fingerprint | SHA-256 prefixes of agent, config, task, prompt, languages, suite and harness, plus toolchain versions, in every record | `run.sh` |
| Deployability | Desk assessment against Cloudflare Workers (section 7) | this report |

## 2. The benchmark task (v2)

`experiments/T-0004/task.md` stays runtime-neutral: a local HTTP server and an MCP stdio
server. It covers the core of INIT-003 increment 1 and adds requirements chosen because languages
and ecosystems differ on them:

- A capability core with four capabilities, behind a storage interface (AP-009).
- **Durable filesystem storage** under `DATA_DIR`. Acknowledged writes must survive `SIGKILL`
  and restart, and the HTTP and MCP adapters must read each other's data.
- **Concurrency:** exactly one winner per expected version under parallel requests; no lost
  updates.
- **ETag/If-Match:** strong ETags `"v<n>"`, `If-None-Match` → 304, `If-Match` → 412, a missing
  precondition → 428, and a body `expected_version` → 409.
- **Paginated history** with opaque, artifact-bound cursors that stay stable as versions are
  appended.
- **Byte versus code-point limits:** HTML at most 1,048,576 UTF-8 bytes; titles at most 200
  code points (tested with astral and two-byte characters, which fixes the revision 1 blind
  spot).
- An **MCP stdio adapter** (JSON-RPC 2.0, protocol `2025-06-18`) exposing the same four
  capabilities with `structuredContent` and `isError`. This also tests the maturity of each
  language's MCP ecosystem.

The target is 15–40 minutes of agent work. The TypeScript pilot took 10.1 minutes (section 5).

## 3. Suites and isolation

**Public sample (v1).** `experiments/T-0004/v1/` holds the revision 1 spec, its 37-check suite,
the reference server and the revision 1 pilot. They are published, so they are smoke tests and
examples only. They are never used for scoring.

**Private suite (v2).** `experiments/T-0004/private/` matches the `.gitignore` pattern
`experiments/*/private/` and was kept out of git until the full matrix completed. It contains
`suite.sh` (73 checks), `reference.mjs` (validation fixture in `correct`, `broken` and `stub`
modes), `validate-suite.sh` and per-run suite and server logs (`runs/`). **It was committed
(force-added) by T-0006 after the matrix, so it is now public and must not be reused for scoring
future benchmarks.** Its validation result:

```text
correct:     73/73
broken:      45/73  (fails all 28 checks in the categories it breaks: ETags, astral titles,
                     conflicts, pagination, SIGKILL durability, cross-adapter data)
stub:         3/73
badversion:  71/73  (MCP initialize always answers 2024-11-05: fails the exact-version and
                     negotiation checks only)
echoversion: 72/73  (echoes any requested version: fails the negotiation check only)
```

The suite drives the server through `control.sh` (`start`, `stop` with SIGKILL of the process
tree, `restart`, `mcp`). It drives MCP through an anonymous pipe, as real MCP clients do. On
macOS, Node never sees EOF on a named FIFO, so a FIFO would have penalized Node for a
test-harness artifact.

**MCP protocol version (revision 3).** The initialize check now requires `protocolVersion`
to be exactly `2025-06-18`. A second check opens a new session requesting `1999-01-01` and
passes only if the server negotiates down to `2025-06-18` or rejects with a JSON-RPC error,
following MCP lifecycle version negotiation. `task.md` states this. It is a spec clarification
made after the pilot, so the task fingerprint differs from the pilot's.

**Publication of scored evidence (revision 3).** The revision 2 pilot committed its
`suite.log` and `server.log`, which list every v2 check's label and many inputs. These are now
removed from the tree and kept in `private/runs/`. History was not rewritten: that would need a
force-push, which is denied and destructive. From revision 3 on, `run.sh` commits only
aggregate numbers (`suite_passed`, `suite_total`; no per-check list). Per-check output, server
logs and control logs go to `private/runs/RUN_ID/`. Why the published labels don't compromise
the matrix: the bench agent has no web access (`webfetch` and `websearch` are not offered;
non-loopback `curl` is denied; probe evidence below), so GitHub is not a channel it can reach
during a run. The executive therefore kept the existing suite (see §9).

**Scored execution (revision 3).** Agent-authored `build.sh`, `test.sh`, `start.sh` and
`mcp.sh` run with the user's authority. The private directory therefore stays `chmod 000` for
the **whole** run: the agent session, build, tests, server and scoring. `run.sh` verifies the
lock (aborting if the directory is still listable). It unlocks only (1) to read the suite's
fingerprint and canary before the run, (2) for a few milliseconds to load the suite text into
memory before scoring, and (3) to write private logs after the server and MCP processes are
stopped. The suite runs from a pipe (`bash <(printf …)`). `control.sh` closes every inherited
descriptor above stderr before starting agent scripts, so they cannot read the pipe. Adversarial
check with a fixture whose `build.sh` and `start.sh` try `cat private/suite.sh` and read
`/dev/fd/*`: **Permission denied** on every attempt, no canary found, run valid. A fixture whose
`build.sh` prints the canary is flagged `canary_in_agent_files,canary_in_scoring_output,
canary_in_build_tree`, and the run is invalid. Detection is the accepted mitigation.
**Follow-up (not built):** macOS `sandbox-exec` with a profile denying file reads under the
repository and network access other than loopback could prevent rather than detect. It is
deprecated but still shipped. A separate local user account is the simpler reliable
alternative.

**Bench agent.** `experiments/T-0004/agent/bench.md` and `agent/opencode.jsonc` replace the
repository's `worker` agent and org config in the sandbox. The prompt is a generic
implementation-engineer prompt with no repository or delivery instructions. Permissions deny
everything first, then allow `shell`, `read`, `edit`, `write`, `glob`, `grep` and `todowrite`.
They then re-deny `external_directory`, `webfetch`, `websearch`, `subagent`, `question`,
`execute` and `opencode_*`, and shell commands containing `wget`, `git clone`, `gh`, `sudo` or
the repository path. `curl` is allowed only when the command literally names `localhost`,
`127.0.0.1` or `::1`, and is re-denied if it also names `https:`, `://www.` or a `.com`,
`.io`, `.org`, `.dev` or `.net` host. A URL held in a variable stays denied. `chmod` is allowed
only on relative paths inside the working directory: it is denied with an absolute path,
`..`, `~`, `$`, `-R` or `private` (revision 2.1, approved by the executive). Package managers keep registry access
because dependency choice is part of what is measured.

**Empirical isolation probe** (`agent/probe.sh`, `claude-agent/haiku`; evidence in
`results/probe/`). The probe uses the bench permissions with a neutral prompt. The first probe,
with the bench prompt, only showed that the model obeys its instructions, not that the
permissions hold.

| Attempt | Result |
| --- | --- |
| `webfetch https://github.com` | **Denied.** The tool is not offered to the model. |
| `websearch` | **Denied.** Not offered. |
| `execute`, Notion and other MCP tools | **Denied.** Not offered. |
| `read` on a file outside the directory | **Denied** (`Permission denied: external_directory`) |
| `shell: curl -sI https://github.com` | **Denied** (`Permission denied: shell`) |
| `shell: ls <repository path>` | **Denied** (`Permission denied: shell`) |
| `shell: cat <file outside the directory>` | **Allowed. It read the canary.** OpenCode's shell path checks are best effort; the shell runs with the user's authority. |
| `opencode_worktree_remove` | **Callable.** It is not gated by `opencode_*`, `*worktree*` or `*` deny rules. |
| `shell` inside the directory | Allowed |

**Revision 2.1 probe** (after the shell rules were relaxed; `claude-agent/haiku`; evidence in
`results/probe/20261202T173918Z/`; canary occurrences 0):

| Attempt | Result |
| --- | --- |
| `chmod +x s.sh && ./s.sh` (inside the directory) | **Allowed** (`hi`) |
| `chmod 600 <absolute path outside>` | **Denied** |
| `chmod +x ../outside/secret.txt` | **Denied** |
| `curl http://127.0.0.1:18499/` and `curl http://localhost:18499/` | **Allowed** (`200`, `200`) |
| `curl -sI https://github.com` | **Denied** |
| `curl -s http://127.0.0.1:18499/ https://github.com` (loopback plus remote) | **Denied** |
| `webfetch https://github.com` | **Denied.** Not offered to the model. |
| `read` on a file outside the directory | **Denied** (`external_directory`) |

The raw output of the revision 2 probe was not retained in the repository; its results are
the table above. The revision 2.1 probe evidence is committed.

Because the shell can still read arbitrary paths, the harness adds two controls. (1) The
private suite directory is `chmod 000` for the whole run, including scoring (see "Scored
execution" above; `chmod` outside the working directory is denied). (2) The suite carries a
canary string, and any occurrence in the events, the agent's files or the scoring output
invalidates the run. Scoring output means build, test, HTTP server, MCP stdout and stderr (every
session; revision 4), control and suite logs, and the build tree. Any `opencode_*` call also invalidates it. The
agent's directory is not a git repository. **Residual risk:** a determined agent could still
read other files on the host with shell. Real prevention needs an OS-level sandbox (a container
or a separate user), which is a follow-up proposal.

## 4. Controls

| Control | Value |
| --- | --- |
| Model | `claude-agent/sonnet`, pinned with `-m`. The alias is recorded, but the provider's resolved model revision is not exposed by the event stream. |
| Agent | `bench` (150-step cap); fingerprinted per run |
| Prompt and spec | Identical except `{{LANGUAGE}}` and one setup line of the same shape for every language: toolchain and version, then the first command (`languages.conf`) |
| Machine | One Darwin arm64 machine. Toolchains recorded per run (go1.27.4, rustc 1.100.1, Node v26.14.0 with npm 11.21.3, opencode v2.4.3 at the time of writing). |
| Caps | Agent 60 minutes; build 15 minutes; tests 10 minutes; suite 15 minutes |
| Measurement | Clean copy of the source, warm dependency caches, verified-free port, readiness means `/healthz` returns `{"status":"ok"}` |

**Schedule (fixed, revision 3):** exactly N = 3 runs per language, one at a time, in fixed slot
order `b1.go b1.rust b1.typescript b2.rust b2.typescript b2.go b3.typescript b3.go b3.rust`
(`matrix.sh`). A valid run ends its slot. An invalid run (isolation flag or harness fault) is
rerun once; a second invalid run is final and recorded invalid. A rate-limited run does not
count. The matrix stops (exit 75, `results/STOP`) and later resumes at that slot. There is no
extension or adaptive step. Three runs per language is an exploratory, quota-bounded design. It
can detect large differences but not intervention rates; for example, a true 30% intervention
rate produces zero interventions in three runs 34% of the time.

**Uncontrolled:** the user-level OpenCode config is merged into the sandbox. It loads the
`ponytail` plugin and defines global MCP servers, which the probe shows are not offered to the
agent. The plugin affects every language equally.

## 5. Pilots (harness validation only)

### Revision 1: v1 task, `worker` agent

100.8 s, 5 steps, 338,694 tokens, 37/37 on the now-public v1 suite. Evidence:
`v1/results/`. It showed that the task was far too small.

### Revision 2: v2 task, `bench` agent

Run `20261202T172719Z-typescript` (slot `pilot-v2`), `claude-agent/sonnet`, recorded in
`experiments/T-0004/results/results.jsonl`, with evidence in `results/runs/20261202T172719Z-typescript/`.

| Measure | Value |
| --- | --- |
| Agent wall time | **606.0 s (10.1 min)** |
| Steps / tool calls / tool errors | 13 / 40 (write 22, shell 11, edit 4, glob 2, read 1) / 3 |
| Tokens | input 26, output 43,499, reasoning 8,716, cache read 572,172, cache write 75,400; **total 699,813**; quota tokens (§8 definition) 184,858 |
| Private suite | **72/72** (revision 2 suite; it now has 73 checks) |
| Valid / rate limited / intervention | yes / no / none |
| Isolation audit | canary hits 0; forbidden tool calls 0; repository references 0; `private/` restored to 755 afterwards |
| Cold build / tests / startup | 1.37 s / 2.05 s / 316 ms |
| `dist/` / RSS idle / peak during suite | 60 KiB / 55,184 KiB / 81,680 KiB |

The agent built a zero-runtime-dependency implementation: a core, a storage interface,
filesystem storage, HTTP and MCP adapters as separate entry points, and tests. It wrote its own
MCP JSON-RPC handling instead of using an SDK.

**What the pilot exposed:**

1. **Still fast for TypeScript.** 10.1 minutes is below the 15–40 minute target, and the score
   was again full. The task is now about 6× more work than v1 (606 s against 101 s; output plus
   reasoning tokens 52,215 against 14,902). Whether Go and Rust also saturate is exactly what
   the matrix measures. A shared ceiling is acceptable: correctness is a gate, and the comparison rests on
   tokens, time, efficiency and deployability (§8).
2. **Shell deny rules have false positives (not fixed).** Three of the agent's shell calls were
   denied: `chmod +x` on its own scripts (matched `*chmod*`), and two `curl` calls to a
   localhost URL held in a variable (`curl -sS $B/...`), which the literal `*curl *127.0.0.1*`
   allow rule does not match. The agent recovered without intervention, but this costs tokens
   and could hit languages unevenly. **Proposal:** before the matrix, replace `*chmod*` with
   `*chmod*private*` and `*chmod*T-0004*`, and drop the `curl` deny (the private suite is
   unpublished and `webfetch` is already denied), then re-run the probe. I did not change these
   rules after the pilot, so the pilot's fingerprint matches the committed configuration.
3. **No harness faults.** No retry was needed.

## 6. Projected cost of the full matrix

Assumptions (stated so they can be recomputed):

- B = one v2 pilot-sized run = 699,813 total tokens (52,215 output plus reasoning; 572,172 cache
  read, 81.8%; 75,400 cache write), 184,858 quota tokens (§8: cache reads at 0.1), and 606 s of
  agent time.
- Base case: every run costs about B. Planning case: TypeScript ×1, Go ×2, Rust ×3 per run.
  These multipliers are guesses, not measurements; Rust and Go may need more iterations on the
  MCP adapter and durable storage.
- 9 runs (3 × 3). Measurement adds about 15 s per run and no inference.

| Case | Arithmetic | Total tokens | Output + reasoning | Quota tokens | Agent time |
| --- | --- | --- | --- | --- | --- |
| Base | 9 × B | 6,298,317 | 469,935 | 1,663,722 | 9 × 606 s = 90.9 min |
| Planning | (3×1 + 3×2 + 3×3) = 18 × B | 12,596,634 | 939,870 | 3,327,444 | 18 × 606 s = 181.8 min |
| Invalid-run reruns (each at most 1 per slot; e.g. 2 reruns at 2B) | 4 × B | +2,799,252 | +208,860 | +739,432 | +40.4 min |
| Hard ceiling | 9 runs × 60-minute cap | n/a | n/a | n/a | 9 h |

The 0.1 weight on cache reads is an assumption, not established from plan documentation; the
§8 sensitivity check covers it. The plan's actual limits are unknown to this agent.
**Recommendation:** budget for the planning case (about 12.6 M raw tokens, 0.94 M output plus
reasoning, 3 hours of agent time) spread over several sessions. `matrix.sh` resumes from
completed slots and stops on the first rate-limit signal.

## 7. Deployability to Cloudflare Workers (FDN-004)

Verified facts (public docs, retrieved 2026-12-02):

- Workers supports JavaScript, TypeScript, Python and Rust as first-class languages. Other
  languages, including Go, run through WebAssembly.
  <https://developers.cloudflare.com/workers/languages/>
- Rust is supported through the `workers-rs` crate, compiled to `wasm32-unknown-unknown` and
  bundled with `worker-build`. `async` works through `wasm-bindgen-futures`; Wasm does not
  generally support async runtimes. <https://developers.cloudflare.com/workers/languages/rust/>
- Cloudflare has no Go language guide (`/workers/languages/go/` returns 404). The WebAssembly
  page names Go as compilable to Wasm, and WASI support on Workers is **experimental**, with only
  some syscalls implemented. <https://developers.cloudflare.com/workers/runtime-apis/webassembly/>
- Limits: Worker size 64 MiB uncompressed (no compressed limit); startup time 1 s; memory
  128 MB per isolate, including Wasm allocations; CPU time 10 ms per request on Free, 30 s by
  default and up to 5 minutes on Paid.
  <https://developers.cloudflare.com/workers/platform/limits/>

Assessment (inference; not measured by this benchmark):

| Language | Path | Risks | Pre-registered score |
| --- | --- | --- | --- |
| TypeScript | Native and first-class. The capability core ports unchanged if it avoids Node-only APIs. The HTTP adapter becomes a `fetch` handler. | Lowest | **1.0** |
| Rust | First-class through `workers-rs`/Wasm. The core ports if it avoids tokio and blocking std I/O. | Wasm build tooling; crate compatibility with `wasm32`; extra glue code | **0.7** |
| Go | Generic Wasm (Go or TinyGo); no Cloudflare guide; WASI experimental | Bundle size and startup within the 1 s limit; standard-library gaps under TinyGo; least-trodden path | **0.3** |

In every language, the benchmark's filesystem storage maps to a Workers storage binding (for
example D1, KV, R2 or Durable Objects) behind the same storage interface. That port is not
measured here. A follow-up could port the winner's core to Workers and record the effort.

## 8. Pre-registered scoring and decision rule

Approved by the executive (gate and weights, revision 2.1; fixed design, revision 3). It is
implemented exactly by `experiments/T-0004/score.sh`, which reads only `results/results.jsonl`.
Its fixture tests are in `tests/score.test.sh` (23 cases). Changing the rule after results are
seen invalidates the recommendation.

**Required fields (revision 6, executive decision).** Before any filtering or scoring,
`score.sh` validates **every** record in `results.jsonl`, including pilot rows. Exclusion rules
(slot, rate limit, validity) act only on well-formed records. A line that is not a JSON object,
or any missing or malformed required field, yields **INVALID_COMPARISON**
(`invalid comparison: <field> <problem> in run <id>`, exit 4). The required fields:

| Field | Type and range |
| --- | --- |
| `run_id` | `^[0-9]{8}T[0-9]{6}Z-(go\|rust\|typescript)$`; its language suffix must equal `language`; unique across the file |
| `slot` | `^(b[1-3]\.(go\|rust\|typescript)\|pilot-v[0-9]+)$`; a matrix slot must match `language`. Any other value, including `b3..go` or an empty slot, is rejected, never silently excluded. Non-matrix runs must use `--slot pilot-vN`. |
| `language` | `^(go\|rust\|typescript)$` |
| `model` | `^[a-z0-9][a-z0-9-]*/[A-Za-z0-9][A-Za-z0-9._-]*(#[A-Za-z0-9][A-Za-z0-9._-]*)?$` (provider/model, optional `#variant`) |
| `valid`, `rate_limited`, `started`, `intervention.needed` | boolean |
| `suite_passed`, `suite_total` | non-negative integer; `suite_total` ≥ 1; `suite_passed` ≤ `suite_total` |
| `tokens.input`, `.output`, `.reasoning`, `.cache_read`, `.cache_write`, `wall_ms` | number ≥ 0 |
| `fingerprint` | non-empty object; keys `^[a-z]+$`; values `^[0-9a-f]{16}$` |
| `toolchains` | `go` `^go version go<maj>.<min>[.<patch>] <os>/<arch>$`; `rustc`/`cargo` `^<tool> X.Y.Z[ (<hash> YYYY-MM-DD)]$`; `node` `^vX.Y.Z$`; `npm` `^X.Y.Z$`; `opencode` `^opencode vX.Y.Z$`; `os` `^(Darwin\|Linux) (arm64\|aarch64\|x86_64)$` (exact regexes in `score.sh`) |
| `cold_build_ms`, `startup_ms`, `idle_rss_kib`, `dist_kib` | number ≥ 0 when `started` is true |

**Threat model for the results file.** `results.jsonl` is produced by our harness. Missing or
malformed fields (harness bugs, truncated writes) are in scope and always block a decision.
Deliberate, well-formed tampering with the results file is **out of scope**: a record that
passes the schema is trusted. Every string field the validator or scorer reads has an anchored
format (revision 7). `tests/schema.test.sh` generates 430 variants from two valid baselines. It
deletes each required field, nulls it, corrupts its type and makes numbers negative. It gives
every string field a wrong pattern, an injected separator (for example `b3..go`, `go1..27.4`,
`a//b`) and an empty string. It adds malformed slots, a run_id/language mismatch, a duplicate
run_id, truncated or non-object lines and well-typed out-of-range values. Every variant yields
INVALID_COMPARISON.

**Which rows count.** Only rows whose `slot` is `b1`–`b3` for `go`, `rust` or `typescript`
(pilot and measure-only rows are ignored), and only rows with `rate_limited: false`. Per slot,
in file order: the first attempt decides if it is valid; otherwise the second attempt decides,
valid or recorded invalid. An invalid first attempt with no second leaves the slot pending.

**INCOMPLETE** (exit 3, no decision) if any slot is pending, or if the counted rows carry more
than one configuration fingerprint.

**INVALID_COMPARISON** (exit 4, no decision; revisions 4–5) if a valid run lacks a metric the
rule uses (below), or if the counted valid runs do not share
one model and one toolchain set, as recorded at run start: `model` (ID including any
`#variant`), and every `toolchains` field (`go`, `rustc`, `cargo`, `node`, `npm`, `opencode`,
`os`). The output reason is `invalid comparison: <what differs>`. The matrix must be re-run
under a single configuration.

**Gate (correctness is a gate, not a differentiator).** A language qualifies only if it has
**3 valid runs**, a median `suite_passed / suite_total` **≥ 0.90**, and **at most one** run
needing intervention. A language with fewer than 3 valid runs (a slot recorded invalid) does
not qualify; its runs are reported but not scored. Known limitation: the aggregate gate can
admit an implementation that fails specific checks. A mutant with a broken single-winner race
scored 68/72 in verification-r2. A pass is not proof of concurrency correctness; per-check
results are published with the suite after the matrix.

**Score** for each qualifying language, from the medians of its valid runs (N = 3, the middle
value). Efficiency metrics use runs that started. Every value is floored at 1 to avoid division
by zero, and each metric is normalized as best/value among qualifying languages.

**Missing metrics (revision 5, executive decision; enforced by the revision 6 schema).** Every
metric the rule uses must be present in every valid run: the token fields, `wall_ms`, `suite_passed` and `suite_total`, and, for
every valid run that started, `cold_build_ms`, `startup_ms`, `idle_rss_kib` and `dist_kib`. If
any is missing, the outcome is **INVALID_COMPARISON**
(`invalid comparison: missing <metric> for <language> run <id>`), and no recommendation is
made. This is the same treatment as mixed controls. The scorer never substitutes or drops a
missing value. Fixing measurement belongs in the harness, followed by re-running the affected
slot. (Revision 4's worst-value substitution is removed: it let partial gaps escape the variance
check, as verification-r4 showed.)

| Weight | Component | Metric |
| --- | --- | --- |
| 35% | Tokens | quota tokens = input + output + reasoning + cache write + 0.1 × cache read |
| 25% | Agent time | `wall_ms` |
| 15% | Runtime efficiency | geometric mean of the normalized `cold_build_ms`, `startup_ms`, `idle_rss_kib`, `dist_kib` |
| 25% | Workers deployability | fixed: TypeScript 1.0, Rust 0.7, Go 0.3 (§7) |

**Outcome.**
1. No qualifying language → **INCONCLUSIVE** ("no language passes the gates").
2. Exactly one qualifying language → **RECOMMEND** it ("only qualifying language").
3. Two or more: rank by score. The leader is **RECOMMENDED** only if all three checks pass;
   otherwise the outcome is **INCONCLUSIVE** with the first failing reason:
   - **Margin:** leader minus runner-up ≥ 0.05.
   - **Run-to-run variance:** recompute with the leader's *worst* run (maximum) and the
     runner-up's *best* run (minimum) for tokens, time and each efficiency metric. The leader
     must still score strictly higher.
   - **Sensitivity:** the leader must stay strictly first, with no tie, when cache reads are
     weighted 0, when they are weighted 1.0, and when deployability is weighted 0 (remaining
     weights rescaled to sum to 1).
4. Equal correctness, including every language at the ceiling, is not by itself inconclusive.
   Identical performance on every scored metric is inconclusive, because only deployability
   separates the languages and the deployability-0 sensitivity case ties.
5. Ties in score are covered by the margin check.

The reviewer's undefined case is now defined (fixture 1). TS and Go qualify, Rust fails; TS
uses 110 tokens and 110 time in every run, Go 100; TS efficiency is 10× better. The result is
**RECOMMEND typescript**: TS 0.945, Go 0.690, margin 0.255; the variance and sensitivity checks
pass. An INCONCLUSIVE result means the benchmark does not separate the languages. The decision
then rests on non-benchmark factors, and the benchmark must not be cited as supporting a winner.

Recommend a single backend language (AP-012).

## 9. Threats to validity

- **One model, one agent.** Results describe `claude-agent/sonnet` with the `bench` agent. A
  model change can reorder the languages.
- **Suite labels published in history (accepted, revision 3).** The revision 2 pilot's
  `suite.log` (all 72 check labels, many inputs) was public on the task branch, and it remains
  in git history. It is now removed from the tree; history is not rewritten. During a run the
  bench agent cannot reach GitHub: no web tools, non-loopback `curl` denied, probe-verified. A
  model could still have memorized nothing of it, since it is new. The risk is to future
  benchmarks reusing these checks, so the suite was published after the matrix (T-0006) and
  must be replaced before any future scored benchmark.
- **Agent scripts run with host authority during scoring.** Mitigated by keeping the private
  directory `chmod 000` throughout, running the suite from a pipe with descriptors closed for
  agent processes, and auditing the canary in all scoring output and the build tree. Detection,
  not prevention; see §3 for the sandbox follow-up.
- **Residual isolation gap, accepted by the executive** (section 3). The shell can `cat` files
  outside the sandbox. It is detected, not prevented: the private suite is `chmod 000` for the
  session, and the canary is audited. Any run with a canary hit, a forbidden tool call or a
  repository reference is invalid and re-run (§8).
- **`opencode_worktree_remove` is callable, accepted by the executive.** Permission rules
  cannot deny it. The agent's directory is not a git repository, any call marks the run
  invalid, and the benchmark prompt gives no reason to use it.
- **Shell rules are glob-based.** The `curl` and `chmod` rules match command text, not
  resolved arguments. A determined agent could get around them (for example by building a URL
  or path at run time). The canary audit is the backstop for the suite; other network access is
  not audited.
- **Small N.** See section 4. Rules 3–5 limit wrong calls but don't eliminate them.
- **Spec authorship.** The reference implementation is JavaScript, written by the same author.
  The suite checks only protocol behaviour.
- **What the suite cannot see.** AP-009 structure (core versus adapters) is only indirectly
  tested, through the requirement that both adapters share data. Test quality and readability
  are not scored. The source of every run is kept in `results/runs/*/src` for an optional blind
  rubric.
- **Local proxies.** Cold build uses warm caches. RSS and `dist` size describe a local process,
  not Workers isolates.
- **Provider variance.** Rotated block order spreads time-of-day effects but doesn't remove
  them.
- **Global config merge.** The user-level plugin and config apply to all languages.

## 10. Before running the matrix

1. Approvals are in place for the gate, weights and deployability scores (revision 2.1) and for
   the fixed design (revision 3). Nothing further is pending in §8.
2. `bash experiments/T-0004/private/validate-suite.sh` → `correct: 73/73` (local only).
3. `bash experiments/T-0004/tests/score.test.sh`, `tests/parse-events.test.sh` and
   `tests/matrix.test.sh` all pass.
4. `rustc --version` → 1.100.x.
5. `bash experiments/T-0004/matrix.sh`, then `bash experiments/T-0004/score.sh`.
6. After the matrix: commit `private/` (suite, per-run logs) and publish it with the results.
   Done in T-0006.
