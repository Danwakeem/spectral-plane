---
task: T-0001
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

All files under review are untracked (`git status --short -uall`: `scripts/work-check`, `scripts/work-check.test.sh`, `work/README.md`, task files), so there is no `git diff`. I read each file in full.

1. **`lint` exits 0 on the repo: pass.** `scripts/work-check lint` → `work-check: 2 task(s) ok`, exit 0. Same result with `/bin/bash scripts/work-check lint`. Note: during the review, T-0002 changed to `in-review` and got a `result.md` (another agent's concurrent work). Lint still passes.
2. **Each rule 1–8 has a violating fixture with file + problem: pass.** `scripts/work-check.test.sh` has labelled cases: rule 1 (lines 120–132), rule 2 (135–151), rule 3 (154–166), rules 4–5 (169–176), rule 6 (179–191), rule 7 (194–198), rule 8 (201–218). The `rejects` helper (80–84) asserts exit 1 and the exact `"$D/<file>: <problem>"` string. Messages are actionable, for example `frontmatter field 'aps' is missing or empty (use 'key: value' or 'key: [A, B]')`.
3. **All violations in one run; exit 1; exit 2 only for usage errors: pass.** Test 221–234 asserts 6 violations across 3 tasks in one run. In my own duplicate fixture, both duplicates were reported (`2 violation(s) in 3 task(s)`, exit 1). Exit 2 paths are no command, unknown command (`LINT`, `--lint`), missing/non-directory DIR, extra argument, and outside a git repo. Lint violations never exit 2 (`lint()` returns 1, line 179).
   - **No-argument choice:** `scripts/work-check` with no arguments prints usage to stderr and exits 2. A missing required command is a usage error, so this is consistent with "exit 2 reserved for usage errors". The scope's "no-argument usage text" is also satisfied. `-h`/`--help` print to stdout and exit 0. I verified against this reading.
4. **`board` lists id, status, assignee and title, and works on the repo: pass.** Real repo output, exit 0:
   ```text
   ID       STATUS       ASSIGNEE   TITLE
   T-0002   in-progress  architect  Research cloud economics ...
   T-0001   in-review    worker     Build scripts/work-check ...
   ```
   The test compares the exact output (247–253), including ordering, a title with `#`, `%` and `&`, and a broken record.
5. **bash 3.2 and bash 5: pass.**
   - `/bin/bash scripts/work-check.test.sh` → `work-check tests (bash 3.2.57(1)-release): 116 passed, 0 failed`, exit 0.
   - `bash scripts/work-check.test.sh` → `(bash 5.3.20(1)-release): 116 passed, 0 failed`, exit 0.
   - The suite calls `"$BASH" "$SCRIPT"` (line 23), so the 3.2 run really executes the tool under 3.2. Every adversarial fixture below also ran under both shells with identical results.
   - I grepped both scripts for `declare -A`, `local -A`, `mapfile`, `readarray`, `${x,,}`, `${x^^}`, `|&`, `&>>`, negative substring offsets, `declare -n`, `printf -v`, `coproc`, `wait -n` and `globstar`. The only match is the comment at `scripts/work-check:3`.
6. **Suite exit status and count: pass.** It prints `N passed, M failed` (line 298) and returns `[ "$failed" -eq 0 ]` (line 299). I did not force a failure myself. The author reports seeing exit 1 during development, and the logic is straightforward.
7. **README documents both commands: pass.** `work/README.md`, "Tooling" section: commands, default DIR, rules, exit codes and frontmatter limits.

## Adversarial checks
Each fixture was built under a scratch `mktemp -d` outside the repo and run with both `/bin/bash` and `bash`.

| Case | Result |
| --- | --- |
| Whole contract in CRLF, with title `Fix: colon: in title` | lint ok, exit 0. `board \| cat -v` shows the full title with no `^M`. |
| Missing closing `---` | exit 1: `must start with a frontmatter block delimited by '---' lines` |
| `## Scope` only inside a ```` ```markdown ```` fence | exit 1: `missing heading '## Scope'` |
| `## Scope` only inside a `~~~` fence | **Accepted (not flagged).** Only backtick fences are recognised (`has_heading`, `scripts/work-check:75`). Minor, see suggestions. |
| Three directories with id T-0001 | Two duplicate violations, each naming the first file. exit 1. |
| Empty tasks directory | lint `0 task(s) ok` exit 0. board prints only the header, exit 0. |
| DIR path `with space/dir two`, task dir `T-0001-a b` | lint and board both work. Violations print full paths that contain spaces. |
| Unknown subcommands `LINT`, `--lint` | Usage + `unknown command`, exit 2 |
| `lint -x` | `no such directory: '-x'`, exit 2 |
| Quoted `status: "done"` with a CRLF `verification.md` (`verdict: pass-with-notes`) | ok |
| Tab after `title:` | Parsed correctly |
| Relative DIR | ok |
| Stray non-task directory `notes/` | Flagged as missing contract. Hidden dirs and loose files are ignored. |
| UTF-8 BOM before `---` | Rejected with "must start with a frontmatter block". Correct but slightly opaque. |
| DIR is a regular file | Exit 2 with `no such directory`. Correct code, slightly misleading wording. |
| `##  Scope` (two spaces) | Flagged as missing. Strict but consistent. |

## Test quality (AP-017)
116 is an assertion count, not a case count. There are about 52 assertion call sites, and the loops expand them across about 55 fixture cases. Most cases make two assertions: exit code plus an exact `file: message` substring.

The assertions are behavioral, not padded:
- every rule and every required key and heading is exercised;
- the board check is an exact-output comparison;
- default-DIR resolution is tested from a subdirectory of a fresh `git init` repo, with `GIT_CEILING_DIRECTORIES` isolating it from the host repo.

The per-key and per-heading loops are mildly repetitive, but each one catches a distinct typo class in the key and heading lists. The number is meaningful as "assertions", and the result.md should say that rather than imply 116 tests.

## Alignment
- **Objective:** a small deterministic lint/report tool, with no task mutation, scheduling or CI. This matches the non-goals and AP-021.
- **AP-007:** errors are actionable `file: problem` lines with consistent exit codes.
- **AP-017:** recurring reasoning is replaced by a script with behavioral tests.
- **AP-012 / AGENTS.md:** portable Bash using only awk, sed, sort and git. No language commitment.
- No governance files were modified.

The README addition is accurate.

Two caveats from the author are confirmed but not independently resolved: Linux was not run, and there is no shellcheck. result.md's sample `board` output is now stale (it shows T-0001 `in-progress`) because the status changed after it was written. This is cosmetic.

## Blocking issues
None.

## Suggestions
1. Treat `~~~` lines as fence delimiters in `has_heading` (`scripts/work-check:75`), or document that only backtick fences are recognised. Add a fixture for it.
2. When DIR exists but is not a directory, say `not a directory`. Consider stripping or explicitly reporting a UTF-8 BOM.
3. In result.md and future reports, describe the 116 as assertions across about 55 fixture cases.
4. Run the suite on a Linux runner with bash 5 and shellcheck in the planned CI task. That is the remaining unverified portability claim.
5. The author's proposal to validate `assignee` against `worker | architect | executive` is reasonable, but it needs a contract or skill change first. It is out of scope here.
