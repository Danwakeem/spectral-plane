---
task: T-0035
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

Founder-approved extra round at `0dfa79f`; B3 only. `git diff --check origin/main...HEAD` was clean. The delta from `539725d` contains the raw-number check, seven acknowledgement fixtures, and the result update. No Worker or governance changes in this round.

| # | Verdict | Evidence |
|---|---|---|
| 1 | Pass, carried forward | The previous round closed B1: direct and symlinked synthetic credentials were rejected before copying, and INT/TERM/HUP after a raced copy left no copy and made no HTTP request. The unchanged `agent-publish` suite passed 478 checks in the previous round. |
| 2 | Accepted; not reopened | The founder accepted the post-`cd` directory replacement by a hostile same-user process as out of scope. No targeted filesystem retest. The description in `result.md` is inaccurate; see the note below. |
| 3 | Pass | All 34 independent malformed/wrong-type `201` fixtures exited 3, including `+3`, `03`, `3.0`, `3e0`, `0.3e1`, `-3`, `-0` and `-3e0` in either version field, as raw numbers and quoted strings. Update and restore retries each exited 0 with no new modeled save. The control suite passed 485/0; removal of only the raw-number check caused ten failures, all in the new `201` cases. |
| 4 | Pass | The update retry printed saved 2/current 3/revoked; the restore retry printed saved 4/current 5/live. Neither printed page content. |
| 5 | Accepted; green | `scripts/agent-gh pr checks 59 --repo Danwakeem/spectral-plane` showed pass at **12m30s push** (`48338978412`) and **11m46s PR** (`48338997700`). The executive's prior timing ruling was not reopened. |
| 6 | Pass with result note | No change to the scope docs; the extra-round limitation in `result.md:48` needs a wording correction, below. |

## Adversarial checks

- Ran `python3 -u "$fixture/recheck.py" "$PWD"` in `$TMPDIR/spectral-plane/T-0035/reviewer-extra-probe.pJj4Rd/` (output in `evidence.log`). Both numeric fields were exercised independently. For each invalid version value, the probe required exit 3, empty stdout and retry guidance. Strings containing number-like text in `live` and `artifactId` were refused; an acknowledgement with valid escaped spellings of the matching `artifactId` string and key still exited 0. The retry fixture advanced the page and changed its link state between attempts, then compared the persisted stub state byte-for-byte before and after retry.
- In `$TMPDIR/spectral-plane/T-0035/reviewer-extra-mutation.0eOLYD/`, copied the script, its unchanged test runner, and shared key library to two scratch directories. Removed only `scripts/agent-artifact:313–314` from the mutant, leaving the jq validation intact. Ran `TMPDIR="$d" bash "$d/$variant/agent-artifact.test.sh"` in the foreground for each variant: control **485 passed, 0 failed (exit 0)**; mutant **475 passed, 10 failed (exit 1)**. Five new fixtures each failed both the exit-code and empty-stdout checks, reporting a save. The worktree code was unmodified.
- The fixtures used fake credentials and stub curl only. No production API or real credential directory was accessed.

## Alignment

The raw-number check prevents jq's normalization from turning an ambiguous reply into a reported save. It leaves the legitimate API contract and retry semantics intact (AP-009), and the mutation verifies that the new tests catch removal of the check (AP-017). No resources or credentials added (AP-025).

## Blocking issues

None in the founder-approved scope. B3 is closed.

## Suggestions

- **Correct `result.md:48` (non-blocking).** “The file lands in the replacement” is backwards. The prior scratch evidence showed `requested=False`, `moved=True`, and an empty replacement symlink target. Relative operations stay anchored to the **original directory inode**, so the file lands in the **renamed original directory**, not in the replacement or its target. This is the residual the founder accepted; it was not re-tested.
