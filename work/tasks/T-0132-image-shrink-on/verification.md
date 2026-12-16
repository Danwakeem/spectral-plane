---
task: T-0132
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: fc8912093ac0a3d3254b8540686fecbf6aee7fc7
verdict: pass-with-notes
---

# T-0132 verification

Round 1. Risk `standard`. I reviewed commit fc89120, which is one commit on `origin/main` 78f9d78 (branch `t-0132-main3`).

How the review went:
- I first did the full review on ffa8c3b, the same work on the earlier main 85d6124.
- That review found two test problems, N1 and N2 (below). The worker fixed both in `workers/api/test/images.test.ts`.
- **8f122f0 (on main f61a26b).** I compared `git diff 85d6124 ffa8c3b` with `git diff f61a26b 8f122f0`. Apart from blob indexes and line offsets, the only differences are those two fixes.
  - The main it sits on adds only T-0131: the pinned strip in the app, a browser test, `DESIGN.md`, a README paragraph outside the Images section, and the T-0131 task files.
  - I re-ran every check below on 8f122f0, after a fresh `npm run build:app`.
- **fc89120 (on main 78f9d78).** `git diff 78f9d78 fc89120` is byte-identical to `git diff f61a26b 8f122f0`.
  - Main 78f9d78 adds only T-0134's research report (`docs/research/R-0021-siri-ai.md` and the T-0134 task files).
  - On fc89120 I re-ran `scripts/work-check lint` and `workers/api/test/images.test.ts`.

How I tested:
- I changed no tracked file. After each mutation I restored the tree with `git checkout --`.
- The only change left in the worktree is this file.
- No test, local run or check called a Cloudflare service.

## Scope

- The only product change is `IMAGE_SHRINK = { on: true }` in `workers/api/src/images.ts`, with its comment rewritten.
- Comments only: `workers/api/src/env.ts`, `packages/core/src/capabilities.ts` (the `shrinker` doc comment), the header and photo-step comments of `scripts/smoke`, and `workers/view/test/fixtures/shrink-api-entry.mjs`.
- Docs: `workers/api/README.md` and `infra/MANUAL.md`.
- Tests: `workers/api/test/images.test.ts`, and one test title in `workers/api/smoke-test/smoke.test.mjs`. No assertion in the smoke test changed.
- Untouched: `wrangler.jsonc` (the `IMAGES` binding as before), `scripts/deploy-guard`, `.github/workflows/deploy.yml`, all limits, and governance files.
- `SMOKE_EXPECT_IMAGE_SHRINK` is set nowhere in the workflows. The photo step still requires exactly what it did before.
- The MCP and HTTP descriptions are unchanged. This is correct: they already say up to 3,000,000 bytes is accepted and made smaller.

## Criteria

1. **Shrinking on by default, and the fallback exactly as before: met, tested in workerd.**
   - **Shrinking on the default configuration.** In `images.test.ts`, the "a picture made small" block sets no switch.
     - `afterEach` restores the module's own value, `DEFAULT_SHRINK`, captured before any test.
     - Over HTTP and MCP, a 2.9 MB JPEG goes to the stand-in. The call is one transformation, `{width: 1600, height: 1600, fit: "scale-down"}`, output as JPEG at quality 80.
     - The stand-in's 300,000-byte answer is what is stored and counted.
     - A PNG still over 500,000 bytes gets one more transformation as a JPEG. After that it is stored, or refused as still too large.
   - **Location data.** The workers tests do not check it: their stand-in returns fixed bytes. The smoke project's photo step checks it through the local Miniflare Images simulator (`shrink-api-entry.mjs`, with the binding on). There, a 4,000 × 3,000 JPEG of about 2.5 MB with GPS must be served at most 1,600 pixels a side, at most 500,000 bytes, and with none of the fixture's GPS values. That step passes.
   - **The fallback.** When Images throws as in a `9422` refusal, answers with something that is not a picture, answers with another type, or answers empty:
     - a 400,000-byte PNG is stored as sent;
     - a 2 MB PNG is refused `too_large` with the old words ("at most 500000 bytes: make it smaller yourself").
     - When only the second transformation of a PNG fails, the picture is stored as sent.
     - With no `IMAGES` binding and the switch on (the test now sets it itself, the N2 fix), the old rule applies.
   - **Code reading** (`addImage` and `shrunk`, `capabilities.ts:1398-1509`):
     - `shrunk` catches every failure and returns null.
     - There are at most two calls, the second only for a PNG, and there is no loop or retry.
     - Images is asked only after the key, the page and the limits are checked.
     - `addImage` in `images.ts` builds a shrinker only for a caller with a key and a present binding.
     - So each picture added costs at most one transformation, or two for a PNG re-encoded as a JPEG.
2. **No test or local run reaches the real Images service, and the deploy smoke's requirements are unchanged: met.**
   - **Workers project:** the real wrangler config with `remoteBindings: false`, and the `images` binding has no `remote: true`. Miniflare therefore runs its local images worker (sharp).
     - The generic "as sent" tests now pass through that local simulator: it fails on their fake bytes, and the fallback stores them as sent. Mutation 1 below shows this.
     - The shrinking tests replace `env.IMAGES` with a hand-written double.
   - **View project:** runs without the binding (`workers.mjs` defaults to `images=false`).
   - **Smoke project:** adds the binding, locally, only for the shrinking entry.
   - **`npm run dev`** (wrangler 4.170) simulates the binding locally.
   - **The deploy smoke** is unchanged, as described under Scope.
3. **Commands: met.** On 8f122f0 (whose diff is identical to fc89120's):

   | Command | Result |
   | --- | --- |
   | `npm run check` | pass |
   | `npx vitest run --project workers` | 47 files, 1279 tests passed |
   | `npx vitest run --project view` | 15 files, 437 tests passed |
   | `npx vitest run --project smoke --testTimeout=400000` | 202 tests passed |
   | `scripts/deploy-guard .` | "ok (2 wrangler config(s))" |
   | `shellcheck scripts/*` | clean |
   | `scripts/work-check lint` | pass |

   On fc89120:

   | Command | Result |
   | --- | --- |
   | `scripts/work-check lint` | pass, with this file in place |
   | `npx vitest run --project workers workers/api/test/images.test.ts` | 75 tests passed |

4. **`result.md`: met.** It covers:
   - what changed;
   - which tests changed and why;
   - how to read the deploy's smoke output: `smoke: ok: image: made small: …` means Images answered; `smoke: image: made small: not checked (…)` means it did not;
   - the founder's step: none, and never press "Activate Cloudflare Images & Stream".

   It still describes the test change as it was before the N1 and N2 fixes. The fixes are recorded here.

## Docs

- **`infra/MANUAL.md`, "Cloudflare Images"** is true and says each thing the contract asks for:
  - the switch is the code constant, and the PostHog flag no longer exists;
  - the Free allowance and `9422`, with the pricing page's words and the date it was read;
  - the founder's check of 2026-12-16, with the quote;
  - never press "Activate Cloudflare Images & Stream" without a founder decision;
  - turning it off is a one-line PR;
  - how to read the smoke output.
- **`workers/api/README.md`:** the Images section, the old "deliberately off" note (now "Making pictures small is on") and the smoke paragraph are true. So are the comment in `env.ts` and the doc comment on `IMAGE_SHRINK`.

## Mutations

| # | Change | Head | Result |
| --- | --- | --- | --- |
| 1 | Fallback rethrows instead of returning null (`shrunk`'s catch) | ffa8c3b | Many `images.test.ts` tests fail: the "as sent" ones, the 9422 and other-answer fallbacks, and the second transformation failing. |
| 2 | Product switch back to `{ on: false }` | ffa8c3b | 75/75 passed. This was finding N1. |
| 3 | Product switch back to `{ on: false }` | 8f122f0 | 18 of 75 fail. On the real code, 75/75 pass. |

## Findings

- **N1 (fixed since ffa8c3b).** `afterEach` forced `IMAGE_SHRINK.on = true`, so no test pinned the product's default. Mutation 2 survived. The fix restores the module's own value, and mutation 3 now fails.
- **N2 (fixed since ffa8c3b).** "works with no Images binding at all, shrinking on" had lost its own `IMAGE_SHRINK.on = true` inside the "off" block, so it was testing the off case. It sets the switch again.

## Suggestions (not blocking)

- `scripts/smoke` still prints "IMAGE_SHRINK is off, or Images did not answer" when the photo is refused. Reword it later, together with its smoke test (`result.md` already notes this).
- With the switch on and Images failing, a file over 3,000,000 bytes is refused as "must be at most 3000000 bytes as sent". With the switch off, the words were "at most 500000 bytes: make it smaller yourself". 500,001 to 3,000,000 bytes gets exactly the old words. This is T-0085's documented design, and the agent's next try gets the old message.
- Whether production's Images answers for an account that has not activated the product is not known until the first deploy. Read the smoke's `made small` line on that deploy.
