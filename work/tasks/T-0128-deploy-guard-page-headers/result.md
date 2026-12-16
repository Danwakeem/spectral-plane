# T-0128 result

`scripts/deploy-guard` now refuses a deploy when the viewer's page policy differs from the one settled in T-0117. No product source changed.

## What the guard pins (`check_page_policy`, in `scripts/deploy-guard`)

The existing guard held the header module's dependencies but not the policy itself, so there was no mechanism to reuse for the content. This follows the same style (canonical text, compared exactly, naming the property) and runs next to `check_header_closure`.

- **`CSP` directives**: the list in `workers/view/src/header-constants.ts` must equal the 15 canonical lines. A new or removed directive, a new source in any directive (`img-src` included), or any `unsafe-` addition changes a line and is refused: "page policy: the CSP directives differ from the settled set".
- **`PAGE_CSP`**: exactly one definition, `CSP.replace(IMAGE_SOURCE, IMAGE_SOURCE + " " + FAVICON_ICO_SOURCE + " " + FAVICON_SVG_SOURCE)`. So `img-src` is the `CSP` one plus the two favicon addresses. The placeholders `{favicon-ico}` and `{favicon-svg}` and their expansions to `/favicon.ico` and `/favicon.svg` in `security-headers.ts` are pinned too.
- **The functions**: `withPageSecurityHeaders` returns `secure(..., PAGE_CSP)` and `withSecurityHeaders` returns `secure(..., CSP)`.
- **Every answer goes through them**: in `workers/view/src/index.ts` the import, the `livePage` test and `const secured = (livePage ? withPageSecurityHeaders : withSecurityHeaders)(response, env.ARTIFACT_ORIGIN)` must be present, and the handler may `return` only the SDK file and `secured`.

## Changing it on purpose

Change the source and the canonical lines in `check_page_policy` (`canonical_csp_directives` and the `need_line` calls) in the same change; a reviewer sees both. Documented in `workers/view/README.md` (header module paragraph).

## Tests (`scripts/deploy-guard.test.sh`)

- The real source passes. Rejected: `img-src` widened (a host, `*`, `https:`), a new `connect-src` source, `'unsafe-eval'` added, `object-src` and `sandbox` removed, `default-src` changed, `PAGE_CSP` widened or rewritten, the page function using the plain policy, a page answer skipping `withPageSecurityHeaders`, skipping both functions, and the handler returning an unsecured response. Each asserts the message names the property.
- The existing header-module fixtures now start from the real header module and constants (extra lines inserted after its import), so they keep testing their own rule while the pin holds.
- `EXPECTED_CHECKS` 560 to 575.

## Results

- `bash scripts/deploy-guard.test.sh`: first full run with the new cases, 575 passed, 1 failed (only the `EXPECTED_CHECKS` count, which was 560). Then set to 575: final run 575 passed, 0 failed.
- `shellcheck scripts/*`: clean. `scripts/work-check lint`: ok.
- `scripts/deploy-guard .` on the repository: ok.

## Note

Pinning by exact lines means a harmless reformat of those lines in the viewer source is refused until the guard is updated. That is intended at this size.
