---
task: T-0149
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 2af9ea8d023f43ac461577ef2de14c23a356dc0c
verdict: pass-with-notes
---

# T-0149 verification

Risk `standard`. Tests and test config only. One review round on 0ed8b5a, then a check of the final head.

## Heads reviewed

- **Review** on 0ed8b5a (branch `t-0149`). It changed `vitest.config.ts` (the `smoke` limit from 30 000 to 90 000 ms) and `workers/api/test/share-metadata.test.ts`.
- **Final head** d8fb2c9 (branch `t-0149-final`): 0ed8b5a rebuilt as one commit on origin/main 2673382.
  - `git diff origin/main HEAD --stat` lists only `share-metadata.test.ts`, `contract.md` and `result.md`.
  - The `vitest.config.ts` change dropped out because the same 90 s limit merged with #194 (T-0143).
  - `git diff 0ed8b5a HEAD -- workers/api/test/share-metadata.test.ts` shows only two comments changed: the slow way now "takes about a second", and the check is "usually 75 to 300 times quicker". The test logic is what I reviewed.
- **Merge head** 2af9ea8 is d8fb2c9 plus the record commit plus a merge of origin/main 602545b (T-0147). `git diff d8fb2c9 HEAD -- workers/api/test/share-metadata.test.ts` is empty, the diff against main lists only that test and the T-0149 task files, and `npx vitest run --project workers share-metadata` passes 82/82.

I changed product code only for the two temporary breaks below and reverted both with `git checkout`. Scratch files are under `$TMPDIR/spectral-plane/T-0149-review/`.

## The ratio check (`workers/api/test/share-metadata.test.ts`, "the check is quick on a page near the size limit")

The old check was an absolute `< 200` ms. The new one compares the check with a slow reference read of the same page in the same test: the whole page read with a JavaScript call for every element. It requires 4 × the check (fastest of 3 runs) to be below the slow way.

**It still catches both regressions.** Each break was made in `packages/core/src/share-metadata.ts` and run with `npx vitest run --project workers share-metadata`:

| Break | Result |
| --- | --- |
| Early stop removed (`await read.cancel(); break;` commented out) | "the tags first and then a drawing of labelled groups" fails: "the check took 1579 ms, the slow way 1061 ms" |
| Per-element handler added (`.on("*", { element() {} })`) | "many small elements before the tags" fails (1504 against 1496 ms); "a huge template" fails (1465 against 1524 ms) |

The other cases pass under each break. Without the broken protection the check stays quick in them, as `result.md` says. Each protection has a case that catches its loss.

**Sensitivity.** With no load the check takes about 5 to 20 ms and the slow way 1.0 to 1.7 s. A bound of 4 times therefore trips at a slowdown of roughly 20 to 75 times. The old 200 ms bound tripped at about 10 to 40 times, so the new check is a little looser but in the same range.

**Under load.** The file passed every run:
- 3 of 3 with no load (load average about 0.5);
- 4 of 4 with 8 busy shell loops on 4 CPUs.

## Cost

| | Before (origin/main test) | After |
| --- | --- | --- |
| No load | 2.8 s | 8.2 to 9.5 s |
| 8 busy loops | 7.5 to 8.4 s | 18.4 to 27.0 s |

On a normal runner this is about 6 to 9 s more for the file. Files in the workers project run in parallel, so total CI time grows by less. That is below the level worth blocking on; see suggestion 1.

## Criteria

1. **Smoke cases within half the limit: pass.** The 90 s limit is on main through #194. `result.md` measured the slowest case at 22.1 s against a half limit of 45 s. The T-0143 review measured 35.5 s at load 8 to 11, also under 45 s.
2. **Check holds under load and fails without the protection: pass.** Shown above. I ran 4 loaded runs rather than 10; `result.md` reports 10.
3. **No test removed, skipped or weakened: pass.** The same 4 cases remain, and each regression the old check guarded against is still caught.
4. **Checks: pass.**

| Command | 0ed8b5a | d8fb2c9 |
| --- | --- | --- |
| `npm run check` | exit 0 | not rerun (comment-only change) |
| `npx vitest run --project workers share-metadata` | 82/82 | 82/82 (8.65 s) |
| `scripts/work-check lint` | 140 tasks ok | 141 tasks ok |
| `npx vitest run --project smoke` | not run | not run |

I did not run the smoke project. On the final head nothing this task touches affects it: the limit change is already on main.

## Result

`result.md` is accurate:
- The breaks, failure messages and catching cases match what I saw.
- Its list of other wall-clock assertions matches a `git grep`: `workers/view/test/sdk.test.mjs` lines 585 and 743 and `workers/api/test/screenshots.test.ts` line 359, all left with sound reasons.
- Its "After review (executive)" section matches the final head.

## Findings

None blocking.

## Suggestions

1. If CI time matters, the slow reference could read a smaller page or a part of the page, as long as the ratio margin stays wide. The suite would then not pay 1 to 2 s per case.
2. Done on the final head: the two comments that gave figures different from the measured ones now give the measured figures.
