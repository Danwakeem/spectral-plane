---
task: T-0004
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

1. **Pass — malformed slot rejected before filtering.** Replayed the round 6 scratch fixtures with harness-format run IDs and the recorded pilot's controls. `bash score.sh malformed-intervention-control.jsonl` and `bash score.sh malformed-slot-control.jsonl` both exited **4** with `INVALID_COMPARISON`, reason `invalid comparison: slot has invalid format (b3..go) in run 20251009T085325Z-go`. The correctly formatted control with the same additional run remained `INCONCLUSIVE` (exit 0).
2. **Pass — string formats and generated coverage for the declared harness fields.** `score.sh:35–55,62–73,77,81–87` uses anchored patterns for run ID, slot, language, model, fingerprint keys/values and all seven recorded toolchain strings; language also has an enum. These agree with R-0002 §8. `tests/schema.test.sh:22–24,47–54,68–77` applies wrong-pattern, injected-separator and empty-string variants to every declared string field, using the common fingerprint value rule; lines 88–100 add the exact slot regression and key/identity tests. For this criterion I checked fields defined by the harness and protocol; behavior on unknown extra properties is a follow-up below.
3. **Pass — shell fixture suites and private validator.** Ran every `experiments/T-0004/tests/*.test.sh` individually under `/bin/bash` in an external scratch copy: audit **2/2**, matrix **7/7**, parse-events **9/9**, schema **430/430**, score **23/23**. `PORT=18512 bash private/validate-suite.sh` also passed in scratch: correct **73/73**, broken **45/73**, stub **3/73**, badversion **71/73**, echoversion **72/73**.

## Adversarial checks

- Mutated the recorded pilot row one field at a time with `jq -c --arg f "$f" 'setpath($f|split("."); "invalid format !")'`: four identity strings, all seven recorded fingerprint values, and all seven toolchain strings. All 18 fixtures exited 4 with the corresponding field's `has invalid format` reason. The unmodified pilot-only file returned `INCOMPLETE`, exit 3.
- `git pull --ff-only` was up to date at `2a37300`; `gh pr view 7` confirmed the open PR at that SHA. Both `git diff --check 54bc210..HEAD` and `git diff --check origin/main...HEAD` were clean. `scripts/work-check lint` returned `4 task(s) ok`.

## Alignment

The scoped regression now fails closed rather than dropping a run, supporting AP-012 and AP-017. This is verification of the harness, not a backend recommendation. The matrix and raw result table are subject to separate review. No pilot or inference was rerun.

## Blocking issues

None under the final-round criteria.

## Suggestions / follow-ups

- Update `experiments/T-0004/README.md:26` before anyone follows the manual-run example. The documented `pilot` label was rejected (exit 4); changing only the label to `pilot-v7` passed the schema (exit 3 with all matrix slots pending).
- Compare only declared toolchain keys or reject unknown keys in a follow-up. `score.sh:70` validates the seven fields the writer emits, but lines 120–121 compare all keys in the object. In scratch, adding the same unformatted `toolchains.optional: "not a version!"` to every row passed validation; no such property is emitted by `run.sh:103–106`.
