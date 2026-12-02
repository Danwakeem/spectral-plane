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
