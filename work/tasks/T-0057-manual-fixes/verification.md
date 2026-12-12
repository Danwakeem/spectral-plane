---
task: T-0057
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f2552281a2c522dd1cf81a62a717d0a340e7c7c2
verdict: pass
---

# Verification of T-0057 (manual fixes from the T-0056 review), round 2

## Round 1 (head `22a9439`): fail

B1 blocked: `infra/MANUAL.md:188`, the add-a-key step 6 block. A second run of the block moved the new key onto `publish-key.old`. That lost the old `agent:claude` key, which is in no password manager (acceptance criterion 2). All else met criteria 1 and 3. Round-1 suggestions: N1, `result.md` pointed to the reviewer's file for its own evidence; N2, "wait ten seconds" at `:272`; N3, S1 and S6 stay open for K-3.

## Round 2 (head `f255228`)

I reviewed `git diff 22a9439 f255228`. It changes three files:
- `infra/MANUAL.md`: the guarded `mv` at `:188`, one sentence at `:184`, and `:272`.
- `contract.md`: `Review rounds: 2` and a `## Changes` note.
- `result.md`: the executive's own run under "Round 2".

## Blocking findings

None.

## Findings

- **B1 is fixed.** `:188` is now `[ -e …/publish-key.old ] || [ ! -e …/publish-key ] || mv …/publish-key …/publish-key.old`, so an existing `publish-key.old` is never overwritten. The sentence at `:184` says so, and it is true (see the runs below).
- **The restore line `:196` is still right.** After any number of runs it puts back the first old key. A later run with a different new key overwrites only `publish-key`, which holds a key that is also in the password manager.
- **N1 is taken.** `result.md` now holds the executive's own output.
- **N2 is taken** at `:272`. The sentence still agrees with `auth.ts` and R-0009 §6: before K-3 the list is read beside the `KEY_…` secrets.
- **Contract.** The change to `Review rounds` and the `## Changes` note follows the repo's process. `contract-diff` accepts it.
- **Acceptance criteria 1, 2 and 3 are met.** Nothing else in the section changed since round 1.

## Suggestions (not blocking)

- N3 from round 1 stands: S1 and S6 are for K-3, as the contract says.

## What I ran

- `git diff 22a9439 f255228`. `git rev-parse HEAD` gives `f2552281a2c522dd1cf81a62a717d0a340e7c7c2`.
- I copied the step 6 block from `MANUAL.md` itself into a script, without the `whoami` line, and ran it with `HOME` set under `$TMPDIR/spectral-plane/T-0057/r2.dfQnGj/`. The key went to `read -rs` on standard input. Results:
  - **Old key present, run 1:** `publish-key` holds NEW (`600`); `publish-key.old` holds OLD (`600`).
  - **Run 2, same key:** unchanged, NEW and OLD.
  - **Run 3, a different new key:** `publish-key` holds NEW2; `publish-key.old` still holds OLD.
  - **Restore with the `:196` line:** `publish-key` holds OLD again.
  - **No file at the start:** only `publish-key` (`600`) holds NEW.
- `scripts/work-check lint`: `54 task(s) ok`, rc 0, with this file present.
- `scripts/work-check contract-diff origin/main`: `53 contract(s) unchanged since origin/main apart from status`, rc 0.
