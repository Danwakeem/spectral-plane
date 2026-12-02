---
id: T-0004
title: Design and pilot an agent-effectiveness benchmark for backend language selection
status: in-progress
objective: INIT-002
assignee: architect
reviewer: reviewer
aps: [AP-012, AP-011, AP-007, AP-017, AP-009, AP-023, AP-025]
---

## Objective
Build a repeatable, mostly deterministic benchmark that measures how effectively our agents implement the same small Spectral capability in each candidate backend language. Validate it with one pilot run. The executive then runs the full matrix, and the founder chooses the backend language from the results (AP-012).

## Rationale
The backend language is one of two open decisions blocking INIT-003 (publish, view, revise across agents), the founder-approved first product objective. The cloud provider (T-0002, FDN-004) is the other. AP-012 requires an empirical choice based on agent time, tokens and correctness, not familiarity.

## Relevant decisions
- AP-012 Select languages empirically; standardize interfaces: the backend language is open. Typed APIs, MCP interfaces and capability contracts matter more than human familiarity. Evaluate agent time/tokens, correctness, computational efficiency, COGS and operability. Go, Rust and TypeScript are candidates, not decisions. Avoid gratuitous language diversity.
- AP-011 Optimize development feedback loops: evaluate tooling using task time, tokens, reliability, human intervention, environment provisioning and cleanup. Strong preference for fast local feedback.
- AP-007 Agent-first engineering environment: measure effectiveness rather than assuming it.
- AP-017: favor deterministic scripts for repeatable verification.
- AP-009 Capability-first architecture: one canonical capability with typed inputs/outputs, validation and authorization; HTTP, MCP and CLI are adapters.
- AP-023: subscription-backed inference within limits. Keep runs bounded; never bypass limits.
- AP-025: no charges or cloud resources.

## Scope
1. **Benchmark task spec** (`experiments/T-0004/task.md`): a language-neutral spec for the core of INIT-003 increment 1. It covers a `publish_artifact` capability (validate input: HTML size limit and title; store content plus metadata; return a stable ID and version), `get_artifact` (latest or a specific version) and `update_artifact` (new version, optimistic concurrency on the expected version). Use a local storage interface: in-memory or filesystem, no cloud. Include one HTTP adapter over the capabilities. The spec must be implementable in about 1–2 hours of agent work.
2. **Hidden acceptance suite**: a language-neutral black-box HTTP test script (portable Bash with `curl`, or another tool already present on the machine) that the implementing agent never sees. It scores correctness: pass count out of N, including edge cases (oversized input, version conflict, unknown ID, concurrent updates).
3. **Harness** (`experiments/T-0004/run.sh`): for a given language, it creates a fresh empty directory, runs `opencode run --agent worker -m <model> --format json --archived` with the task spec, and records wall time, the sum of `tokens` from `step_finish` events (input, output, reasoning, cache read and write), step count, and whether the agent asked for or needed intervention. It then starts the implementation and runs the hidden suite. Results append to a CSV or JSON file.
4. **Controls**: same model, prompt template, spec and machine for every language. Record toolchain versions. Write the language-specific setup hint (e.g. `go mod init`, `cargo new`, `npm init`) as one line per language so prompts otherwise stay identical. Specify N runs per language and why.
5. **Secondary measures** (deterministic where possible): cold build time, test runtime, binary or bundle size, idle memory, and a note on deployability to the T-0002 front-runner runtimes (Cloudflare Workers: TS native, Rust via Wasm, Go via Wasm or TinyGo; AWS Lambda: all three).
6. **Pilot**: execute the harness once for TypeScript only. Fix harness issues it exposes. Report the pilot's numbers as harness validation, not as results.
7. **Protocol report** (`docs/research/R-0002-language-benchmark-protocol.md`): method, threats to validity, the expected inference cost of the full matrix (from the pilot), and the decision rule you propose for turning results into a recommendation.

## Non-goals
- Don't run the full matrix; the executive schedules it after review, based on quota.
- No cloud deploys and no provider-specific runtime code in the benchmark task. Note deployability only.
- No new languages beyond Go, Rust and TypeScript unless you justify one in a sentence; even then, don't run it.
- Don't install toolchains or packages globally. Go, Cargo and Node are already present. If a required tool is missing, report it.

## Acceptance criteria
1. The task spec, hidden suite, harness and report exist at the paths above. The hidden suite is not referenced by, or reachable from, the prompt the implementing agent receives.
2. Running the hidden suite against a deliberately broken stub server yields a low score, and against a correct reference behaviour (which may be a minimal server you write for validation) yields the full score. Both are demonstrated.
3. The pilot ran end to end with real token, time and step numbers captured in the results file.
4. The report states the projected quota cost of the full matrix and a proposed decision rule weighing correctness, tokens, time, runtime efficiency and deployability.
5. Under the delivery rules in `work/README.md`, you own the PR: commit in your worktree, open the PR, address verification, and merge when green.

## Dependencies
None. The T-0002 outcome affects only the deployability notes.

## Budget / stopping condition
At most 120 agent steps for you, plus exactly one pilot `opencode run` (and one retry if the harness itself was at fault). Stop and report if the pilot exceeds 60 minutes or the provider signals rate limiting.

## Changes
None.
