# T-0004: agent-effectiveness benchmark for backend language selection

Protocol, isolation evidence, pre-registered decision rule and cost projection:
[`docs/research/R-0002-language-benchmark-protocol.md`](../../docs/research/R-0002-language-benchmark-protocol.md).

| Path | Purpose |
| --- | --- |
| `task.md` | v2 language-neutral spec (rendered to `TASK.md` for the agent) |
| `prompt.txt` | Generic prompt, identical for every language |
| `languages.conf` | Language name and one setup line of the same shape per language |
| `agent/bench.md`, `agent/opencode.jsonc` | Harness-local agent and minimal config copied into the sandbox |
| `agent/probe.sh` | Isolation probe (cheap model); evidence in `results/probe/` |
| `run.sh` | One run for one language; aggregate row to `results/results.jsonl`; per-check logs to `private/runs/`; exit 75 on rate limits |
| `matrix.sh` | Fixed 9-slot schedule (N = 3 per language); invalid runs rerun once; stops on `results/STOP` or exit 75 and resumes |
| `score.sh` | The pre-registered decision rule, computed from `results/results.jsonl` alone |
| `tests/` | Fixture tests: `score.test.sh`, `parse-events.test.sh`, `matrix.test.sh` (no agent, no quota) |
| `control.sh` | Start, stop (SIGKILL), restart and MCP launch for the suite |
| `parse-events.sh` | Token, step and tool summary of an `opencode run --format json` stream |
| `private/` | 73-check suite, reference fixture and mutants, validator, per-run suite and server logs. Locked (`chmod 000`) during runs. Kept out of git until the matrix completed; **published by T-0006** (force-added past the `experiments/*/private/` ignore rule), so it must be replaced before any future scored benchmark. |
| `v1/` | Revision 1 spec, public 37-check suite and pilot (public sample, not used for scoring) |
| `results/` | `results.jsonl`, `measure-only.jsonl`, `runs/RUN_ID/` evidence, `probe/` |

```bash
bash experiments/T-0004/private/validate-suite.sh             # correct 73/73; broken, stub, version mutants lower
bash experiments/T-0004/agent/probe.sh                         # isolation probe (haiku; small quota)
bash experiments/T-0004/run.sh typescript --slot pilot         # one agent run (quota)
bash experiments/T-0004/run.sh go --measure-only DIR           # re-measure an implementation (no quota)
for t in experiments/T-0004/tests/*.test.sh; do bash "$t"; done  # harness fixture tests
bash experiments/T-0004/matrix.sh && bash experiments/T-0004/score.sh   # full matrix, then the decision
```

Requires `opencode`, `jq`, `curl`, `python3` (millisecond timer), `timeout`, `shasum`, and the
toolchain of the language under test. Run one benchmark at a time. If `results/STOP` exists, a
provider limit was hit: wait, delete it, and rerun `matrix.sh` to resume.
