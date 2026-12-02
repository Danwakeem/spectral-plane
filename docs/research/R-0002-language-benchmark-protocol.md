# R-0002: Agent-effectiveness benchmark protocol for backend language selection

- Task: T-0004 (INIT-002). Author: architect agent. Date: 2026-12-02.
- Status: **protocol plus harness validation only.** The single TypeScript pilot validates the
  harness. Its numbers are not a language result and must not be compared with anything (AP-012).
- Inputs to: the founder's backend language decision (AP-012). This report recommends a method,
  not a language.

## 1. What is measured

AP-012 asks for an empirical choice based on agent time, tokens, correctness, computational
efficiency, COGS and operability. AP-011 adds reliability and human intervention. The benchmark
measures each one directly with a deterministic script (AP-017):

| Measure | How | Source |
| --- | --- | --- |
| Correctness | Hidden black-box HTTP suite, 37 checks | `hidden/suite.sh` |
| Tokens | Sum of `part.tokens` over `step_finish` events: input, output, reasoning, cache read, cache write | `parse-events.sh` |
| Agent time | Wall clock around `opencode run` | `run.sh` |
| Steps, tool calls, tool errors | Counted from the event stream | `parse-events.sh` |
| Intervention needed | True if the session exits non-zero or times out, hits the 100-step cap, tries the `question` tool, or the result does not build, test and start from a clean copy | `run.sh` |
| Cold build time | `build.sh` on a clean copy of the source (no `node_modules`, `target`, `dist`) | `run.sh` |
| Test runtime | `test.sh` on that copy | `run.sh` |
| Deployable size | `du -sk dist/` (spec: everything needed to run except the language runtime) | `run.sh` |
| Startup time | `start.sh` until `/healthz` answers | `run.sh` |
| Memory | RSS of the server process tree, idle (2 s after start) and after the suite | `run.sh` |
| Deployability | Desk analysis per runtime (section 7) | this report |

## 2. The benchmark task

`experiments/T-0004/task.md` is a language-neutral spec of the core of INIT-003 increment 1
("publish, view, revise across agents"):

- Capability core (AP-009): `publish_artifact`, `get_artifact` (latest or a version),
  `update_artifact` (optimistic concurrency on `expected_version`) and `list_versions`, with
  typed inputs and outputs and no HTTP types in their signatures.
- A storage interface with an in-memory implementation. Version history is append-only.
- One HTTP adapter with a fixed JSON API and error envelope.
- Validation edge cases that are cheap to get wrong: the 1 MiB HTML limit counts UTF-8 bytes,
  titles are trimmed and limited to 200 code points, `expected_version` must be a JSON integer,
  and validation takes precedence over 404, which takes precedence over 409.
- A run contract (`build.sh`, `start.sh`, `test.sh`, `dist/`) so the harness can measure every
  language the same way.

The contract sized it for 1–2 hours of agent work. The pilot finished in under two minutes (section 5).

## 3. Hidden acceptance suite

`experiments/T-0004/hidden/suite.sh` is portable Bash with `curl` and `jq` (bash 3.2 and 5).
It makes 37 checks:

| Area | Checks |
| --- | --- |
| Health, publish, content type, title trimming, byte-exact round trip (Unicode, quotes, tabs, `<script>`) | 5 |
| Publish validation: missing, blank, 201- and 200-character titles; empty and non-string HTML; malformed JSON | 7 |
| Size limit: exactly 1,048,576 bytes accepted; 1,048,577 bytes rejected; 524,289 two-byte characters rejected (bytes, not characters) | 3 |
| Unknown id, unknown id's versions, unknown route | 3 |
| Update: new version, title kept and changed, latest read, immutable history, version list, version 99/`abc`/`0` | 9 |
| Update errors: stale version (409 with `current_version`), unknown id, validation before 404, missing or string `expected_version`, oversized HTML, no version created on rejection | 7 |
| Concurrency: 10 racing PUTs on one version (exactly one wins); 20 concurrent publishes (distinct IDs); 5 writers × 4 read-modify-write updates with retry (no lost update, versions 1..21 contiguous) | 3 |

**Isolation.** The agent runs in a fresh `mktemp -d` directory outside the repository. It gets
only `TASK.md` (the rendered spec), the prompt, and the repository's `worker` agent definition and
permission rules. That definition denies `external_directory`, so file tools cannot leave the
directory. The harness refuses to run if the prompt or `TASK.md` mentions the hidden suite. It
runs the suite only after the session ends, and counts any event that mentions the suite or the
repository path (`hidden_suite_exposure_matches`, expected 0). The shell tool could still read
an absolute path, but nothing the agent sees names one.

**Validation (acceptance criterion 2).** `hidden/validate-suite.sh` runs the suite against a
dependency-free reference server (`hidden/reference-server.mjs`) in three modes:

```text
correct: 37/37
broken:  10/37  (no size limit, characters not bytes, last write wins, latest version only, untrimmed titles, errors as 500)
stub:     1/37  (200 {} for every request)
```

The reference server is a test fixture written in JavaScript because Node was the quickest
dependency-free option. It is not a benchmark entry and it implies no language preference.

## 4. Controls

| Control | Value |
| --- | --- |
| Model | `claude-agent/sonnet`, pinned with `-m` (the worker's configured default, made explicit) |
| Agent | `worker` (repository definition copied verbatim; 100-step cap; `question` denied; `external_directory` denied) |
| Prompt | `prompt.txt`, identical for every language |
| Spec | `task.md`, identical except `{{LANGUAGE}}` and one setup-hint line from `languages.conf` |
| Setup hints | Go: `go mod init artifacts`; Rust: `cargo init --name artifacts`; TypeScript: `npm init -y` |
| Permissions | Repository `opencode.jsonc` rules copied verbatim; `--auto` so headless runs never block on a prompt |
| Machine | One machine (Darwin arm64); toolchain versions recorded in every result line |
| Session cap | 60 minutes (`timeout`) |
| Measurement | Clean copy of the source, warm dependency caches, random free port |

**Runs per language: N = 3, interleaved** (Go, Rust, TS, Go, Rust, TS, ...), 9 runs in total.
One run cannot separate a language effect from sampling noise in agent behaviour. Three runs give
a median and a range at a cost the quota can absorb (section 6), and interleaving spreads
time-of-day provider variance across languages. Sequential rule: if two languages' correctness
or token ranges overlap and the decision rule (section 8) depends on which one is ahead, run two
more for those two languages only (N = 5) before recommending.

**Toolchains recorded on this machine (2026-12-02):** go1.27.4, rustc/cargo 1.63.0, Node
v26.14.0 with npm 11.21.3, opencode v2.4.3.

## 5. Pilot (harness validation, TypeScript, one run)

Run `20261202T165701Z-typescript`, `claude-agent/sonnet`, recorded in
`experiments/T-0004/results/results.jsonl`, with evidence in `results/runs/20261202T165701Z-typescript/`
(events, source, build, test, server and suite logs).

| Measure | Value |
| --- | --- |
| Agent wall time | 100.8 s |
| Steps / tool calls / tool errors | 5 / 4 (all `shell`) / 0 |
| Tokens | input 10, output 11,691, reasoning 3,211, cache read 252,709, cache write 71,073; **total 338,694** |
| Hidden suite | **37/37** |
| Intervention needed | No (exit 0, built, tested and started from a clean copy; no `question` attempts) |
| Hidden-suite exposure matches | 0 |
| Cold build / tests / startup | 1.39 s / 0.94 s / 281 ms |
| `dist/` size | 24 KiB (zero runtime dependencies; `typescript` and `@types/node` as dev dependencies) |
| RSS idle / after suite | 54,480 KiB / 78,512 KiB |

The agent produced a capability core, a storage interface with an in-memory store, a thin
`node:http` adapter, 12 `node:test` tests, and `NOTES.md` listing its judgment calls.

**What the pilot exposed:**

1. **Ceiling effect (design issue, not fixed).** The task took 101 seconds, not the intended
   1–2 hours, and scored full marks on the first attempt. If Go and Rust also score 37/37, the
   correctness term carries no signal, and the ranking falls to tokens, time and runtime
   efficiency. This is still a usable result, but a weaker one. Section 10 asks for a decision
   on whether to make the task harder before the matrix runs.
2. **Steps undercount work.** The agent batched whole files into four shell heredocs, so
   `steps` (5) says little. Use output tokens and tool calls instead. The decision rule does
   not use steps.
3. **Measurement noise.** Re-measuring the same source (`--measure-only`) gave a cold build of
   2.01 s against 1.39 s, while the suite score (37/37) and startup (284 ms) were stable. Treat
   build-time differences under about 50% as noise.
4. **Harness bugs fixed after the pilot (none affected the pilot's numbers):** `--measure-only`
   left an empty run directory, and the outside-the-repository guard wrongly blocked
   `--measure-only` on a directory inside the repository. Both are fixed, and the fixed
   measurement path was re-run on the pilot's source with the same result. No retry of the
   agent run was needed.

## 6. Projected cost of the full matrix

Assumptions (stated so they can be recomputed):

- A = one pilot-sized run = 338,694 total tokens (14,902 output plus reasoning; 252,709 cache
  read; 71,073 cache write) and 101 s of agent time.
- Base case: every run costs about A. Planning case: TypeScript ×1, Go ×2, Rust ×3 per run.
  Go and Rust may loop more on compile errors; this multiplier is a guess, not a measurement.
- 3 runs per language (9 runs). Measurement adds about 10 s per run and no inference.

| Case | Arithmetic | Total tokens | Of which output + reasoning | Agent time |
| --- | --- | --- | --- | --- |
| Base | 9 × 338,694 | 3,048,246 | 9 × 14,902 = 134,118 | 9 × 101 s ≈ 15 min |
| Planning | (3×1 + 3×2 + 3×3) = 18 × 338,694 | 6,096,492 | 18 × 14,902 = 268,236 | 18 × 101 s ≈ 30 min |
| Extra runs (sequential rule, 2 languages × 2 runs, at 2A) | 4 × 2 × 338,694 | +2,709,552 | +119,216 | +13.5 min |
| Hard ceiling (every run hits the 60-minute cap) | not estimable from tokens | n/a | n/a | 9 h |

Most of the token volume is cache reads (75% in the pilot), which cost far less subscription
quota than fresh input or output. The subscription's actual quota limits are not known to this
agent, so the result cannot be stated as a percentage of the plan. **Recommendation:** budget
for the planning case (about 6.1 M tokens, 0.27 M of them output, 30 minutes of agent time) and
run the 9 runs one at a time, stopping on the first rate-limit signal (AP-023).

## 7. Deployability to the T-0002 front-runner runtimes

Verified facts (retrieved 2026-12-02):

- Cloudflare Workers lists JavaScript, TypeScript, Python and Rust as first-class languages, and
  supports other languages, including Go, through WebAssembly.
  <https://developers.cloudflare.com/workers/languages/>
- AWS Lambda provides managed Node.js runtimes (`nodejs24.x`, `nodejs26.x`, among others). Go
  and Rust run on the OS-only runtime `provided.al2023` as native binaries that include a
  runtime interface client. Lambda provides those clients for Rust and Go.
  <https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html>

Assessment (inference, not measured):

| Language | Cloudflare Workers | AWS Lambda |
| --- | --- | --- |
| TypeScript | Native. The HTTP adapter must target the Workers `fetch` handler, not `node:http`; the capability core ports unchanged if it avoids Node-only APIs. | Managed runtime. A Node HTTP server needs an adapter or Lambda Web Functions. |
| Rust | First-class through `workers-rs` compiled to Wasm. Crates must build for `wasm32`; tokio-based servers do not. | `provided.al2023` binary with the Rust runtime client. |
| Go | Wasm only (Go or TinyGo). Not first-class; binary size and standard-library gaps are risks. | `provided.al2023` binary with the Go runtime client. |

The benchmark measures a local HTTP server, so it says nothing about Workers' Wasm path.
If T-0002 picks Workers, a follow-up should port each language's capability core to the Workers
adapter and record the effort. That port is out of scope here.

## 8. Proposed decision rule

1. **Gates.** A language qualifies only if (a) its median hidden-suite score is at least 34/37
   (about 92%), (b) at most one of its three runs needed intervention, and (c) it has a supported
   path to the runtime T-0002 selects (section 7).
2. **Score** each qualifying language using medians. Each metric is normalized so the best
   language scores 1.0 and the others score best/value (or value/best for correctness):

   | Weight | Metric | Why |
   | --- | --- | --- |
   | 35% | Correctness: median suite score, minus 0.1 for each run needing intervention | Wrong code costs more than slow code (AP-012, AP-011) |
   | 20% | Tokens: median total tokens, with cache reads at 0.1× weight (they cost much less quota) | Quota is the binding constraint (AP-023) |
   | 15% | Agent wall time | Feedback-loop speed (AP-011) |
   | 15% | Runtime efficiency: geometric mean of cold build, startup, idle RSS and `dist` size ratios | COGS and operability (AP-012) |
   | 15% | Deployability to the T-0002 choice: 1.0 first-class, 0.6 supported with an adapter, 0.3 Wasm-only and not first-class | Operability |

3. **Recommend** the highest score. If the top two are within 0.05, recommend the one with
   better correctness, and report both. If T-0002 is still undecided, report scores for both
   runtimes.
4. Recommend one backend language. AP-012 says to avoid gratuitous language diversity.

The weights are a proposal. The founder may change them before the matrix runs, but should not
change them after seeing results.

## 9. Threats to validity

- **One model, one agent.** The results describe `claude-agent/sonnet` driving the `worker`
  agent, not "agents" in general. A model change can reorder the languages.
- **Stale Rust toolchain.** The machine's stable Rust is 1.63.0 (August 2022). Many current
  crates (recent tokio, axum, serde ecosystems) require a much newer compiler, so the matrix
  would penalize Rust for the environment, not the language. **This must be fixed before the
  matrix** (section 10). Go 1.27 and Node 26 are current.
- **Small N.** Three runs per language detect only large differences. The sequential rule in
  section 4 limits wrong calls but does not eliminate them.
- **Spec authorship.** The author also wrote a JavaScript reference server, so the spec's
  phrasing may lean toward JavaScript idioms. Mitigation: the spec uses language-neutral JSON and
  HTTP semantics, and the suite only checks HTTP behaviour.
- **Agent prompt.** The `worker` definition is written for repository tasks (worktrees, PRs). The
  benchmark prompt says this is a standalone task, but the extra instructions cost tokens and may
  confuse the agent. The effect is the same for every language.
- **Global plugin.** The user-level OpenCode config loads the `ponytail` plugin, which steers
  toward minimal solutions. It applies equally to every language but affects absolute numbers.
- **Warm caches.** Cold build uses warm module caches (`~/go/pkg/mod`, `~/.cargo/registry`, npm
  cache). This favours languages with heavy dependency downloads less than a truly cold CI build
  would penalize them.
- **What the suite cannot see.** It does not grade the AP-009 structure (core versus adapter),
  test quality or code readability. The source of every run is kept in `results/runs/*/src` for
  a reviewer rubric if the founder wants one.
- **Memory measurement.** RSS includes the language runtime (for example Node's V8 heap), which
  is the right number for COGS on a VM or Lambda but not on Workers.
- **Provider variance.** Latency and rate limits vary by time of day. Interleaving runs spreads
  this but does not remove it.

## 10. Before running the matrix

1. Update the Rust toolchain to current stable. This is a local, user-level `rustup update`, but
   the contract forbids toolchain installs by this task, so it needs an executive or founder
   decision.
2. Decide on the ceiling effect (section 5): either run the matrix on this task (cheap; ranks
   mainly on efficiency), or first add harder, AP-009-relevant requirements and re-pilot. Candidates:
   filesystem storage that must survive a server restart (the harness can restart it), a second
   adapter (CLI or MCP) over the same core, and per-agent authorization on update. Any change
   needs a new pilot, because this pilot validates only the current spec.
3. Confirm the weights in section 8.
4. Run `experiments/T-0004/hidden/validate-suite.sh` (expects `correct 37/37`).
5. Run `experiments/T-0004/run.sh {go,rust,typescript}` interleaved, 3 times each, one at a
   time (they share ports and CPU).
