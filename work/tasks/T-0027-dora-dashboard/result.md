---
task: T-0027
author: worker
---

## Summary

`dashboard.html` is a static page (no script, nothing loaded from elsewhere) that answers the founder's questions from a snapshot taken at 2026-12-08 00:40 UTC.

Main findings:

- **Iterations:** 20 merged PRs have a posted review verdict. Median 2.5 rounds, mean 2.7, maximum 7. 3 of 20 passed first time; 35 of 54 verdicts were "fail". #37 and #45 merged although the last verdict was "fail" (recorded executive dispositions).
- **CI time:** 12 s on the first measured merge to 9 min 01 s on the latest, while counted code went from 875 to 15,098 lines.
- **Where it goes:** shell tests of repository tooling are 71% of the latest run. `deploy-guard.test.sh` alone is 246 s of 541 s (45%). Product code is 1,112 of the 15,098 lines.
- **DORA (3.4 days):** 19 good releases (5.5 a day), only 6 of which changed the product; median lead time 1 h 44 min; 1 failed release of 20 (5%), rolled back automatically within a 29 s job.

| File | What it is |
| --- | --- |
| `dashboard.html` | the page to publish |
| `collect.sh` | GitHub (GET only) and git → `data.json` |
| `data.json` | the snapshot |
| `metrics.jq` | `data.json` → every computed number |
| `page.jq`, `build.sh` | numbers → `dashboard.html`, offline |
| `local-check.mjs` | publishes to the local stack and checks the page in Chromium |

## Acceptance criteria

1. **Answers and definitions.** Short answers at the top, then iterations, CI time and growth, and the four DORA measures. Definitions sit next to the numbers and in full under "Exact definitions"; "What this data cannot show" and "Trouble the failure rate does not count" state the gaps.
2. **Reproducible.** `build.sh --check` regenerates the page from the snapshot byte for byte. Computed numbers come from `metrics.jq`. A second collection from an empty cache matched the first in every section except the log parsing, which I had changed in between to fix a bug. Hand-written from the records, not computed: the PR numbers #6, #25, #28 and #44 cited in prose; what #44 fixes and that the smoke test missed it; the "revision 3" remark about #6; that the invalid workflow file explains the six runs; that unreviewed PRs are mostly small rule and record changes; that the abandoned PR was opened to fail; that the cancelled macOS jobs never really ran; and that the executive recorded why #37 and #45 merged.
3. **Viewer.** `local-check.mjs` output below: 200 under the sandbox CSP, no page errors, one request (the document itself), no sideways scroll at 1280, 390 and 320 px, light and dark. **I did not look at it**: see the experience report.
4. **Nothing private.** The snapshot holds PR numbers, titles, branch names, timestamps, commit and run IDs, verdict words, line counts and CI step timings. No comment bodies, logs, e-mail addresses, local paths or account IDs; a PR's author is stored only as `agent-bot` or `owner-account`. A pattern search over every file for paths, addresses, tokens, keys, account IDs and artifact links found nothing.
5. **CI.** `TMPDIR=/tmp scripts/ci-local` passed (summary below); GitHub checks are on the PR.

## How to verify

```sh
cd work/tasks/T-0027-dora-dashboard
./build.sh --check
jq -f metrics.jq data.json | less
mkdir -p /tmp/spectral-plane/T-0027
./collect.sh > /tmp/spectral-plane/T-0027/data.json && cmp data.json /tmp/spectral-plane/T-0027/data.json   # ~370 GETs
cd ../../.. && npm ci --ignore-scripts && node work/tasks/T-0027-dora-dashboard/local-check.mjs
```

`collect.sh` needs the commits to be in the clone and GitHub to still hold the job logs (90 days by default).

## Test output

`local-check.mjs`:

```text
published locally; served bytes equal dashboard.html
  layout: narrowest title column 417px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
desktop 1280px light: no errors, 1 request, no sideways scroll, 184 chart segments, 0 table(s) scroll in their box, 1 expected webrtc message(s)
  layout: narrowest title column 417px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
desktop 1280px dark: no errors, 1 request, no sideways scroll, 184 chart segments, 0 table(s) scroll in their box, 1 expected webrtc message(s)
  layout: narrowest title column 126px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
phone 390px light: no errors, 1 request, no sideways scroll, 184 chart segments, 1 table(s) scroll in their box, 1 expected webrtc message(s)
  layout: narrowest title column 126px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
phone 390px dark: no errors, 1 request, no sideways scroll, 184 chart segments, 1 table(s) scroll in their box, 1 expected webrtc message(s)
  layout: narrowest title column 126px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
narrow 320px light: no errors, 1 request, no sideways scroll, 184 chart segments, 2 table(s) scroll in their box, 1 expected webrtc message(s)
  layout: narrowest title column 126px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
narrow 320px dark: no errors, 1 request, no sideways scroll, 184 chart segments, 2 table(s) scroll in their box, 1 expected webrtc message(s)
```

The "webrtc" message is the one Chromium logs for every artifact (`workers/view/README.md`, N4).

`scripts/ci-local` at `74912a0`, merged onto `206d2b7`:

```text
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)     713 tests, 45 browser tests
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

`shellcheck collect.sh build.sh` is clean (CI does not lint files outside `scripts/`).

## Experience report

**How I read the request.** "Dora metrics" asks for the four standard measures, but "I am mostly curious" says the real questions are iterations and CI time. So the page leads with those two answers and treats DORA as the third section. I took "iterations" to mean review rounds, because commits here include record keeping, and showed commits and pushes beside it. I took "CI" to mean the `work-check` job, not the deploy. "How it has grown as we have added code and features" became CI time and lines of code on the same merge-by-merge axis, with the step-ups named.

**What I assumed.** The reader is the founder, on a laptop or phone, wanting answers before detail. Lines of code are an acceptable stand-in for "code and features". Production starts at the first release that passed its smoke test. A static page is better than a scripted one: it cannot break in the sandbox and its numbers are plain text. I did not use the UI SDK, because nothing needed a component.

**Where I got stuck.**

- **Publishing refuses the page's own subject matter.** PR #34's title names the UI package and its path, and the publish check rejects any mention, even in prose. It is documented in the viewer README, but the error does not say which text matched. The page now says those two names in words.
- **A parsing bug of mine, found by proofreading.** Three test files print a summary with nested parentheses; my pattern skipped them and charged their time to the next file. `collect.sh` now fails if the suites it reads don't match the test files at that commit.
- **Run records mislead.** A run's conclusion hides earlier attempts: the one failed release shows as "success" because it was re-run. Two other runs say `startup_failure` although a job released successfully. The numbers use job attempts and their steps instead.
- `gh` refuses to write a log containing colour codes without `--allow-escape-sequences`.

**Refused commands.** I did not reword any of these.

1. A read-only `jq` look at deploy job steps, `Permission denied: shell`. Its filter contained the deploy command's name, which matches `*wrangler* deploy*` in `opencode.jsonc`. I did not repeat it. `collect.sh` reads the same job records (an earlier unfiltered listing of them had been allowed) and keys on the release marker, smoke and rollback steps.
2. A compound command (edit `page.jq`, build, check) containing `cd ../../..`, `Permission denied: external_directory`. Nothing ran. I made the edit with the edit tool and ran the build and check commands that had already been allowed, without leaving the worktree.
3. Reading two screenshots in `$TMPDIR/spectral-plane/T-0027/shots/`, `Permission denied: external_directory`. I did not move them to get round it. **So no one on the author side has seen the page rendered**; layout is checked by measurement only. The reviewer or executive should look.

**What our instructions were missing or got wrong.**

- Workers are told to put scratch files under `$TMPDIR` and cannot open images there, so they cannot check visual work by eye. Any page task needs a sanctioned way to do that.
- Review verdicts exist only as free-text comments. I parse the first line; all matches agree with my reading today, but a new wording would be silently missed.
- Nothing records production incidents, so two of the four DORA measures are close to empty.
- I slipped on one rule: early exploration files went to `/tmp/spectral-plane/T-0027/` rather than `$TMPDIR/spectral-plane/T-0027/`. Both need cleaning.
- The contract's lack of design advice was not a problem.

## Limitations and follow-ups

- Six days of history; the DORA figures rest on very few events.
- CI machines vary by about 24% on unchanged line counts, so single step-ups are indicative. Time per test file is the gap between log lines.
- At phone width the PR title column is narrow (126 px) and two of the tables scroll sideways inside their box.
- The link at the foot of the page to this folder on `main` works only after the merge.
- `collect.sh` has no fixture tests. It is a one-off snapshot tool; if the dashboard becomes recurring it should move to `scripts/` with tests.

## Proposals

Not decisions.

1. Look at `deploy-guard.test.sh`: it is nearly half of every CI run, and every PR push runs it twice.
2. Consider whether CI needs both the `push` and `pull_request` runs on PR branches.
3. Give review verdicts a fixed first line (for example `Verdict: fail, round 2`).
4. Make the publish check's error name the text it matched.
