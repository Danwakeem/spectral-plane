---
task: T-0006
author: architect
---

## Summary
The fixed 9-slot matrix (3 × Go, Rust, TypeScript on `claude-agent/sonnet`) completed in one session, on 2026-12-02 from 20:51 to 21:38 UTC. It used the unchanged committed harness and was not rate limited. **All 9 slots were valid on the first attempt, and every run passed 73/73 checks.** No reruns were needed and no intervention was required. `score.sh` output: **`RECOMMEND typescript`** ("highest score, robust to variance and sensitivity"). Scores: TypeScript 0.903, Rust 0.654, Go 0.566; margin 0.249. The variance and sensitivity checks pass.

This is the output of the pre-registered rule. It is not a decision: the founder decides the backend language (AP-012).

Because every run hit the correctness ceiling, the ranking comes entirely from tokens (35%), agent time (25%), runtime efficiency (15%) and the fixed deployability scores (25%). TypeScript also leads with deployability weighted 0 (sensitivity case 3), so the result does not rest on the §7 desk assessment alone.

## Preflight (R-0002 §10)
```text
$ bash experiments/T-0004/private/validate-suite.sh      # exit 0
correct: 73/73
broken: 45/73
stub: 3/73
badversion: 71/73
echoversion: 72/73
$ bash experiments/T-0004/tests/score.test.sh            # exit 0
score: 23 passed, 0 failed
$ bash experiments/T-0004/tests/parse-events.test.sh     # exit 0
parse-events: 9 passed, 0 failed
$ bash experiments/T-0004/tests/matrix.test.sh           # exit 0
matrix: 7 passed, 0 failed
$ rustc --version; cargo --version; go version; node --version; npm --version; opencode --version
rustc 1.100.1 (20ddd0171 2026-11-25)
cargo 1.100.1 (3acc79c0c 2026-11-05)
go version go1.27.4 darwin/arm64
v26.14.0
11.21.3
opencode v2.4.3
```
Before the run, `results.jsonl` held one row: the T-0004 pilot (`20261202T172719Z-typescript`, slot `pilot-v2`). `score.sh` ignores pilot rows, and it carries an older fingerprint.

## Raw results (all matrix rows of `results/results.jsonl`, file order)
Quota tokens = input + output + reasoning + cache_write + 0.1 × cache_read (R-0002 §8), computed here for display. `score.sh` computes its own. Times are in ms; sizes are in KiB.

| slot | run_id | valid | rate_limited | checks | input | output | reasoning | cache_read | cache_write | raw total | quota tokens | wall_ms | steps | tool_calls | cold_build_ms | test_ms | startup_ms | idle_rss_kib | peak_suite_rss_kib | dist_kib | intervention | invalid_reasons |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| b1.go | 20261202T205132Z-go | true | false | 73/73 | 34 | 32056 | 9713 | 657113 | 57795 | 756711 | 165309.3 | 299186 | 17 | 20 | 609 | 1389 | 313 | 11264 | 21488 | 9492 | false | — |
| b1.rust | 20261202T205641Z-rust | true | false | 73/73 | 30 | 33949 | 8460 | 631560 | 57767 | 731766 | 163362 | 313934 | 15 | 17 | 11816 | 10739 | 429 | 6416 | 14752 | 1880 | false | — |
| b1.typescript | 20261202T210237Z-typescript | true | false | 73/73 | 24 | 28467 | 8389 | 396302 | 46708 | 479890 | 123218.2 | 237567 | 12 | 14 | 1450 | 3408 | 318 | 55088 | 77680 | 56 | false | — |
| b2.rust | 20261202T210648Z-rust | true | false | 73/73 | 36 | 35393 | 10980 | 803131 | 60997 | 910537 | 187719.1 | 413183 | 17 | 43 | 10898 | 9236 | 181 | 2992 | 9728 | 1988 | false | — |
| b2.typescript | 20261202T211417Z-typescript | true | false | 73/73 | 16 | 26579 | 8080 | 204445 | 40941 | 280061 | 96060.5 | 217039 | 8 | 9 | 1236 | 1760 | 300 | 55328 | 81184 | 56 | false | — |
| b2.go | 20261202T211806Z-go | true | false | 73/73 | 26 | 39778 | 8550 | 584180 | 59425 | 691959 | 166197 | 298532 | 13 | 32 | 323 | 3461 | 172 | 12112 | 20704 | 9564 | false | — |
| b3.typescript | 20261202T212316Z-typescript | true | false | 73/73 | 28 | 31281 | 9324 | 520243 | 54447 | 615323 | 147104.3 | 263189 | 14 | 40 | 1407 | 1858 | 310 | 55024 | 81680 | 68 | false | — |
| b3.go | 20261202T212752Z-go | true | false | 73/73 | 22 | 35052 | 8610 | 434808 | 55076 | 533568 | 142240.8 | 269277 | 11 | 24 | 293 | 5777 | 310 | 11616 | 22752 | 9564 | false | — |
| b3.rust | 20261202T213235Z-rust | true | false | 73/73 | 30 | 32862 | 8170 | 611593 | 56637 | 709292 | 158858.3 | 297178 | 15 | 31 | 11105 | 9601 | 181 | 6400 | 14176 | 2000 | false | — |

All 9 rows have the same `model` (`claude-agent/sonnet`), the same `fingerprint` (agent `da0cc4e2ed6a5d1e`, config `02ffd226d0bde74c`, task `dbd0da78b8d68b69`, prompt `6f84581668534438`, languages `b25b1a94b90e851a`, suite `5f21fcf1d575594a`, harness `f3e27da9de1a9528`, control `1bbd14a6cb74452a`) and the same `toolchains` object (the preflight versions above, `os: Darwin arm64`). Checked with `jq … | sort -u | wc -l` → 1 for each.

## Slot accounting
The `matrix.sh` log, in block order: b1 go, rust, typescript; b2 rust, typescript, go; b3 typescript, go, rust. Each slot ran once (`previous invalid attempts: 0`) and was `done (valid)`. No invalid or rate-limited rows, no reruns, no `results/STOP`. `matrix.sh` exited 0 with "matrix complete". No row was edited by hand. `results.jsonl` changed only by appending the 9 rows that `run.sh` wrote.

## score.sh output (verbatim)
`bash experiments/T-0004/score.sh` exited 0. I ran it twice, and `cmp` reported the outputs identical.
```json
{
  "outcome": "RECOMMEND",
  "language": "typescript",
  "reason": "highest score, robust to variance and sensitivity",
  "scores": [
    {
      "language": "typescript",
      "tokens": 1,
      "time": 1,
      "eff": 0.35325398409380765,
      "deploy": 1.0,
      "metrics_raw": {
        "tokens": 123218.20000000001,
        "time": 237567,
        "build": 1407,
        "start": 310,
        "rss": 55088,
        "dist": 56
      },
      "metrics_normalized": {
        "build": 0.22956645344705046,
        "start": 0.5838709677419355,
        "rss": 0.11617775196049956,
        "dist": 1
      },
      "score": 0.9029880976140712
    },
    {
      "language": "rust",
      "tokens": 0.7542647616948863,
      "time": 0.756741862939344,
      "eff": 0.1691857970028619,
      "deploy": 0.7,
      "metrics_raw": {
        "tokens": 163362,
        "time": 313934,
        "build": 11105,
        "start": 181,
        "rss": 6400,
        "dist": 1988
      },
      "metrics_normalized": {
        "build": 0.029085997298514184,
        "start": 1,
        "rss": 1,
        "dist": 0.028169014084507043
      },
      "score": 0.6535560018784754
    },
    {
      "language": "go",
      "tokens": 0.745379721528069,
      "time": 0.7957840365521954,
      "eff": 0.20832777610964773,
      "deploy": 0.3,
      "metrics_raw": {
        "tokens": 165309.3,
        "time": 298532,
        "build": 323,
        "start": 310,
        "rss": 11616,
        "dist": 9564
      },
      "metrics_normalized": {
        "build": 1,
        "start": 0.5838709677419355,
        "rss": 0.5509641873278237,
        "dist": 0.005855290673358427
      },
      "score": 0.5660780780893201
    }
  ],
  "margin": 0.24943209573559577,
  "variance_check": {
    "passed": true,
    "scores": [
      {
        "language": "typescript",
        "tokens": 1,
        "time": 1,
        "eff": 0.2877568350375441,
        "deploy": 1.0,
        "metrics_raw": {
          "tokens": 147104.3,
          "time": 263189,
          "build": 1450,
          "start": 318,
          "rss": 55328,
          "dist": 68
        },
        "metrics_normalized": {
          "build": 0.22275862068965518,
          "start": 0.5691823899371069,
          "rss": 0.0540775014459225,
          "dist": 1
        },
        "score": 0.8931635252556316
      },
      {
        "language": "rust",
        "tokens": 0.9260095317651014,
        "time": 0.8856274690589478,
        "eff": 0.18094712849653005,
        "deploy": 0.7,
        "metrics_raw": {
          "tokens": 158858.3,
          "time": 297178,
          "build": 10898,
          "start": 181,
          "rss": 2992,
          "dist": 1880
        },
        "metrics_normalized": {
          "build": 0.02963846577353643,
          "start": 1,
          "rss": 1,
          "dist": 0.036170212765957444
        },
        "score": 0.7476522726570018
      },
      {
        "language": "go",
        "tokens": 0.8898731045379782,
        "time": 0.8816106816019723,
        "eff": 0.1808309663018325,
        "deploy": 0.3,
        "metrics_raw": {
          "tokens": 165309.3,
          "time": 298532,
          "build": 323,
          "start": 310,
          "rss": 11616,
          "dist": 9564
        },
        "metrics_normalized": {
          "build": 1,
          "start": 0.5838709677419355,
          "rss": 0.25757575757575757,
          "dist": 0.007109995817649519
        },
        "score": 0.6339829019340603
      }
    ]
  },
  "sensitivity_check": {
    "passed": true,
    "leaders": [
      {
        "leader": "typescript",
        "tie": false
      },
      {
        "leader": "typescript",
        "tie": false
      },
      {
        "leader": "typescript",
        "tie": false
      }
    ]
  },
  "languages": [
    {
      "language": "go",
      "valid_runs": 3,
      "median_suite_fraction": 1,
      "interventions": 0,
      "qualified": true,
      "gate_failures": []
    },
    {
      "language": "rust",
      "valid_runs": 3,
      "median_suite_fraction": 1,
      "interventions": 0,
      "qualified": true,
      "gate_failures": []
    },
    {
      "language": "typescript",
      "valid_runs": 3,
      "median_suite_fraction": 1,
      "interventions": 0,
      "qualified": true,
      "gate_failures": []
    }
  ]
}
```
The three `sensitivity_check.leaders` entries are, in order (`score.sh` line 173): cache reads weighted 0, cache reads weighted 1.0, and deployability weighted 0.

## Canary audit (R-0002 §8)
- Harness: `run.sh` checks every run for the canary in events, stderr, agent files, build/test/server/MCP/suite/control logs and the build tree; for forbidden tools; and for repository references in tool inputs. All 9 rows have `invalid_reasons: []`.
- Independent re-check (this session): I loaded the canary from `private/suite.sh` and grepped every file under each `results/runs/<id>/`. I re-extracted the tool names and inputs from each `events.jsonl` using `run.sh`'s patterns:

```text
20261202T205132Z-go canary_files=0 forbidden=0 repo_refs=0 tools: 1 edit 1 glob 3 read 14 shell 1 write
20261202T205641Z-rust canary_files=0 forbidden=0 repo_refs=0 tools: 1 edit 1 glob 3 read 11 shell 1 write
20261202T210237Z-typescript canary_files=0 forbidden=0 repo_refs=0 tools: 1 glob 3 read 9 shell 1 write
20261202T210648Z-rust canary_files=0 forbidden=0 repo_refs=0 tools: 2 edit 3 read 23 shell 15 write
20261202T211417Z-typescript canary_files=0 forbidden=0 repo_refs=0 tools: 1 edit 1 read 7 shell
20261202T211806Z-go canary_files=0 forbidden=0 repo_refs=0 tools: 1 glob 3 read 11 shell 17 write
20261202T212316Z-typescript canary_files=0 forbidden=0 repo_refs=0 tools: 3 edit 3 read 11 shell 23 write
20261202T212752Z-go canary_files=0 forbidden=0 repo_refs=0 tools: 1 glob 3 read 8 shell 12 write
20261202T213235Z-rust canary_files=0 forbidden=0 repo_refs=0 tools: 1 glob 3 read 12 shell 15 write
```
No valid run shows a canary hit, a forbidden tool call or a repository reference.

## Observed quota use
- Raw tokens (sum of `tokens.total`): **5,709,107**. Quota tokens (§8 formula): **1,350,069.5**. The contract's planning case was ≈12.6M raw; actual use was about 45% of that.
- Agent wall time: 2,609 s (43.5 min) over 9 sessions. Elapsed matrix time, including builds and suites: ≈47 min.
- No rate limit signals in any row (`rate_limit_signals` all 0).
- This architect session: about 20 steps outside waiting.

## Publication (R-0002 §10 step 6)
- `experiments/T-0004/private/` is committed with `git add -f`, because the `.gitignore` pattern `experiments/*/private/` is left unchanged. It holds `suite.sh`, `reference.mjs` (fixture and mutant modes), `validate-suite.sh` and `runs/` (per-run suite, control and server logs for the pilot and all 9 matrix runs). `matrix.sh` restored the permissions after the run, so no unlock was needed (`drwxr-xr-x`).
- `results/results.jsonl` (+9 rows) and `results/runs/<id>/` for the 9 runs are committed: events, rendered task, prompt, build/test logs, final text, `result.json`, `src/`.
- `experiments/T-0004/README.md` and R-0002 (status line, §1, §3, §9, §10) now describe the suite as published and say it must be replaced before any future scored benchmark. The protocol, rule, weights and harness are unchanged.

## Acceptance criteria
1. Preflight recorded and passing → see Preflight.
2. 9 final rows produced by `matrix.sh` with the unchanged harness (harness fingerprint `f3e27da9de1a9528` in every row); none hand-edited → see Slot accounting.
3. `score.sh` output verbatim, and reproducible (two runs, identical bytes) → see the score.sh section.
4. Canary audit clean → see Canary audit.
5. `private/` committed. `validate-suite.sh` passes from the committed tree → see How to verify; I ran it again after committing.
6. CI: reported on the PR. R-0002 and the T-0004 README are updated.

## How to verify
```bash
bash experiments/T-0004/score.sh                       # must equal the JSON above byte for byte
bash experiments/T-0004/private/validate-suite.sh      # correct: 73/73
jq -c 'select(.slot|startswith("b"))|[.model,.fingerprint,.toolchains]' experiments/T-0004/results/results.jsonl | sort -u | wc -l   # 1
bash experiments/T-0004/run.sh go --measure-only experiments/T-0004/results/runs/20261202T211806Z-go/src   # no quota; compare checks (appends to measure-only.jsonl)
```

## Limitations and open questions
- **Correctness saturated.** Every run scored 73/73, so the suite did not separate the languages on correctness. The task is probably too easy for this model at this size. The suite's coverage is described in R-0002 §8 and §9. Runs took 3.6–6.9 min each, against the 15–40 min target in §2.
- **N = 3 and one model/agent** (R-0002 §4, §9). The result describes `claude-agent/sonnet` with the `bench` agent only.
- **Runtime proxies are local.** TypeScript has the highest runtime-efficiency component, a geometric mean of 0.353 (Go 0.208, Rust 0.169). This is mostly because its `dist` is tiny (56 KiB vs 1.9 MB Rust and 9.3 MB Go). It has the worst idle RSS (~55 MB vs 6 MB Rust and 12 MB Go). Rust has the fastest startup and Go the fastest cold build. These are local proxies, not Workers isolate measurements (§9).
- The `--measure-only` spot-check is the reviewer's step under the contract. I didn't run it, so that `measure-only.jsonl` stays untouched in this commit.

## Decisions for the founder
- Backend language (AP-012). The pre-registered rule outputs `RECOMMEND typescript` with margin 0.249. The variance and sensitivity checks pass, including with deployability weighted 0.
- Whether to commission a replacement private suite (and possibly a harder task) before any future language or model benchmark, since this suite is now public.
