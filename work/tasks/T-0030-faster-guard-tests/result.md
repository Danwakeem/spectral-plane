---
task: T-0030
author: worker
---

Two worker sessions: the first wrote the change and checkpointed it, the second verified it and, after review rounds 1 and 2 (verdict: fail), fixed how results are recorded and judged. All on 2026-12-08.

## Summary

**In CI the final code takes a median 115.2 s against 234.6 s before, 50.9% less (four runs). The 60% target is not shown for the final code;** the executive accepted that (contract, "Changes").

`scripts/deploy-guard.test.sh` now runs its guard calls in parallel. On a 14-CPU Mac it takes 53 to 60 s, down from 260 s, with 535 passed and 0 failed both times. `scripts/deploy-guard` is unchanged.

One gap remains, which the suite on `main` also has: a guard that prints the expected message and then aborts with an ordinary failure status passes a `rejects` case. See "Limitations and follow-ups".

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

The median is about 235 s, so a 60% cut means about 94 s or less.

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

Guard runs were 92% of the time and fixtures 7%, so cheaper fixtures alone could not reach the target. Parallel running leaves the guard untouched, so it was tried first. The executive agreed, on condition that the guard stays unchanged if this reaches the target, the worker count is bounded, the parent knows the expected cases and fails unless each reports exactly once, and the delivered code has no `eval`.

How the new harness works:

1. Cases are declared in order, as before. Each builds its fixture in its own directory, as a `cp -R` of a template built once. `passes` and `rejects` only queue the case, then leave the fixture directory so that later commands can't change it.
2. `min(online CPUs, 8)` workers split the queue by index. A queue entry holds a number given when the case was queued and its fixture directory. A worker captures the output and exit status of the guard run on the entry's directory, writes the output to a file, then a record `INDEX STATUS CRC SIZE`. `CRC SIZE` is `cksum` of the status, the entry it ran and the captured output, taken from memory, not from the file. A worker judges nothing.
3. The parent accepts only a complete, well-formed result. A report file may hold only digits, spaces and newlines, and must end with a newline; this is checked on the bytes, because `read` drops NULs. A record must have a known case number, a status from 0 to 255 without zero padding, and two numbers. Each case needs exactly one record, its output file, and a checksum that matches the status, the entry of the case being judged and the bytes of the file. So a result filed under another case fails. Anything else fails too. A status of 125 or more (guard not started, or killed by a signal) is a failure; a status from 1 to 124 is taken as the guard's own rejection, even if it aborted (see "Limitations and follow-ups"), as is a worker that exits non-zero. `judge` compares the status only as text, so a failed comparison can't lead to a pass.
4. `EXPECTED_CHECKS=535` fails a run whose case list is shorter or longer than expected, for example an empty loop. It must be updated when cases are added. A committed list of labels was not used because of that upkeep, and because `shellcheck scripts/*` would reject a data file there.

**Threat model** (contract, "Changes"). In scope: accidents between a guard run and its verdict, that is, a worker that crashes, is killed or stops early; a guard that can't be started or is killed by a signal; a result that is lost, cut short, damaged, repeated or filed under another case; and a shorter case list. Out of scope: results deliberately forged to be consistent, and edits to the judging code, which show in the diff. A guard that aborts with a status from 1 to 124 was in scope until review round 3 showed that it is not caught; the founder approved recording it as a gap instead.

**Limits.** `cksum` is a 32-bit CRC, so some other damage could in principle leave it unchanged. For misfiled results this was checked: the 533 entries give 533 distinct checksums, and as the CRC is linear, that holds whatever the output is. Separately from damage, NUL bytes and trailing newlines in the **guard's own output** are dropped when the worker captures it, as the old suite's `$(...)` dropped them. Bytes added to a result file afterwards are damage and fail.

Two cases needed small edits:

- "config outside the repository" now writes `../outside.jsonc`, since each fixture has its own parent directory.
- The "job limit 37 is within budget" check used to read the previous case's output. It is now `rejects LABEL MESSAGE ABSENT` and runs the guard again, so there are 533 guard runs instead of 532. The check count is still 535. The new form is stricter: it also requires a rejection with the header message.

## Acceptance criteria

| # | State |
| --- | --- |
| 1. 60% faster in CI | **Not shown for the final code:** 50.9% less (median of four runs). Accepted by the executive (contract, "Changes") |
| 2. Every case still runs | 535 checks before and after; ordered labels match, with one expected added line |
| 3. Equivalence | Not required, as the guard is unchanged. Done anyway for the fixtures |
| 4. At least 30 planted defects | 39 valid defects, each caught by both suites (38 in the full run, 1 added in review round 1) |
| 5. Failures are visible; deterministic | 47 injections by `faults.sh`, each fails the run; 2 controls pass. **One gap, also on `main`:** a guard that aborts after printing the expected message (see "Limitations and follow-ups") |
| 6. `ci-local` and CI | See "`ci-local`" and "CI timings" |

### Case labels (criterion 2)

`labels-before.tsv` lists the 532 guard checks of the old suite in order: kind, label and, for `rejects`, the expected message, tab-separated and quoted with `printf %q`. The same two `printf` lines were added to `queue` in a scratch copy of the new suite:

```bash
printf 'passes\t%q\n' "$2" >>"$LOG"          # in queue, when $1 is passes
printf 'rejects\t%q\t%q\n' "$2" "$3" >>"$LOG" # otherwise
```

The new list has 533 lines. The whole difference:

```text
242a243
> rejects	job\ limit\ 37\ is\ within\ budget	differ\ from\ the\ required\ header
```

The other two of the 535 checks ("parsed deploy.yml: step ids and conditions" and "deploy-guard and smoke name the same origin") don't call the guard and are unchanged.

### Fixture equivalence (criterion 3, not required)

The old and new suites each ran with a recording stand-in for the guard. For every call it logged the fixture's files (with checksums and symlink targets), the git index, the guard's exit status and its output. The sorted record checksums are identical except for one extra record in the new suite: the second run on the "job limit 37" fixture, whose record appears once in the old log and twice in the new. This covers all 532 verdicts and messages.

To replay it, put these two files in one scratch directory, the first as `bin/deploy-guard`:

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
REAL_ROOT=$wt RECORDS=$d/$name/records TMPDIR=$d/$name bash "$d/$name/suite.sh"
for f in "$d/$name/records"/r.*; do cksum <"$f"; done | LC_ALL=C sort >"$d/$name/sums"
wc -l <"$d/$name/sums"
```

Then run `run.sh OLD_SUITE WORKTREE old` and `run.sh WORKTREE/scripts/deploy-guard.test.sh WORKTREE new`, and `diff old/sums new/sums`. `OLD_SUITE` is `git show origin/main:scripts/deploy-guard.test.sh` saved to a file.

### Planted defects (criterion 4)

`defects.txt` holds 47 defects, each one rule weakened or removed in the guard. `defects.sh` plants each in its own copy of HEAD, checks that the text occurs exactly once, changes the guard and passes `bash -n`, and runs the old and new suites against it. `defects-report.txt` is the output of the full run of 46, with both exit statuses and the failing labels per defect.

```text
defects: 38 valid, 8 missed, 0 invalid or regressed
```

- **Control** (unchanged guard): both suites pass.
- **38 valid:** both suites exit 1, both ran all 535 checks, every failure in the old suite is a violation let through or an expected message gone, and the new suite fails every case the old one failed.
- **One difference:** for `header-unchecked` the new suite also fails "job limit 37 is within budget" (the stricter form above).
- **Rules covered:** deploy workflow shape and steps (11), time budget (2), other workflows (2), missing `deploy.yml`, Wrangler config rules (3), dev flags and selected configs (3), `package.json` scripts (1), header module and its use (4), first import and console (3), static assets (4), SDK-only headers, artifact origin, TOML configs, missing header module.
- **Classification:** the first version of the runner called three of the 38 invalid. Two have labels that span two lines, which its line filter misread. In the third (`second-document-allowed`), `jq` reports an error on a fixture whose second document is `1`, once the one-object rule no longer stops there. The filter was corrected and the same logs reclassified with `REPORT_ONLY=1`. On a doctored copy of the logs, the corrected filter still rejects a "should pass" failure, a shell error, a failure only the old suite reports and a suite that stops early.

**Replay after review round 1** (head `6e94b22`, `defects-sample-report.txt`). The full run used the suite before the judging fix. The fix changes only how results are recorded and judged, so a sample was replayed, not all: `header-unchecked`, `budget-ignores-rollback`, `workflow-run-allowed`, `second-document-allowed`, `unlisted-config-allowed`, `header-use-unchecked`, `first-import-unchecked`, `asset-headers-unchecked`, `origin-prefix-only`, and the new `budget-misfires-at-37`.

```text
defects: 10 valid, 0 missed, 0 invalid or regressed
```

`budget-misfires-at-37` makes the guard also report a time budget at 37 minutes. Only the check that a message is absent catches it, in both suites.

**Replay after review round 2** (head `bd214e9`, `defects-sample2-report.txt`): `step-definition-unchecked`, `budget-misfires-at-37`, `name-prefix-unchecked`, `header-allowlist-unchecked` and `asset-symlink-allowed`.

```text
defects: 5 valid, 0 missed, 0 invalid or regressed
```

**Eight defects survive both suites.** These gaps existed before this task and are listed under follow-ups. A survivor means no case needs that rule; some may be covered by another rule that rejects the same input.

| Defect | What no case requires |
| --- | --- |
| `tabs-allowed` | the tab and carriage-return message |
| `reusable-workflow-allowed` | refusing local or reusable workflows |
| `u-escape-allowed` | refusing `\u` escapes in a workflow |
| `infra-guard-ignored` | `deploy-guard` failing when `infra-guard` fails |
| `preview-bucket-unchecked` | the prefix on `preview_bucket_name` |
| `login-script-allowed` | refusing a `login` script |
| `dev-vars-suffix-allowed` | refusing `.dev.vars.*` files |
| `no-config-allowed` | failing a tree with no Wrangler config |

### Failures are seen (criterion 5)

`faults.sh` damages the suite or its results, one way per copy of HEAD, runs the whole suite, and checks the exit status, the `FAIL` lines and that no temporary directory is left. `faults-report.txt` is its output on the Mac at `bd214e9`:

```text
faults: 49 of 49 behaved as expected
```

| Injected | What the suite reports (exit 1) |
| --- | --- |
| Status of an accepted violation set to 99999999999999999999999999 (the reviewer's case), 256, empty or `01` | `wrote a malformed record` and `<label>: 0 results` |
| The same set to -1 or `nope` | `report has bytes that no record has` and `<label>: 0 results` |
| The same status changed to another valid one (0 to 1) | `<label>: its result differs ...` |
| Record missing or duplicated | `<label>: 0 results` or `2 results` |
| Record with a field missing or extra | `wrote a malformed record` and `<label>: 0 results` |
| Record with a non-numeric field, a NUL inside it, or a NUL-only tail | `report has bytes that no record has`, and every case of that worker has 0 results |
| Record cut off before its newline | `left an unfinished record` and `<label>: 0 results` |
| Stray text; a blank line; a result for case 9999 | `report has bytes that no record has`; `wrote a malformed record`; `a result for case 9999, which does not exist` |
| Two genuine results swapped, within one worker or across two; a worker that runs two cases and files them crosswise | `<label>: its result differs ... or is another case's` |
| A NUL or a newline added to a good result's output file | `<label>: its result differs ...` |
| Output cut to its first line by the worker (the reviewer's case); cut to nothing, to half or by its last byte; changed at the same length | `<label>: its result differs ...` |
| Output file missing, for a `rejects` or a `passes` case | `<label>: its output is missing` |
| Wrong expected message; forbidden message present; passing case fails; violation accepted | The label, the reason and the guard's output |
| A worker killed with SIGKILL or SIGTERM, exiting early with 0 or 1, or all returning at once | Every case without a result, and the worker when its status is non-zero |
| Fixture deleted; guard prints the expected message then is killed | `<label>: the guard did not run to completion (exit 125` or `137)` |
| Emptied loop; skipped case; extra case; nothing queued | `N checks ran, expected 535 (EXPECTED_CHECKS)` |
| A fixture edit that matches nothing | `fixture: '...' not found in ...` |

The output cuts use a guard that also reports the forbidden message, the status faults one that accepts a violation, and the swaps two cases whose expected messages are exchanged (on its own, that exchange fails both). So a fault that slipped through would be a false pass. The controls: an unchanged copy passes, and so does a guard whose every output ends with NUL bytes, a non-UTF-8 byte, a carriage return and blank lines.

Run against the code of review round 2 (`c695860`), the three misfiling probes, both NUL report probes and both added-byte probes each ended `535 passed, 0 failed`.

In the first session, a "passing case fails" injection passed: it added a `.env` file, which the fixture's `.gitignore` hides from the guard. With `wrangler.toml` instead, it failed as it should.

Other checks:

- **Interrupts** (repeated after each fix): Ctrl-C (INT to the process group), and TERM, HUP or INT, while cases run and while fixtures are built: when the suite has exited, none of its processes remain and no temporary directory is left. A signal to the parent alone stops the workers but not the guard runs already started, which finish on their own. With the real guard that takes under a second; a guard that hung would stay.
- **`EXIT` trap:** logged from a scratch copy, it runs once, in the parent. Workers don't run it.
- **Determinism:** five clean runs gave byte-identical output, and so did a repeated run with a worker exiting early. Runs where a process is killed by a signal also hold Bash's own `Killed` line, which names a process ID.

### `ci-local`

`TMPDIR=/tmp scripts/ci-local` on the Mac, base `origin/main` at `201887d`, head `bd214e9` (the last change to code; later commits change only task records):

```text
deploy-guard.test: running 533 cases, 8 at a time (14 CPUs)
deploy-guard.test: 535 passed, 0 failed
== summary (head bd214e95149053b446e8625539a93a8efee73aab) ==
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

## CI timings

**The final code takes a median 115.2 s against 234.6 s, 50.9% less. The 60% target (about 94 s or less) is not shown for it.** The executive accepted this (contract, "Changes").

| Final code | Runs | deploy-guard | Median | Cut from 234.6 s |
| --- | --- | --- | --- | --- |
| Heads `3be1de6`, `7f122fc` | 48201719273, 48201728934, 48204636511, 48204645344 | 115.1, 117.6, 115.2, 92.1 s | 115.2 s | 50.9% |

Two later runs of the same code at `2bdaf98` (48206071292, 48206079934) took 116.5 and 116.1 s, which agrees.

The rest of this section is the history, **including earlier versions of the judging code**. Its 61% is not a figure for the final code.

The runners have 4 CPUs (`running 533 cases, 4 at a time (4 CPUs)`). "Other suites" is the time between the summary lines of all the other shell suites in the same log. They are unchanged, so they show how fast that runner was.

New suite, with the judging logic from before review round 1:

| Run | Head | Event | deploy-guard | Other suites | Ratio |
| --- | --- | --- | --- | --- | --- |
| 48070789573 | `cd48181` | push | 83.1 s | 107.8 s | 0.77 |
| 48149783927 | `027f7a4` | push | 113.5 s | 131.1 s | 0.87 |
| 48149794105 | `027f7a4` | pull_request | 115.1 s | 139.2 s | 0.83 |
| 48151859044 | `dcd1d90` | push | 84.5 s | 103.9 s | 0.81 |
| 48151868655 | `dcd1d90` | pull_request | 90.6 s | 126.4 s | 0.72 |
| 48153449886 | `2af0410` | push | 112.2 s | 128.4 s | 0.87 |
| 48153458160 | `2af0410` | pull_request | 67.6 s | 94.5 s | 0.72 |

With the judging fix of review round 1 (head `9ea78c1`), which adds a `cksum` per case in the worker and in the parent:

| Run | Event | deploy-guard | Other suites | Ratio |
| --- | --- | --- | --- | --- |
| 48176658498 | push | 84.6 s | 104.4 s | 0.81 |
| 48176668342 | pull_request | 90.3 s | 107.8 s | 0.84 |

Two runs are too few for a new median, but both are within the earlier range and under 94 s.

With the fix of review round 2, the final code:

| Run | Event | deploy-guard | Other suites | Ratio |
| --- | --- | --- | --- | --- |
| 48201719273 | push | 115.1 s | 128.4 s | 0.90 |
| 48201728934 | pull_request | 117.6 s | 130.5 s | 0.90 |
| 48204636511 | push | 115.2 s | 131.0 s | 0.88 |
| 48204645344 | pull_request | 92.1 s | 115.2 s | 0.80 |

To see whether that fix costs time, the suite before it (`1ab13fd`) and after it ran alternately on the Mac, five times each: median 53.1 s before and 52.9 s after, with the same CPU time.

**A sample that includes earlier code:** the 17 runs of the parallel suite up to `7f122fc` took 61.2, 67.6, 83.1, 84.5, 84.6, 87.1, 89.8, 90.3, 90.6, 92.1, 94.0, 112.2, 113.5, 115.1, 115.1, 115.2 and 117.6 s. Their median is 90.6 s, 61% under the baseline. Seven of the 17 are above 94 s, counted unrounded (the run shown as 94.0 s took 94.036 s).

Old suite, from other branches and `main` on the same afternoon:

| Run | deploy-guard | Other suites | Ratio |
| --- | --- | --- | --- |
| 48146673163 | 214.3 s | 109.9 s | 1.95 |
| 48146666878 | 161.2 s | 87.1 s | 1.85 |
| 48139922395 | 191.9 s | 98.0 s | 1.96 |
| 48139886306 | 253.1 s | 128.1 s | 1.98 |
| 48135612894 | 225.7 s | 125.0 s | 1.81 |
| 48133300940 | 214.2 s | 112.5 s | 1.90 |
| 48133285801 | 272.0 s | 138.3 s | 1.97 |
| 48130524091 | 251.6 s | 128.9 s | 1.95 |
| 48130510275 | 229.3 s | 117.8 s | 1.95 |

The first seven runs, all with the code from before review round 1, compare like this:

| Comparison (medians, earlier code) | Before | After | Cut |
| --- | --- | --- | --- |
| Against the baseline above (10 runs) | 235 s | 90.6 s | 61% |
| Against the same afternoon (9 runs) | 225.7 s | 90.6 s | 60% (59.9) |
| Ratio to the other suites, which removes runner speed | 1.95 | 0.81 | 58% |

These seven runs are the sample in the first contract note. The agents' GitHub App may not rerun a workflow, so more samples come only from later pushes. An earlier version of this section, written after the first three (median 113.5 s), reported the target as missed and expected more samples not to change that. The next two did change the median. Two later runs of the same suite at `21fafc4` took 61.2 s (48155197064) and 89.8 s (48155216817).

The Mac gains more (about 4.7 times) than CI (about 2 times for the final code) because it has more CPUs.

### Proposal for a further gain (a separate task; nothing changed)

Cut process creation in `check_deploy_workflow` and `check_time_budget` in `scripts/deploy-guard`:

- Read the uncommented `deploy.yml` once and split it into step blocks in the shell, instead of running `grep | awk` for each of 12 steps in each of the two functions.
- Replace the per-block `printf | grep` pipelines with `[[ ]]` matches.

Expected effect, **estimated, not measured**: the two functions are 199 ms of a 422 ms profiled guard run on the Mac. Removing most of those 199 ms would be roughly 35 to 40% off the guard phase, taking a 90 to 115 s run to about 60 to 75 s.

Cost: this changes the check that runs before every deploy, so criterion 3 applies (same verdict and message on every fixture; the recording stand-in above does that), and the planted defects for those two functions need new text. Whole-line and fixed-string `grep` matches must be translated exactly.

Alternatives that leave the guard alone, neither measured: more workers than CPUs (the load is CPU-bound process creation, so little gain is expected), and building fixtures while workers run (saves at most the 6 s that building takes, not enough alone). The other choice is to accept the result as it is.

## How to verify

```bash
bash scripts/deploy-guard.test.sh
shellcheck scripts/deploy-guard.test.sh work/tasks/T-0030-faster-guard-tests/{defects,faults}.sh

# Criterion 4. Before the merge only, as the old suite comes from origin/main.
# About 75 minutes on a 14-CPU Mac.
mkdir -p "$TMPDIR/spectral-plane/T-0030"
d=$(mktemp -d "$TMPDIR/spectral-plane/T-0030/def.XXXXXX")
bash work/tasks/T-0030-faster-guard-tests/defects.sh "$d" 7

# Criterion 5. About an hour on a 14-CPU Mac. ONLY='name name' selects faults.
f=$(mktemp -d "$TMPDIR/spectral-plane/T-0030/faults.XXXXXX")
bash work/tasks/T-0030-faster-guard-tests/faults.sh "$f" 5

# CI suite time: the two summary lines.
scripts/agent-gh run view RUN --repo Danwakeem/spectral-plane --log | grep -E '(clean-scratch|deploy-guard)\.test: '
```

Output on the Mac:

```text
deploy-guard.test: running 533 cases, 8 at a time (14 CPUs)
deploy-guard.test: 535 passed, 0 failed
TMPDIR=/tmp bash scripts/deploy-guard.test.sh  108.05s user 271.76s system 631% cpu 1:00.15 total
```

## Limitations and follow-ups

- **A guard that aborts can pass a `rejects` case.** If the guard prints the expected message and then aborts with an ordinary failure status (1 to 124), for example on an unbound variable under `set -u`, which exits 1, the case passes. A check that a message is absent can pass too, if the abort comes before that message. Only a status of 0, or of 125 or more, is told apart. Review round 3 showed this with all 535 checks passing. The suite on `main` does the same, as its `rejects` accepts any non-zero status with the expected message:

  ```bash
  rejects() {
    if out=$("$BASH" "$HERE/deploy-guard" . 2>&1); then
      not_ok "$1: guard passed a violation"
      return
    fi
    case $out in
      *"$2"*) passed=$((passed + 1)) ;;
      *) not_ok "$1: output lacks '$2'" ;;
    esac
  }
  ```

  It goes to the follow-up task with the eight defects that both suites miss. The comment on `COMPLETED` in `scripts/deploy-guard.test.sh` ("the guard ran to its own end") overstates this and should be corrected there too.
- **More CPU time:** locally the new suite uses about 350 to 380 CPU-seconds (102 to 108 user, 248 to 272 system) against about 240 before (79, 160). It is much faster in wall time, but the gain depends on the machine having several CPUs. With one CPU it would be no faster.
- All fixtures now exist on disk at once (505 small repositories) until the suite ends.
- Follow-up: cut processes in `check_deploy_workflow` and `check_time_budget`, about half of each guard run. This would also speed the guard in `deploy.yml`, though only by a fraction of a second there.
- Follow-up: add cases for the eight surviving defects above, starting with `infra-guard-ignored`, and close the abort gap above (the guard would need to show that it reached its end).
- Follow-up (scope item 3): no other shell suite has been checked for the same cause. From the ten CI logs, `infra-gate.test.sh` (about 30 to 47 s) is the next largest.

## Harness notes

- The shell scanner refused two harmless profiling commands as "dynamic-execution": one used `eval`, one set `PS4` for tracing.
- A harmless command was refused with only `Permission denied: shell`. It wrote the defect list from a heredoc. The executive found the cause: `opencode.jsonc` denies shell text matching `*wrangler* deploy*` and `*wrangler* secret*`, to stop remote Wrangler commands, and the defect text contains such strings as data. The worker stopped and reported it. On the executive's instruction the files were then written with the file tool and committed, and the runner is run by path. No rule changed.
- `scripts/agent-gh run rerun 48149783927 --repo Danwakeem/spectral-plane` was refused by GitHub: `Resource not accessible by integration`. The App has no permission to rerun workflows.
- The file tools can't write under `$TMPDIR`, so scratch files there are created from the shell.

## Proposals

One follow-up task: the abort gap and the eight surviving defects (see "Limitations and follow-ups"). The further speed gain is a separate task on `scripts/deploy-guard`.
