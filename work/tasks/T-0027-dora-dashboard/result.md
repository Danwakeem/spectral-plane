---
task: T-0027
author: worker
---

## Summary

`dashboard.html` is a static page (no script, nothing loaded from elsewhere) that answers the founder's questions from a snapshot taken at 2026-12-08 00:40 UTC.

Main findings:

- **Iterations:** 20 merged PRs have a posted review verdict. Median 2.5 rounds, mean 2.7, maximum 7. 3 of 20 passed first time; 35 of 54 verdicts were "fail". #37 and #45 merged although the last verdict was "fail" (recorded executive dispositions).
- **CI time:** 12 s on the first measured merge to 9 min 01 s on the latest, while counted code went from 875 to 15,098 lines. The two runs do different work: CI began as a record check, one test file and a shell linter.
- **Where it goes:** shell tests of repository tooling are 71% of the latest run. `deploy-guard.test.sh` alone is 246 s of 541 s (45%). Product code is 1,112 of the 15,098 lines.
- **DORA (one window of 4.2 days, from the first release attempt, 2026-12-03 20:17 UTC):** 19 good releases (4.5 a day), only 6 of which changed the product; median lead time 1 h 44 min; 1 failed release of 20 (5%), rolled back automatically within a 29 s job.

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
2. **Reproducible.** `build.sh --check` regenerates the page from the snapshot byte for byte. Computed numbers come from `metrics.jq`. In round 1, a second collection from an empty cache matched the first in every section except the log parsing, which I had changed in between to fix a bug. Hand-written from the records, not computed: what CI did on its first run (from the workflow file at that commit); the PR numbers #6, #25, #28 and #44 cited in prose; what #44 fixes and that the smoke test missed it; the "revision 3" remark about #6; that the invalid workflow file explains the six runs; that unreviewed PRs are mostly small rule and record changes; that the abandoned PR was opened to fail; that the cancelled macOS jobs never really ran; and that the executive recorded why #37 and #45 merged.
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
  layout: narrowest title column 416px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
desktop 1280px light: no errors, 1 request, no sideways scroll, 188 chart segments, 0 table(s) scroll in their box, 1 expected webrtc message(s)
  (desktop dark: the same)
  layout: narrowest title column 126px, tallest bar cell 2 line(s), tallest tile figure 1 line(s), spilling: none
phone 390px light: no errors, 1 request, no sideways scroll, 188 chart segments, 2 table(s) scroll in their box, 1 expected webrtc message(s)
  (phone dark, and 320px light and dark: the same)
```

The script also asserts that every table box is named and focusable, that each verdict cell reads as "Round N: fail|pass", and that the merge with no CI job is drawn as a gap.

The "webrtc" message is the one Chromium logs for every artifact (`workers/view/README.md`, N4).

`scripts/ci-local` summary (the head and base of the latest run are in the PR comment):

```text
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

`shellcheck collect.sh build.sh` is clean (CI does not lint files outside `scripts/`).

## Review round 1 (fail) and what changed

1. **One DORA window.** All four measures now cover 4.2 days from the start of the first release attempt. Deployment frequency changes from 5.5 to 4.5 a day; the other three values are unchanged (the failure was already counted, but sat outside the stated period). The window is written next to the numbers. "Every merge releases" is gone.
2. **CI growth.** The page says the first and latest runs do different work and lists what was added, from the logs. #42, which has no CI job on `main`, is a hatched gap. The 81 s between #37 and #38 is described as one observed difference, not a bound; "step-ups" are now observed differences, and the label says "no larger than the 81 s seen with unchanged files".
3. **336 minutes.** Now "jobs triggered by pull requests". The duplicate-work claim is dropped.

Also: plain words for PR, CI, DORA, median and smoke test; verdict marks read as "Round N: fail" or "pass"; table boxes named, focusable and shaded where they scroll; the medians under the PR table read 1 h 27 min and 1 min 00 s.

**Added at the founder's request (relayed by the executive):** link-preview tags in the page head (`description`, `og:title`, `og:description`, `og:type`, `twitter:card`; no image or `og:url`). The numbers in the description come from the same `metrics.jq` values as the page. `local-check.mjs` asserts the tags; how a chat app actually renders them is not tested, since nothing is published.

**Review round 2 (one blocker).** The share description gave the CI time without saying it was a run on `main`. Both description tags now say so, in two sentences, and every mention of the "latest run" in the page body says `main` too. Also taken: the first row of the "added to CI" table is marked as a baseline, and the lead-time card says which PRs count. Same snapshot; no number changed.

**Data.** Same cutoff. The snapshot gained one field, `main[].files_id` (a fingerprint of the measured folders, from local git), so that "unchanged files" is checked rather than inferred from line counts. I re-ran `collect.sh` against my cached API answers: no new GitHub data, and nothing else in `data.json` changed.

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
3. Reading two screenshots in `$TMPDIR/spectral-plane/T-0027/shots/`, `Permission denied: external_directory`. I did not move them to get round it. **So I have not seen the page rendered**; layout is checked by measurement only. The executive and reviewer looked at the round 1 page; the round 2 changes have had no visual check yet.

**What review caught.** The three blockers were not arithmetic errors. Each was a sentence that said more than the numbers under it: a period attached to a figure from outside it, two different workloads read as one trend, and "copies" that I had never matched. A script can make numbers reproducible; it does not check the prose around them.

**What our instructions were missing or got wrong.**

- Workers are told to put scratch files under `$TMPDIR` and cannot open images there, so they cannot check visual work by eye. Any page task needs a sanctioned way to do that.
- Review verdicts exist only as free-text comments. I parse the first line; all matches agree with my reading today, but a new wording would be silently missed.
- Nothing records production incidents, so two of the four DORA measures are close to empty.
- I slipped on one rule: early exploration files went to `/tmp/spectral-plane/T-0027/` rather than `$TMPDIR/spectral-plane/T-0027/`. Both need cleaning.
- The contract's lack of design advice was not a problem.

## Limitations and follow-ups

- Six days of history; the DORA figures rest on very few events.
- Runs of unchanged files differed by as much as 81 s here, so a single slower run is weak evidence. Time per test file is the gap between log lines.
- At phone width the PR title column is narrow (126 px) and two of the tables scroll sideways inside their box.
- The fixed cutoff reproduces the snapshot only while GitHub keeps the records and nobody edits them: titles, comments and PR commit lists are read as they are now.
- The page infers "invalid workflow file" from runs that started no job.
- The link at the foot of the page to this folder on `main` works only after the merge.
- `collect.sh` has no fixture tests. It is a one-off snapshot tool; if the dashboard becomes recurring it should move to `scripts/` with tests.

## Proposals

Not decisions.

1. Look at `deploy-guard.test.sh`: it is nearly half of the latest CI run on `main`.
2. Consider whether CI needs both the `push` and `pull_request` triggers on PR branches. They are not strictly duplicates: the pull request run checks the merge with `main`.
3. Give review verdicts a fixed first line (for example `Verdict: fail, round 2`).
4. Make the publish check's error name the text it matched.
