# T-0004: agent-effectiveness benchmark for backend language selection

Protocol, threats to validity, cost projection and decision rule:
[`docs/research/R-0002-language-benchmark-protocol.md`](../../docs/research/R-0002-language-benchmark-protocol.md).

| File | Purpose |
| --- | --- |
| `task.md` | Language-neutral spec given to the implementing agent (rendered to `TASK.md`) |
| `prompt.txt` | The prompt, identical for every language |
| `languages.conf` | Language name and the one-line setup hint, the only per-language difference |
| `run.sh` | Harness: one run for one language; appends to `results/results.jsonl` |
| `parse-events.sh` | Token, step and tool summary of an `opencode run --format json` stream |
| `hidden/suite.sh` | Hidden black-box HTTP acceptance suite (37 checks). Never shown to the agent |
| `hidden/reference-server.mjs` | Validation fixture: `correct`, `broken` and `stub` modes |
| `hidden/validate-suite.sh` | Proves the suite discriminates (correct 37/37, broken 10/37, stub 1/37) |
| `results/` | `results.jsonl` (agent runs), `measure-only.jsonl` (harness tests), `runs/RUN_ID/` evidence |

```bash
bash experiments/T-0004/hidden/validate-suite.sh          # no agent, no quota, ~5 s
bash experiments/T-0004/run.sh typescript                 # one agent run (uses quota)
bash experiments/T-0004/run.sh go --measure-only DIR      # re-measure an implementation, no quota
```

Requirements: `opencode`, `jq`, `curl`, `python3` (millisecond timer), plus the toolchain of
the language under test. Run one benchmark at a time.
