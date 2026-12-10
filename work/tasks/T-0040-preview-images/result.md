---
task: T-0040
author: worker
---

## Summary

An agent can add a PNG or JPEG to its page and get an address at `https://speck.page/i/<imageId>` to name in `og:image` (R-0005 §7, option A).

- **Core:** `addPreviewImage` and `viewImage`. The type is read from the bytes. `e2e` and other keys are kept apart.
- **API:** `POST /v1/artifacts/{id}/images` and MCP `add_preview_image`, behind `spectral-preview-images` (`workers/api/src/images.ts`). The RPC method `resolveImage` has no flag. Migration `0004` (`images`). The nightly clean-up deletes `e2e` images' rows and files.
- **Viewer:** `GET`/`HEAD /i/<imageId>` with the full security header set, no flag. `robots.txt` adds `Allow: /i/` for the preview bots. The CSP is unchanged.
- **Tooling:** `scripts/agent-artifact image ID FILE`. `scripts/smoke` waits for the new `robots.txt`, then adds an image to its own page and reads it back.
- **Docs:** both Worker READMEs (what to add to a page, the rollback floor, the real preview check) and R-0003 (§1.1, §1.4, revision 6.10).

## Review round 1

The reviewer failed `8e2e75f` on two points. Both are fixed.

- **C7, clean-up race.** An `e2e` image added while the clean-up ran lost its row and kept its file. After deleting the rows, the clean-up now also lists and deletes everything under `artifacts/<id>/images/` for each page it deleted. It lists after the rows are gone, when the foreign key stops any new image row for those pages. Test: `cleanup.test.ts`, "deletes the file of an e2e image added while the clean-up is running", which adds the image between the clean-up's read and its delete. It fails without the fix.
- **C8, folded headers.** `header_matches` now fails unless every line of the response's headers is a status line, blank, or one whole `name: value` line without a stray CR. So one bad line fails whichever header is compared first, which on the viewer is the CSP. Tests: three malformed `Content-Type`s sent over a raw socket through the whole smoke, and the line rules against the function alone. Without the fix, 8 of those 9 fail on macOS (the ninth is the well-formed control).
- **A limit of C8 that depends on curl.** The CI runner's curl (which the deploy also uses) joins a folded line to the one before it before the script sees it; macOS curl 8.7.1 doesn't. There, a fold that changes the value is still refused, by the exact comparison, but a fold that leaves the joined value exactly as expected can't be seen. So on that runner the two folded cases already failed before the fix, and the bare-CR case and the line-rule tests are what show it. The first CI run after the fix (`338b2d6`) failed on this difference, in the two folded tests' expected message only.

Also corrected, from the suggestions: the exit-3 list in `workers/api/README.md` now names `image`.

What remains of C7: an upload that **fails** after the sweep (its page was deleted in between) can still leave a file, as any add that fails between the file write and the row insert can. If the sweep itself fails, the rows are already gone, so only a racing file would be left behind. The clean-up now makes one R2 list call for each expired `e2e` page.

## Review round 2

The reviewer failed `6bbaa8b` on one point: the smoke passed an image whose `Content-Type` came only in a `103 Early Hints` interim response. `header_matches`, which judges every required header, now looks only at the final response's block: the last status line and the headers up to the blank line. Tests: the reviewer's case over a raw socket through the whole smoke, and three block cases against the function alone. The checks for headers that must be **absent** still read every block.

## Acceptance criteria

| # | Met by |
|---|---|
| 1 | `workers/view/test/images.test.mjs`, "serves a PNG and a JPEG…": exact bytes, type, and the page's own header set with only `content-type` changed, `GET` and `HEAD`. |
| 2 | `workers/api/test/images.test.ts`, both adapters: SVG, HTML, GIF, a truncated signature, empty, eight kinds of bad base64 or bad type, 500,001 and 1,000,000 bytes refused with nothing stored; 500,000 accepted. |
| 3 | `workers/view/browser-test/images.test.mjs`: a file with a PNG signature followed by HTML runs and loads a subresource when served as HTML without headers (control), and does nothing when opened at `/i/`. |
| 4 | `images.test.mjs`, "makes a taken-down page's images the usual 404…", including an image added while the page is down. |
| 5 | CSP: `header-constants.ts` is untouched and the existing header tests pass. Browser test: the same markup loads the image from an unprotected page and is blocked by `img-src` from a published one. |
| 6 | `workers/view/test/robots.test.mjs`. |
| 7 | `workers/api/test/cleanup.test.ts` (rows and R2 files of `e2e` only). `rollback.test.ts`, "the clean-ups from before images": the production (18736ab) and increment 1 statements, copied, delete an `e2e` page that has an image and keep another's page and image. |
| 8 | `scripts/smoke`; smoke tests "waits for the viewer that serves images" and "adds an image to its own page and reads it back". |
| 9 | **Pending**: after the rollout, by the founder. The steps and the pass bar are in `workers/view/README.md`, "Real preview check". |
| 10 | `images.test.mjs`: with the flag on for `e2e` only, an agent key is refused and nothing is stored; then the old Workers, over the same D1 and R2, serve the `e2e` page's exact bytes and answer `/i/` like an unknown link. The fixtures in `workers/view/test/fixtures/before-images/` are esbuild bundles of the viewer, and of the API's `ViewResolver` with its core and store, at 18736ab. |
| 11 | `images.test.mjs`, "with the flag off" and "with the flag down" (PostHog answering 503), on a non-`e2e` page that names its image. |
| 12 | `images.test.ts`, "parses an MCP add_preview_image body of 500,000 bytes once"; CPU below. |
| 13 | `ci-local` below. CI is on the PR. The deploy log is checked after the merge. |

### CPU time (criterion 12)

Node v26.14.0, arm64 (macOS), the real `handleMcp` bundled over stub D1 and R2, a 666,835-byte body holding a 500,000-byte image; median of 7 groups of 25 calls after warm-up, 3 runs:

| | ms CPU |
|---|---|
| plain `JSON.parse` of the body | 0.20 to 0.22 |
| `handleMcp` `add_preview_image` | 1.72 to 1.82 |
| of which base64 decode | 0.06 to 0.08 |
| of which SHA-256 | 0.22 |

Whole-body `JSON.parse` calls per request: 1. This is not workerd or production CPU, and excludes D1 and R2. The smoke's largest-image step is the production evidence.

## How to verify

```sh
npm ci --ignore-scripts
npm run check
npx vitest run workers/api/test workers/view/test
npx vitest run --project smoke
npx vitest run --config vitest.browser.config.ts workers/view/browser-test/images
bash scripts/agent-artifact.test.sh
caffeinate -is scripts/ci-local --no-merge
```

## Test output

`scripts/ci-local --no-merge` on macOS before review round 1, exit 0 in 360 s (after the fixes: exit 0 in 337 s, 1448 and 48 Vitest tests, shell suites unchanged):

```text
agent-artifact.test: 886 passed, 0 failed
agent-flags.test: 432 passed, 0 failed
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
agent-publish.test: 478 passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 262 checks passed, 0 failed
clean-scratch.test: 44 passed, 0 failed
deploy-guard.test: 535 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 32 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 114 passed, 0 failed
infra-gate.test: 732 passed, 0 failed
infra-guard.test: 138 passed, 0 failed
shadowing.test: 50 passed, 0 failed
vendor-sdk.test: 60 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 408 checks passed, 0 failed
 Test Files  20 passed (20)
      Tests  1438 passed (1438)
 Test Files  5 passed (5)
      Tests  48 passed (48)
```

### Added test time

Local, against 18736ab on the same machine:

| Suite | Base | This branch |
|---|---|---|
| `vitest run --project smoke` (two runs each) | 183 s, 171 s | 185 s, 193 s |
| `agent-artifact.test.sh` | 776 checks, 35 s | 886 checks, 44 s |
| new browser file | — | under 2 s |

**The first CI run was too slow:** its two jobs took 8m00s and 9m06s, against about 6.5 to 7.5 minutes on recent `main` pushes, mostly because the smoke tests' extra CPU slowed the shell suites running beside them. Local CPU time of the smoke project (user + sys) was 439 s on base and 518 s at that commit.

The fix is in `scripts/smoke`: `header_matches` now uses bash builtins instead of a subshell, `grep` and `tr` for every header of every viewer response. The rule is unchanged (exactly one header of that name, with exactly that value), and the existing header tests cover it. After it the smoke project takes **346 s CPU and 157 s wall** (583 tests), less than base. CI times for the final head are on the PR.

After review round 1, the smoke project takes 369 s CPU and 164 s wall (592 tests), and the line check keeps to bash builtins.

Also to keep it down: only one smoke test sends the 500,000-byte image (others use 64 bytes through `SMOKE_LOCAL_IMAGE_BYTES`, read in loopback mode only), and the forbidden-header matrix runs the `robots.txt` gate once, not three times.

## Limitations and follow-ups

- Criterion 9 is pending, and LinkedIn is unverified.
- The rollback fixtures cover the code that serves a page and `/i/`. They don't include the old API's HTTP and MCP routes, which serve neither.
- The smoke's last step (500,000 bytes over MCP) is printed and not judged, as R-0005 §12 Q3 asks. The contract doesn't mention it. Check its line in the deploy log: `smoke: image: largest allowed (500000 bytes), not judged: …`.
- A file with a valid signature and a broken body is accepted; dimensions and decoding aren't checked (non-goal).
- The core decodes with `Uint8Array.fromBase64`, which workerd and Node 26 have but the ES2024 types don't, so it is typed locally.
- An API rolled back to before images leaves `e2e` image files behind (accepted in R-0005 §7.3).
- On macOS, `tr` fails on a picture's bytes in a UTF-8 locale. The new command runs it in the C locale and stops if it fails, so the key check can't be skipped.

## Proposals

- Harness: the deny rule for `scripts/agent-artifact` also matches a shell command that only mentions the path (listing it, or editing it or its docs). Workers then have to use the file tools. Worth a note in `work/README.md`, or a narrower pattern.
