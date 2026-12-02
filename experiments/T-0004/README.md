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
| `run.sh` | One run for one language; appends to `results/results.jsonl`; exit 75 on rate limits |
| `matrix.sh` | 3 × 3 rotated, resumable schedule; stops on `results/STOP` or exit 75 |
| `control.sh` | Start, stop (SIGKILL), restart and MCP launch for the suite |
| `parse-events.sh` | Token, step and tool summary of an `opencode run --format json` stream |
| `private/` | **Gitignored, unpublished** 72-check suite, reference fixture, validator. Commit after the matrix. |
| `v1/` | Revision 1 spec, public 37-check suite and pilot (public sample, not used for scoring) |
| `results/` | `results.jsonl`, `measure-only.jsonl`, `runs/RUN_ID/` evidence, `probe/` |

```bash
bash experiments/T-0004/private/validate-suite.sh             # correct 72/72, broken 44/72, stub 3/72
bash experiments/T-0004/agent/probe.sh                         # isolation probe (haiku; small quota)
bash experiments/T-0004/run.sh typescript --slot pilot         # one agent run (quota)
bash experiments/T-0004/run.sh go --measure-only DIR           # re-measure an implementation (no quota)
bash experiments/T-0004/matrix.sh                              # full matrix, after executive approval
```

Requires `opencode`, `jq`, `curl`, `python3` (millisecond timer), `timeout`, `shasum`, and the
toolchain of the language under test. Run one benchmark at a time. If `results/STOP` exists, a
provider limit was hit: wait, delete it, and rerun `matrix.sh` to resume.
