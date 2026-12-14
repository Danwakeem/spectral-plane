---
task: T-0078
reviewer: reviewer
reviewed_head: 0c2e9d6baf843b7448caa3ae6cfad2acf000830b
verdict: pass
---

## Round 1 (head 246c0e58380f29b833ac4259f9e274e575ededd6)

Pass with notes, no blocking finding. All of criteria 1 to 5 held: the browser test published the three fixtures through `/mcp`; the publish check was fuzzed (about 60 hand cases plus 700,000 differential cases against `origin/main`) and let through no path that was not a served file; the viewer's headers were unchanged; the fonts were genuine Inter 4.001 and Iosevka 34.9.1 with their verbatim OFL 1.1 texts (and shadcn's MIT text) served; total font bytes were 85,776; the frozen manifest failed when `look.css` changed by one byte. Three suggestions went back to the worker: (1) the destructive button's text was 2.77:1 in dark; (2) narrow the prose rule for `@speck/look` (prose and `speck/lookup` were refused); (3) the refusal message named only `@ui-sdk/web` first.

## Round 2: the delta `246c0e5..0c2e9d6`

`git rev-parse HEAD` -> `0c2e9d6baf843b7448caa3ae6cfad2acf000830b`; working tree clean before this file. Changed: `look.css`, `sdk.ts`, `capabilities.ts`, the look tests, the frozen hash of `look.css`, both READMEs, `result.md`, the round count in `contract.md`. Scratch for this review: `/tmp/spectral-plane/T-0078/review/`.

1. **Destructive button: fixed.** New tokens `--look-destructive-fill` (light `oklch(0.577 0.245 27.325)`, unchanged; dark `oklch(0.55 0.22 27.325)`) and `--look-destructive-foreground` (`oklch(0.985 0 0)` in both modes). `look.css` uses them for `button[data-look~="destructive"]`, and hover mixes 10% black into the fill, so it only gets darker. Computed with the task's own `tokens()` and `contrast()`: text on the fill is 4.56 in light and 5.20 in dark (was 2.77). The pair `look-destructive-foreground` / `look-destructive-fill` is now in `PAIRS`, which the view test checks in both modes. The form fixture now has an enabled destructive button and an enabled secondary button. The regenerated screenshot `/tmp/spectral-plane/T-0078/shots/form-dark-desktop.png` shows a clearly readable red "Remove me".
2. **Prose rule: narrowed correctly.** `sdk.ts`: the free-text name scan in `refused()` and `refusedOnceResolved()` now runs only over `MENTIONED = PACKAGES.slice(0, 1)` (`ui-sdk/web`). The `_sdk/` checks still judge both packages: the `_sdk/@` check in `refused()`, the `SCOPES` segment check and the exact-file check `refersToUnlistedFile`. I rebuilt the branch's check and re-ran everything:
   - **Round 1 hand cases:** every wrong `/_sdk/@speck/...` form is still refused (versions, no version, directory, other file, case variants, `lookx`, other `@speck` packages, cross-scope names, `%2f`/`%40`/`%2e`/`%252e` encodings, dot segments, backslash traversal, entities, `url()` to an unlisted font, `@import` of another version, a `srcset` with a wrong version, a CSS escape). The accepted forms are the same as in round 1, and each resolves to a served file.
   - **Prose now accepted:** `@speck/look`, `@speck/look@0.1.0` in `<code>`, `speck/lookup`, and a plain URL path ending in `/speck/lookbook`. Prose naming `ui-sdk/web` without its version is still refused.
   - **Differential fuzz against `origin/main`, 300,000 random fragment strings:** 0 differences. No string was newly refused, and none without an exact path was newly accepted.
   - **Structured fuzz, 400,000 paths in five HTML/CSS/JS contexts:** 27 newly accepted, 0 that do not resolve to a served look file.
   - **Absolute fuzz, 400,000 paths, every accepted path checked against `SDK_FILES` with WHATWG `URL`:** 0 suspects.
   - The `@ui-sdk/web` code path is textually the same as on main, apart from the loop over `MENTIONED`.
   - **Tests:** `look.test.ts` adds five prose cases that are accepted over HTTP and MCP.
3. **Message: fixed, same on both adapters.** It now starts "html references an unsupported @ui-sdk/web or @speck/look (default look) version, file or form.", then gives the `@ui-sdk/web` version and the exact look line. `look.test.ts` asserts both package names in the first 120 characters on every look refusal, and that the MCP `structuredContent.error` equals the HTTP error.
4. **Frozen manifest: matches.** `sha256sum` of the seven files equals `FROZEN` in `workers/view/test/look.test.mjs`. Only `look.css` changed (`9dc41c0a...`); the fonts, `LICENSE` and `NOTICE` keep their round 1 hashes. Nothing has been released, so changing 0.1.0's hash before merge is correct.

Checks run at this head:
- `npx vitest run --project workers` -> 25 files, 753 tests passed.
- `--project view` -> 12 files, 405 passed.
- `--project smoke` -> 88 passed.
- `npm run test:browser` -> 13 files, 109 passed.
- `scripts/deploy-guard` -> ok (2 wrangler configs).
- `bash scripts/deploy-guard.test.sh` -> 540 passed, 0 failed.
- `scripts/work-check lint` -> 75 task(s) ok.

Neither README overstates anything: `workers/api/README.md` and `workers/view/README.md` now say that only `_sdk/` paths are judged for the look.

## Blocking findings

None.

## Suggestions

- Minor, carried from round 1: Iosevka is served at weights 400 and 700 only, so a page's `font-weight: 600` on a heading or label is drawn at 700. This is harmless but undocumented. The look is tested in Chromium only, as the result states.
- On light backgrounds the destructive fill itself is 4.76:1, and on dark backgrounds 3.64:1. That is enough for a non-text boundary (3:1); nothing needs to change.
