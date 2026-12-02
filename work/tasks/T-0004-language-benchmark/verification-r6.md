---
task: T-0004
reviewer: reviewer
verdict: fail
---

## Criteria

1. **Pass — round 5 reproduction.** Replayed the original Go gate fixtures with the newly required run ID and controls populated uniformly. `bash score.sh intervention-control.jsonl` returned `INCONCLUSIVE` (exit 0). The same fixture with only `b3.go`'s `intervention.needed` deleted returned `INVALID_COMPARISON` (exit 4): `invalid comparison: intervention.needed missing in run b3.go-review`.
2. **Partial — fields enumerated, but malformed slot identifiers pass validation.** Mapped the raw-row reads in `score.sh:74–84,90–104,114–117` to the checks at 41–58: slot/valid/rate-limited selection, control fingerprint, model and toolchains, start and intervention flags, correctness counts, token components, wall time and conditional efficiency inputs. Generated tests enumerate all 29 named fields and exercise delete/null/type changes on both matrix and pilot rows (`tests/schema.test.sh:16–20,35–62`). The slot check is only a type and partial suffix test; it does not enforce the format used by the selector. The extra slot case tests a language mismatch, not a malformed ID (`tests/schema.test.sh:70–71`).
3. **Pass — shell fixtures and private validator.** Ran every `experiments/T-0004/tests/*.test.sh` individually with `/bin/bash` in an external scratch copy: audit **2/2**, matrix **7/7**, parse-events **9/9**, schema **307/307**, score **23/23**. `PORT=18502 bash private/validate-suite.sh` also passed in scratch: correct **73/73**, broken **45/73**, stub **3/73**, badversion **71/73**, echoversion **72/73**.

## Adversarial checks

- **A malformed slot can silently remove an intervention and change the recommendation.** In the complete Go gate fixture, set the row's `slot` to `b3..go` instead of `b3.go`, changing no other value. `bash score.sh malformed-intervention-control.jsonl` returned `INCOMPLETE` (exit 3), pending `b3.go`, rather than rejecting the malformed record. In a scratch copy, `bash matrix.sh` resumed at `b3.go`; a stand-in (no inference) appended a well-formed run that did not need intervention. `bash score.sh` then returned **`RECOMMEND go`**, `only qualifying language`. With the same appended row but the first row's slot correctly formatted, the scorer returned `INCONCLUSIVE`. The malformed ID starts with `b3.` and ends with `.go`, so it passes `score.sh:57–58` and is then excluded by line 76. This models a harness slot-formatting error followed by normal resume, not deliberate well-formed tampering.
- **Review state.** `git pull --ff-only` was up to date at `54bc210`; `gh pr view 7` confirmed the head on the open PR. `git diff --check c7f5e17..HEAD` and `git diff --check origin/main...HEAD` were clean; `scripts/work-check lint` returned `4 task(s) ok`. The actual pilot-only result file still returned `INCOMPLETE`, exit 3, with nine pending slots.

## Alignment

Rejecting malformed gate and control data is necessary for AP-012 and AP-017. The observed slot-format case is within LES-005's harness-error threat model. No pilot, inference, or cloud work was run.

## Blocking issues

1. **Validate slot identity before filtering.** Require an exact supported matrix identifier matching the recorded language, or an explicitly supported non-matrix identifier, rather than discarding an unrecognized value. Add a same-type malformed-slot case to the generated schema tests; a malformed row must not be allowed to change which run counts.

## Suggestions

- Have the schema test assert exit 4 as well as the JSON outcome. Its `outcome()` helper currently pipes to `jq` without checking the scorer's exit status (`tests/schema.test.sh:14,48–54`).
