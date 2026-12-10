---
task: T-0040
reviewer: reviewer
model: gpt-6.2-sol
reviewed_head: 23dbfe2017096ad1e40228ba624cdf636c7ccaa2
verdict: pass-with-notes
---

## Criteria

Final review round, scoped to the open C8 blocker (B3) and header-check regressions. `git rev-parse HEAD` and `scripts/agent-gh pr view 65 --json headRefOid,statusCheckRollup,url` matched the full hash above. `git diff --check origin/main...HEAD` exited 0; `git status --short --branch` showed only this untracked review. No production calls.

- **C8 / B3: fixed.** `scripts/smoke:364–382` resets each required header's value and count at the next status line and stops collecting at the blank line. Interim headers and trailers cannot satisfy a required final header. The exact-value, case-insensitive-name and single-occurrence requirements still apply to the final block. Malformed visible lines still fail. The all-block forbidden-header scan in `scripts/smoke:102–144` is unchanged.
- **C8 / regression coverage: pass.** `npx vitest run --project smoke -t 'adds an image to its own page|waits for the viewer that serves images|preview image|forbidden header|SDK-only'`: 252 passed, 344 outside the filter. This includes the four new cases at `workers/api/smoke-test/smoke.test.mjs:1628–1651`. Independent raw-wire checks below exercised required and forbidden headers together.
- **C13 / CI:** the two successful PR work-check jobs took **8m44s** and **7m09s**, both below nine minutes. This is not evidence of post-merge deploy smoke; that check and C9 remain deferred. C7 and other previously verified criteria were not reopened: the round-3 diff changes only the smoke helper, its tests, and `result.md`.

## Adversarial checks

Ran `PROBE=<mode> node "$TMPDIR/spectral-plane/T-0040/smoke-probe-r3.mjs"` against both real local Workers and the committed `scripts/smoke`, modifying only the required image GET's wire response. The response body was unchanged:

| Probe | Result |
|---|---|
| `early`: expected type only in 103, absent from final 200 | Exit 1: `image: view: header content-type is missing or differs` |
| `trailer`: expected type only in a real chunked trailer, absent from final headers | Exit 1: same content-type failure |
| `interim-wrong`: `text/html` in 103, exactly one correct type in final 200 | Exit 0: checked-image marker and `smoke: PASS` |
| `duplicate`: two same-valued final `Content-Type` fields, different casing | Exit 1: content-type failure |
| `fold`: original value-changing folded header | Exit 1: malformed response fails at the first required header comparison (CSP) |
| `interim-forbidden` and `trailer-forbidden`: correct final headers with `Set-Cookie` only in 103 or a chunked trailer | Both exit 1: `image: view: response carries a forbidden header` |

## Alignment

The change keeps the smoke's exact check focused on the representation that clients actually receive and adds meaningful block and wire-level tests (AP-017). It does not change the product CSP, feature flags, storage, or deployment permissions.

## Blocking issues

None. No new findings in the scoped threat model.

## Suggestions

- Retain the executive-accepted curl note: if curl normalizes obsolete folding into the exact expected value before dumping it, the script cannot detect the original fold. Value-changing folds still fail; HTTP/2 does not use line folding (`scripts/smoke:357–363`, `result.md:22`). This is not the round-2 response-block issue.
- One CI job had 16 seconds of headroom against C13. Watch future job times; both runs meet the contract.
