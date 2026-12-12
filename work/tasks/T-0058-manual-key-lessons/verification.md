---
task: T-0058
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 9b0c45821714a6a880deeae91d2ad62a0e038425
verdict: pass-with-notes
---

# Verification of T-0058 (manual: lessons from the first real key replacement)

I reviewed `git diff origin/main HEAD`. It changes three files:
- `infra/MANUAL.md`, section "Publish keys" only: "Before you change any key" item 3 (`:163`), "Replace the `e2e` key" step 2 (`:243`), a new paragraph after step 6 (`:249`), and migration checklist steps 0, 3, 4, 5 and 6 (`:256`–`:263`).
- `work/tasks/T-0058-manual-key-lessons/contract.md` and `result.md` (new).

Nothing outside the contract's scope changed. (Step 3 of the checklist was also edited, only to say "partly done" instead of "not run", matching item 3; that is within the section and consistent.)

## Blocking findings

None.

## Findings

- **Criterion 1 is met.** Step 2 of "Replace the `e2e` key" (`:243`), the step that makes the key, says in bold to turn symbols off in the generator before generating, and says never to use the same key for two secrets. A founder following the procedure in order meets both before step 3 puts the key anywhere.
- **Criterion 2, against `packages/core/src/auth.ts`: met, with one imprecision (N1).**
  - "a key held by two `KEY_…` secrets opens nothing": true. `authenticate` returns `null` when `matches.length > 1`, without falling back to the old list.
  - The 401 causes at `:249`: a secret not deployed (the Worker sees no binding), two secrets with the same key (as above), the two copies differing by a space or new line (`KEY_FORM` refuses whitespace; `context.ts` takes the key as `\S+` after `Bearer`). All agree with the code.
  - "one symbol makes the Worker ignore the secret" (`:243`) and "the key has a symbol in it" (`:249`) are true only when the secret holds the key itself: `KEY_FORM` is `^[A-Za-z0-9]{32,128}$`, so such a value gives `fingerprintOf` null. When the secret holds `sha256:` and a fingerprint, `FINGERPRINT_FORM` accepts it whatever the key contained, so a key with symbols works. See N1. Not blocking: the instruction (turn symbols off) is right in both cases and leads to a working key; nothing a founder does by following it fails.
- **Criterion 2, rollback text against `result.md`: met.** Each claim in item 3 (`:163`) maps to the table:
  - "two deploys failed their smoke and the automatic rollback ran unattended and succeeded both times": rows 14:24:26/14:24:32 and 14:35:19/14:35:25, both "verified back".
  - "the secrets `KEY_E2E` and `KEY_AGENT_CLAUDE_CLOUD` had been added in the dashboard with no deploy running": row 14:34:20, between attempt 2's rollback (14:24:32) and attempt 3's start (14:34:58).
  - "the rollback went back to the version that held them": rows 14:34:58 and 14:35:25 (`ef1ac11d`).
  - "both names were still listed afterwards": row 14:37:01. The manual claims names only, not that a working key kept working, which matches the first sentence of "Limits".
  - "Whether a rollback puts back a key you deleted, or removes one added while a deploy was running, has not been tried": matches the second sentence of "Limits".
  - I cannot re-verify the production events themselves (the `deploy` run 48981695628, Cloudflare's version and secret lists, the cloud session's `whoami`): I had no network and they are the executive's reading. I checked only that the manual claims no more than `result.md` records.
- **Checklist.** Step 4 ("the `deploy` run's smoke passed with the new key") matches row 14:40:44. Step 5 matches row 14:47. Step 0 is ticked with no evidence in `result.md`; the contract's scope names it, so I take it as the founder's report (N3).
- **Criterion 3 is met.** `scripts/work-check lint` passes (below).
- **No existing behaviour breaks.** Docs only. The three boundaries are untouched; the change only adds warnings around publish keys.

## Suggestions (not blocking)

- **N1.** At `:243` and `:249`, say the symbol rule applies when the secret holds the key itself, e.g. "one symbol makes a secret that holds the key open nothing". Keep the advice to turn symbols off for both forms: it keeps step 3's choice open and matches `:131`. As written, a founder debugging a 401 with a fingerprint secret could chase symbols, which cannot be the cause there.
- **N2.** The old item 3 also said it was not known whether the automatic rollback succeeds at all when a secret differs between the two versions. That is still unknown: in both rollbacks seen, the two versions held the same secrets (`result.md` says so for the first; in the second, `6e8cb9ac` was deployed after `ef1ac11d` and kept its secrets). The new text no longer says so explicitly. It is implied by "has not been tried" and covered by the kept instruction "If the rollback step itself fails, change no key", so this is wording only.
- **N3.** `result.md` could record who reported step 0 as done and when, as it does for steps 4 and 5.

## What I ran

- `git rev-parse HEAD`: `9b0c45821714a6a880deeae91d2ad62a0e038425`.
- `git diff origin/main HEAD --stat` and `git diff origin/main HEAD -- infra/MANUAL.md`.
- Read `packages/core/src/auth.ts`, `workers/api/src/context.ts:17`, and the fingerprint block at `infra/MANUAL.md:212`–`220`.
- `scripts/work-check lint`: `work-check: 55 task(s) ok`, rc 0 (run before this file existed).
