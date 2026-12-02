---
task: T-0001
author: worker
---

## Summary
Added `scripts/work-check` (`lint` and `board`), its behavioral test suite, and a "Tooling" section in `work/README.md`. Nothing is committed. The contract `status` is unchanged (left to the executive).

Files:
- `scripts/work-check` (new, executable)
- `scripts/work-check.test.sh` (new, executable)
- `work/README.md` (Tooling section appended)
- `work/tasks/T-0001-work-check/result.md` (this file)

## Acceptance criteria
1. **Lint passes on the repo:** `work-check: 2 task(s) ok`, exit 0 (output below).
2. **Each rule has a failing fixture:** the suite has labelled fixtures for rules 1–8. Each asserts exit 1 plus the file path and the specific problem.
3. **All violations in one run:** the "multiple violations" case asserts six violations across three tasks and exit 1. Usage errors (no arguments, unknown command, missing DIR, extra argument, outside a git repo) assert exit 2.
4. **Board:** the suite compares the exact output, including lifecycle ordering and a broken record that is still listed. Real repo output is below.
5. **bash 3.2 and 5:** the suite passes under both. It runs the tool with `"$BASH"`, not through the shebang, so the `/bin/bash` run really exercises 3.2. No associative arrays, `mapfile` or case-conversion expansions are used.
6. **Suite exit code and count:** prints `N passed, M failed` and exits non-zero on any failure. The non-zero path was seen during development: 3 failures from bugs in the test fixtures gave exit 1.
7. **Docs:** `work/README.md`, "Tooling".

Choices where the contract was silent:
- Running with no arguments prints usage and exits 2. `-h`/`--help` exits 0.
- `board` sorts by lifecycle order, then id. It lists broken records with `?` and does not validate.
- Headings inside backtick code fences do not satisfy rule 6.

## How to verify
```bash
/bin/bash scripts/work-check.test.sh; echo "exit $?"
bash scripts/work-check.test.sh; echo "exit $?"
scripts/work-check lint; echo "exit $?"
scripts/work-check board; echo "exit $?"
/bin/bash scripts/work-check lint; echo "exit $?"
```

Actual output:
```text
work-check tests (bash 3.2.57(1)-release): 116 passed, 0 failed
exit 0
work-check tests (bash 5.3.20(1)-release): 116 passed, 0 failed
exit 0
```
```text
work-check: 2 task(s) ok
exit 0
ID       STATUS       ASSIGNEE   TITLE
T-0001   in-progress  worker     Build scripts/work-check to lint task contracts and show the work board
T-0002   in-progress  architect  Research cloud economics and workload placement for the MVP primitives
exit 0
work-check: 2 task(s) ok
exit 0
```

## Limitations and follow-ups
- Not tested on Linux; both bash versions were run on macOS only. `shellcheck` is not installed, so no static analysis was run.
- The frontmatter parser handles single-line `key: value` only. Block-style lists read as empty and are reported as such. An unquoted ` #` starts a comment.
- `assignee`, `objective` format and `aps` contents are only checked for being non-empty, as the rules specify.
- `result.md` is checked for existence only. Section contents are not validated.
- Hidden directories under `work/tasks/` are ignored, as are loose files.
- `board` column alignment shifts for ids or values wider than their column. All lines are still printed.

## Proposals
- Run `work-check lint` and the test suite in CI, including a Linux runner (already noted in the contract as a separate task).
- Consider validating `assignee` against `worker | architect | executive`, which the work-contract template lists but no lint rule covers.
