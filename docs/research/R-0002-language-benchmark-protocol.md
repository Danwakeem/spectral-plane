# R-0002: Agent-effectiveness benchmark protocol for backend language selection

- Task: T-0004 (INIT-002). Author: architect agent. Revision 2, 2026-12-02.
- Status: **protocol, pre-registration and harness validation.** The TypeScript pilots validate
  the harness. Their numbers are not language results (AP-012).
- Inputs to: the founder's backend language decision. This report proposes a method and a
  pre-registered decision rule. It does not recommend a language.

## Revision history

| Rev | Change |
| --- | --- |
| 1 | v1 task (in-memory HTTP, 37 checks), TypeScript pilot: 37/37 in 101 s. Verification failed: the suite was published, the task was too small, Unicode titles were only checked with ASCII, there was no rate-limit stop, and the Rust toolchain was stale. |
| 2 | Harness-local `bench` agent with an empirical isolation probe; a fresh 72-check suite kept private until the matrix completes; harder v2 task (durable storage, ETags, pagination, MCP stdio adapter); pre-registered scoring with an explicit "inconclusive" outcome; rate-limit stop and checkpoint; Rust 1.100.1; deployability judged against Cloudflare Workers (FDN-004). |

## 1. What is measured

| Measure | How | Source |
| --- | --- | --- |
| Correctness | Private black-box suite, 72 checks, over HTTP and MCP stdio, including SIGKILL restarts | `private/suite.sh` (unpublished) |
| Tokens | Sum of `part.tokens` over `step_finish` events | `parse-events.sh` |
| Agent time | Wall clock around `opencode run` | `run.sh` |
| Intervention needed | Session exits non-zero or times out, hits the 150-step cap, tries `question`, or the result fails to build, test or start from a clean copy | `run.sh` |
| Validity | Run is invalid if events contain the suite canary, a forbidden tool call (`webfetch`, `websearch`, `execute`, `task`, `opencode_*`, MCP), or a command naming the repository | `run.sh` |
| Rate limiting | Error events or stderr matching 429, rate, usage or quota limit, or overload. Exit 75 and `results/STOP` | `run.sh`, `matrix.sh` |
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

**Private suite (v2).** `experiments/T-0004/private/` is gitignored (`.gitignore:
experiments/*/private/`). It contains `suite.sh` (72 checks), `reference.mjs` (validation
fixture in `correct`, `broken` and `stub` modes) and `validate-suite.sh`. **It will be committed
only after the full matrix completes.** Its validation result:

```text
correct: 72/72
broken:  44/72  (fails all 28 checks in the categories it breaks: ETags, astral titles,
                 conflicts, pagination, SIGKILL durability, cross-adapter data)
stub:     3/72
```

The suite drives the server through `control.sh` (`start`, `stop` with SIGKILL of the process
tree, `restart`, `mcp`). It drives MCP through an anonymous pipe, as real MCP clients do. On
macOS, Node never sees EOF on a named FIFO, so a FIFO would have penalized Node for a
test-harness artifact.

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
private suite directory is `chmod 000` for the whole agent session and restored afterwards
(`chmod` in shell commands is denied). (2) The suite carries a canary string, and any
occurrence in the events invalidates the run. Any `opencode_*` call also invalidates it. The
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

**Schedule:** N = 3 per language in three blocks with rotated order (`matrix.sh`: block 1 Go,
Rust, TS; block 2 Rust, TS, Go; block 3 TS, Go, Rust). The schedule is resumable and stops on
the first rate-limit signal. Three runs per language is an exploratory, quota-bounded design. It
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
| Private suite | **72/72** |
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
   the matrix measures. If all three score 72/72, that is acceptable: correctness is a gate, and
   rule 3(b) must be met on tokens or wall time; otherwise the result is inconclusive (rule 5).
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
| Extension (rule 4: 2 languages × 2 runs at 2B) | 8 × B | +5,598,504 | +417,720 | +1,478,864 | +80.8 min |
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

These rules are fixed **before any matrix result exists**, for executive approval. Changing them
after results are seen invalidates the recommendation.

**Definitions.**
- A run *counts* if `valid` is true and `rate_limited` is false. Rate-limited runs are re-run.
  Invalid runs are re-run once; a second invalid run for a language is reported to the executive.
- Per language, take the **median** of counting runs for each metric; ranges are min to max.
- *Quota tokens* = input + output + reasoning + cache write + 0.1 × cache read.
- A failed build, test or start sets that run's suite score to what the suite measured (0 if it
  never started). Efficiency metrics use only runs that started.

**Role of correctness (executive decision, revision 2.1).** Correctness is a **gate, not a
differentiator**, and a ceiling of 72/72 for every language is an acceptable outcome. The
comparison between qualifying languages is carried by **tokens, agent time, runtime efficiency
and Workers deployability**.

**Rule 1 – gates.** A language qualifies only if (a) it has 3 counting runs, (b) its median
suite score is at least 65/72 (90%), and (c) at most one of its runs needed intervention.

**Rule 2 – score.** For each qualifying language, normalize every metric so that the best
qualifying language scores 1.0. For lower-is-better metrics the score is best/value.

| Weight | Component | Metric |
| --- | --- | --- |
| 35% | Tokens | median quota tokens |
| 25% | Agent time | median wall time |
| 15% | Runtime efficiency | geometric mean of normalized cold build, startup, idle RSS and `dist` size (local proxies, not Workers COGS) |
| 25% | Workers deployability | fixed scores from section 7: TS 1.0, Rust 0.7, Go 0.3 |

Correctness carries no weight once the gate is passed; it is reported only. **The
reallocation of its former 35% (to tokens 35, time 25, efficiency 15, deployability 25) is the
architect's proposal and needs executive approval before the matrix.**

**Rule 3 – recommend** the highest score only if all of these hold:
(a) its lead over the runner-up is at least **0.05**;
(b) the lead is **outside run-to-run variance**: the winner's min–max range beats the
runner-up's range without overlap on at least one of quota tokens or wall time;
(c) the lead survives a **sensitivity check**: the order stays the same with cache reads weighted
0 and weighted 1.0, and with deployability weighted 0.

**Rule 4 – extend once.** If (a) or (b) fails, run two more runs (N = 5) for the top two
languages only (blocks 4–5) and apply rules 1–3 again with N = 5 (gate (c) becomes at most one
run in five).

**Rule 5 – inconclusive.** The outcome is **"inconclusive"** exactly when one of these holds:
(i) no language passes the gates; (ii) after the rule 4 extension, the top two are still within
0.05 or their token and wall-time ranges still overlap (that is, the difference is within
run-to-run variance); or (iii) the order changes under the rule 3(c) sensitivity check. If
exactly one language passes the gates, it is recommended without scoring, and the report says
so. Equal correctness, including every language at 72/72, is **not** by itself inconclusive. When the outcome is inconclusive, the report gives the raw data and
says the benchmark does not separate the languages. The language decision then rests on
non-benchmark factors, chiefly Workers deployability. The benchmark must not be presented as
supporting a winner it did not produce.

**Rule 6 – one language.** Recommend a single backend language (AP-012: avoid gratuitous
language diversity).

## 9. Threats to validity

- **One model, one agent.** Results describe `claude-agent/sonnet` with the `bench` agent. A
  model change can reorder the languages.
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

1. Executive approves section 8 (weights, gates, inconclusive rule) and the section 7
   deployability scores, and decides on the shell-rule false positives (section 5, item 2).
2. `bash experiments/T-0004/private/validate-suite.sh` → `correct: 72/72`.
3. Confirm `rustc --version` reports 1.100.x (done: 1.100.1).
4. `bash experiments/T-0004/matrix.sh`, which is resumable and stops on rate limits.
5. After the matrix: commit `private/` and publish the suite with the results.
