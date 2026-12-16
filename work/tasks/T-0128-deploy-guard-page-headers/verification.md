---
task: T-0128
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: db55e24a1c5d632d0505fda18f92db0be42fcf58
verdict: pass-with-notes
---

# T-0128 verification

Round 1. Risk `standard`. I reviewed commit db55e24, which is one commit on `origin/main` 0cd29f8 (branch `t-0128-main2`).

How the review went:
- I first did the full review on f64b126, the same work on the earlier main.
- `git diff f64b126~1 f64b126` and `git diff db55e24~1 db55e24` are identical.
- The new main does not change `workers/view/src` or `scripts/` (`git diff --quiet f64b126~1 0cd29f8 -- workers/view/src scripts`).
- I re-ran every check below on db55e24.

How I tested:
- Mutations ran in extracted copies of the commit, in `/tmp/spectral-plane/T-0128-review/`, each reset with `git checkout --` before the next.
- I changed no tracked file. The only change left in the worktree is this file.

## Scope

The diff touches only these files:
- `scripts/deploy-guard` (+60): `check_page_policy`, run next to `check_header_closure`.
- `scripts/deploy-guard.test.sh`.
- One line of `workers/view/README.md`.
- `contract.md` and `result.md` in the task folder.

No product source or governance files changed.

## Criteria

1. **The guard passes on the current source and fails, naming the property, on each of the three broken cases: met.**
   - **Current source.** `scripts/deploy-guard .` reports "ok (2 wrangler config(s))".
   - **Contract cases.** Each fails, and the message starts "page policy:":
     - `img-src` widened (a host, `*`, `'unsafe-inline'`): "the CSP directives differ from the settled set".
     - `object-src` removed, `sandbox` removed: the same message.
     - A page answer that skips the function, whether by `return livePage ? response : secured`, an early `return await route(...)` inside the `try`, or `return response`: "the viewer's handler may return only the SDK file and the answer made by withPageSecurityHeaders or withSecurityHeaders".
   - **My other mutations, all refused:**
     - `'unsafe-eval'` added to `script-src`.
     - An extra `connect-src https:` directive.
     - `PAGE_CSP` widened with `+ " https:"`, and a second `PAGE_CSP2` definition.
     - The page function given `PAGE_CSP.replace("{images}", "*")`, and the page function using `CSP`.
     - The favicon expansion changed to `artifactOrigin + "/"`.
     - `livePage = false`.
   - After each mutation, the restored tree passes again.
2. **Commands: met.**
   - `bash scripts/deploy-guard.test.sh`: 575 passed, 0 failed. This equals `EXPECTED_CHECKS=575`, as `result.md` says.
   - `shellcheck scripts/*`: clean.
   - `scripts/work-check lint`: 123 tasks ok.
3. **`result.md`: met.** It says what is pinned: the 15 `CSP` directives, the one `PAGE_CSP` definition, the favicon placeholders and their expansions, both functions, and the handler's import, live-page test, `secured` line and returns. It also says how to change these on purpose: change the source and the canonical lines in `check_page_policy` in the same change.

The README sentence (`workers/view/README.md`, header module bullet) matches what the guard does.

## Blocking issues

None.

## Suggestions

- **S1 (guard completeness).** Two mutations still pass the guard:
  - In `secure()`, changing `.replaceAll(IMAGE_SOURCE, artifactOrigin + "/i/")` to `"*"`. This widens the `img-src` actually served. Only the two favicon expansions are pinned; the `{sdk}`, `{state}` and `{images}` ones are not.
  - Adding `secured.headers.delete("Content-Security-Policy")` before `return secured` in `index.ts`.

  The viewer tests still catch both, because they assert the full expanded policy (`workers/view/test/security-headers.test.mjs`, `view.test.mjs`). So no boundary is open. A later change could pin the other three `replaceAll` lines with `need_line`.
- **S2 (test fragility).** The rewritten `headers()` fixture assumes the header module's import is on line 4 (`head -n 4` / `tail -n +5`). If a comment line is added above the import, the fixtures' extra lines end up somewhere else without any error. Finding the import line with grep would be sturdier.
- **S3 (known trade-off).** Because the guard pins exact lines, a harmless reformat of the viewer source is refused until the guard is updated. `result.md` says this, and it is intended.

## Not verified

- CI on the pull request, which is the full check.
- Production: the guard runs before a deploy and changes nothing served.
