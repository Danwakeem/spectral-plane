# T-0127 result

Documentation and tests only. No file under `src/` changed.

## Note by note

- **T-0125 S1:** done. The stale planet sentence at the end of the hop bullet in `workers/api/README.md` is gone. Only the Continue-link and no-script sentence stays.
- **T-0125 S2:** done. `workers/api/test/app-react.test.ts` matches `<style` with the `i` flag and pins `<style nonce="..."><SKELETON_CSS></style>`.
- **T-0123 S1:** done. New test in `workers/api/test/allow.test.ts`: a sign-in callback carrying an old session cookie inside the renewal window gets exactly one session cookie, the new one.
- **T-0123 S3:** done. The page after sign-in with no authorize cookie is compared byte for byte with `waitingPage("Signing you in", "/pages")`, and has no `/authorize`.
- **T-0124 S1:** done. A "Rollback floor for restricted pages (T-0124)" paragraph is in the Deploy section of `workers/api/README.md`.
- **T-0124 S7:** done. The screenshots bullet now says the ten-minute job and the nightly catch-up.
- **T-0119:** done. The misleading comment in `workers/view/browser-test/app-comments-react.test.mjs` now says what the test checks. The README "Not found" wording is corrected: the box shows an error or stays blank (the 404 has `frame-ancestors 'none'`).
- **T-0121 S3:** done. One sentence added in the forged-pick paragraph of `workers/api/README.md`: picks before the person presses Comment, the first pick after picking begins is believed, accepted because the snapshot is shown before Save.
- **Stale `/keys` wording:** `infra/MANUAL.md` line 73 `/next/pages` is now `/pages`. The root `README.md` (38 lines) has no `/keys` or `/next/` wording, and neither does any other README. The only remaining mentions in `workers/api/README.md` are accurate (the redirects, `POST /keys`, "once `/keys`" in a history note), so nothing was changed there.
- Not done by choice: T-0123 S2, S4, T-0124 S2 to S6 and T-0125 S3, S4, T-0121 S1, S2, S4 and T-0119 S3, S4 (not documentation or tests only, or product behaviour).

## How the tests were checked
- Removed the `getSetCookie().some(...)` clause in `renewed` (`src/app.ts`): the new `allow.test.ts` test fails. Restored.
- Replaced the style's content in `src/app-react.ts` with `x`: the `app-react.test.ts` test fails. Upper-cased the `<style>` tag: it fails too. Both restored.

## Checks
- `npm run check`: pass.
- `npx vitest run --project workers`: 45 files, 1265 tests passed.
- `npm run test:browser`: 31 files, 338 passed, 3 skipped.
- `shellcheck scripts/*`: pass.
- `scripts/work-check lint`: 122 tasks ok.
