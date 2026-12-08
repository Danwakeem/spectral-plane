---
task: T-0030
author: worker
---

**Work in progress, checkpointed on 2026-12-08.** The change is written and passes locally, but it is not fully verified. No PR is open and the status stays `in-progress`. Everything a new agent needs is below.

## Summary

`scripts/deploy-guard.test.sh` now runs its guard calls in parallel. On a 14-CPU Mac it took 53 s, down from 260 s, with 535 passed and 0 failed both times. `scripts/deploy-guard` is unchanged. CI has not yet measured the new suite.

## Baseline

### GitHub CI (before)

Ten successful `work-check` runs of 2026-12-08, on `ubuntu-latest` (image `ubuntu-26.04`). Suite time is the timestamp of the `deploy-guard.test:` summary line minus that of the `clean-scratch.test:` line, which is the suite just before it.

| Run | Seconds |
| --- | --- |
| 47981873521 | 257.2 |
| 47980508065 | 246.9 |
| 47980500940 | 158.8 |
| 47978533029 | 260.5 |
| 47978525880 | 209.8 |
| 47975114507 | 157.9 |
| 47974791001 | 222.4 |
| 47974787813 | 258.0 |
| 47973632854 | 211.5 |
| 47973624034 | 264.5 |

The median is about 235 s, so a 60% cut means about 94 s or less. To repeat it:

```bash
scripts/agent-gh run view RUN --repo Danwakeem/spectral-plane --log | grep -E '(clean-scratch|deploy-guard)\.test: '
```

The logs don't state the CPU count. The repository is public, so 4 vCPUs are expected, but that is unconfirmed. The new suite prints `running 533 cases, N at a time (M CPUs)`, so the first CI run will show it.

### This Mac (before)

14 CPUs, Homebrew bash 5.3. The suite took 260 s (`time`: 79 s user, 160 s system). A scratch copy of the suite timed each call:

| Part | Calls | Total | Per call |
| --- | --- | --- | --- |
| Guard runs | 532 | 239.5 s | 450 ms |
| Fixture rebuilds | 505 | 18.2 s | 36 ms |

### Profile of one guard run

An unmodified fixture (15 files), averaged over 8 runs of a scratch copy of the guard with `echo "$EPOCHREALTIME name"` after each section:

| Section | ms |
| --- | --- |
| `check_deploy_workflow` | 150 |
| per-file loop (`check_header_use`, `check_logging`, configs, `package.json`) | 78 |
| `check_time_budget` | 49 |
| `check_sdk_only_sources` | 41 |
| `check_deploy_configs` | 33 |
| rest of `check_workflows` | 27 |
| `check_header_closure` | 22 |
| `check_tofu` (`infra-guard`) | 13 |
| `check_view_assets`, `check_artifact_origin` | 9 |

The cost is process creation. `check_deploy_workflow` and `check_time_budget` are about half of a run: they re-run `grep | awk` over `deploy.yml` for each of 12 steps, plus several `printf | grep` pipelines per step.

## Approach and why

Guard runs were 92% of the time and fixtures 7%, so cheaper fixtures alone could not reach the target. Parallel running leaves the guard untouched, so it was tried first. The executive agreed, with these conditions:

- Don't change `scripts/deploy-guard` if parallel running reaches the target by itself. List the hot spots as a follow-up.
- If it falls short and one or two hot spots are small and clearly equivalent to fix, propose that to the executive with numbers **before** changing the guard. A guard change also triggers acceptance criterion 3.
- Don't let the number of workers depend on an unbounded value.
- The parent must know the expected labels in advance and fail unless each reports exactly once.
- No `eval` in the delivered code.

How the new harness works:

1. Cases are declared in order, as before. Each builds its fixture in its own directory, as a `cp -R` of a template built once. `passes` and `rejects` only queue the case, then leave the fixture directory so that later commands can't change it.
2. `min(online CPUs, 8)` workers split the queue by index. A worker runs the guard and records the output and exit status. It judges nothing.
3. The parent judges every queued case in order. Each needs exactly one result. An exit status of 125 or more (guard not started, or killed) is a failure, as is a worker that exits non-zero.
4. `EXPECTED_CHECKS=535` fails a run whose case list is shorter or longer than expected, for example an empty loop. It must be updated when cases are added. A committed list of labels was not used because of that upkeep, and because `shellcheck scripts/*` would reject a data file there.

Two cases needed small edits:

- "config outside the repository" now writes `../outside.jsonc`, since each fixture has its own parent directory.
- The "job limit 37 is within budget" check used to read the previous case's output. It is now `rejects LABEL MESSAGE ABSENT` and runs the guard again, so there are 533 guard runs instead of 532. The check count is still 535.

## Acceptance criteria

| # | State |
| --- | --- |
| 1. 60% faster in CI | **Not measured.** Local: 260 s to 53 s |
| 2. Every case still runs | Count is 535 before and after. **Label comparison still to do** |
| 3. Equivalence | Not required, as the guard is unchanged. Done anyway for the fixtures (below) |
| 4. At least 30 planted defects | **Not started** |
| 5. Failures are visible; deterministic | Designed for (above). **Not demonstrated** |
| 6. `ci-local` and CI | **Not run.** `shellcheck scripts/deploy-guard.test.sh` passes |

### Equivalence evidence (done)

The old and new suites each ran with a recording stand-in for the guard. For every call it logged the fixture's files (with checksums and symlink targets), the git index, the guard's exit status and its output. The sorted record checksums are identical except for one extra record in the new suite: the second run on the "job limit 37" fixture, whose record appears once in the old log and twice in the new. This also covers all 532 verdicts and messages. It ran on the committed version of the test file.

To replay it, put these two files in one scratch directory, `record-guard` as `bin/deploy-guard`:

```bash
#!/usr/bin/env bash
# bin/deploy-guard: logs what the guard was given and what it answered.
PRODUCTION_ORIGIN=https://speck.page
tree=$(
  find . -path ./.git -prune -o -print | LC_ALL=C sort | while IFS= read -r p; do
    if [ -L "$p" ]; then echo "L $p -> $(readlink "$p")"
    elif [ -f "$p" ]; then echo "F $p $(cksum <"$p")"
    else echo "D $p"; fi
  done
  echo "-- index"
  git ls-files --cached
)
out=$("$BASH" "$REAL_ROOT/scripts/deploy-guard" "$@" 2>&1)
status=$?
printf '%s\n-- status %s\n%s\n' "$tree" "$status" "$out" >"$(mktemp "$RECORDS/r.XXXXXXXX")"
printf '%s\n' "$out"
exit "$status"
```

```bash
#!/usr/bin/env bash
# run.sh SUITE WORKTREE NAME: run SUITE with the recording guard.
set -u
d=$(cd "$(dirname "$0")" && pwd)
suite=$1 wt=$2 name=$3
mkdir -p "$d/$name/records"
cp "$wt/scripts/smoke" "$d/bin/smoke"
while IFS= read -r line; do
  case $line in
    'HERE=$(cd '*) printf 'HERE=%s/bin\n' "$d" ;;
    'ROOT=$(dirname '*) printf 'ROOT=%s\n' "$wt" ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$suite" >"$d/$name/suite.sh"
REAL_ROOT=$wt RECORDS=$d/$name/records TMPDIR=/tmp bash "$d/$name/suite.sh"
for f in "$d/$name/records"/r.*; do cksum <"$f"; done | LC_ALL=C sort >"$d/$name/sums"
wc -l <"$d/$name/sums"
```

Then run `run.sh OLD_SUITE WORKTREE old` and `run.sh WORKTREE/scripts/deploy-guard.test.sh WORKTREE new`, and `diff old/sums new/sums`. `OLD_SUITE` is `git show origin/main:scripts/deploy-guard.test.sh` saved to a file.

### Case labels

`labels-before.tsv` in this folder lists the 532 guard checks of the old suite in order: kind, label and, for `rejects`, the expected message, tab-separated and quoted with `printf %q`. It was recorded by a copy of the old suite that wrapped `passes` and `rejects` with:

```bash
printf 'passes\t%q\n' "$1" >>"$LOGDIR/labels"                 # in passes
printf 'rejects\t%q\t%q\n' "$1" "$2" >>"$LOGDIR/labels"       # in rejects
```

The other three of the 535 checks don't call these: "parsed deploy.yml: step ids and conditions", "job limit 37 is within budget" and "deploy-guard and smoke name the same origin". Labels are not unique (for example "… with a second document" repeats), so compare the ordered lists. The expected difference in the new list is exactly one added line, for "job limit 37 is within budget".

## What is left, in order

1. Compare labels (criterion 2): in a scratch copy of the new suite, add `printf` lines like those above to `queue` (`$1` is the kind, `$2` the label, `$3` the message), then `diff` with `labels-before.tsv`.
2. Show that failures are seen (criterion 5), each on a scratch copy of the suite: a wrong expected message; a worker killed mid-run; a worker that exits early; a guard killed by a signal; a missing result and a duplicated one; an emptied loop (caught by `EXPECTED_CHECKS`). Confirm each prints the label and output and exits non-zero. Also check that interrupting the suite leaves no processes or temporary directory, and that a background worker does not run the parent's `EXIT` trap (it should not, and the passing run suggests so, but it was not tested on its own). Run the suite several times for determinism.
3. Plant at least 30 defects in a scratch copy of `scripts/deploy-guard`, spread over its rules, and show that the old and new suites both catch each (criterion 4). The old suite takes about 4 minutes per run here, so running old-suite defects concurrently will save time.
4. Run `TMPDIR=/tmp scripts/ci-local` (criterion 6).
5. Finish this file, set `status: in-review`, push, open the PR, confirm CI is green.
6. Measure the new suite over several CI runs, from the same two log lines (criterion 1), and note the CPU count it prints.
7. Report to the executive, who sends the reviewer. Don't merge before a passing verdict is relayed.

## How to verify

```bash
TMPDIR=/tmp bash scripts/deploy-guard.test.sh
shellcheck scripts/deploy-guard.test.sh
```

Output on the Mac:

```text
deploy-guard.test: running 533 cases, 8 at a time (14 CPUs)
deploy-guard.test: 535 passed, 0 failed
TMPDIR=/tmp bash scripts/deploy-guard.test.sh  101.97s user 247.70s system 657% cpu 53.184 total
```

## Limitations and follow-ups

- Follow-up, if parallel running is enough: cut processes in `check_deploy_workflow` and `check_time_budget`, about half of each guard run. This also speeds the guard in `deploy.yml`, though only by a fraction of a second there.
- No other shell suite has been checked for the same cause yet (scope item 3). From the ten CI logs, `infra-gate.test.sh` (about 30 to 47 s) is the next largest.
- All fixtures now exist on disk at once (505 small repositories) until the suite ends.

## Harness notes

- The shell scanner refused two harmless profiling commands as "dynamic-execution": one used `eval`, one set `PS4` for tracing. The executive's rule: if a refusal says how to rewrite a harmless command, do that and mention it; stop only for refusals that don't say why.
- The file tools can't write under `$TMPDIR`, so scratch files there are created from the shell. The executive confirmed that is fine.

## Proposals

none
