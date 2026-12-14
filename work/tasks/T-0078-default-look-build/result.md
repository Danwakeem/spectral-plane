# T-0078 result: a default look that a page links in one line (R-0013 task 1)

## Files changed
- `workers/view/assets/_sdk/@speck/look@0.1.0/`: `look.css` (14,531 bytes, 3,964 gzipped), four subset `woff2` fonts, `LICENSE` (shadcn MIT, Inter OFL 1.1, Iosevka OFL 1.1, verbatim) and `NOTICE` (sources, releases, how the fonts were subset).
- `packages/core/src/look.ts` (new): the version list, the address (`LOOK_PATH`, `LOOK_LINK`) and the words (`LOOK_WORDS`), written once. `packages/core/src/index.ts` exports them.
- `packages/core/src/sdk.ts`: the publish check judges two packages (`@ui-sdk/web` and `@speck/look`) by one rule set (review correction 1). Every existing rule and its tests are unchanged. `packages/core/src/sdk-files.ts`: the seven look files added (same order as `scripts/vendor-sdk` writes).
- `packages/core/src/capabilities.ts`: the refusal's message also gives the look's one line.
- `workers/api/src/mcp.ts`: `LOOK_WORDS` as the server's `instructions` and at the start of `publish_artifact`'s description. One handler serves every host, so both answer alike.
- `scripts/vendor-sdk`, `scripts/vendor-sdk.test.sh`: only `assets/_sdk/@ui-sdk/` is replaced; `assets/_sdk/@speck/` is kept and added to the list (one new case, 63 pass).
- `scripts/smoke`: a "default look" section after the SDK checks. `workers/api/smoke-test/smoke.test.mjs`: three new passing lines, three failing cases (changed look bytes, wrong media type, a wrong version that publish accepts), and the test proxy now passes `font/*` bodies through byte for byte.
- Tests (new): `workers/view/test/look.test.mjs` (frozen manifest, what the CSS may load, token contrast, serving), `workers/view/test/look-contrast.mjs` (oklch to contrast helper), `workers/api/test/look.test.ts` (words on both hosts, accepts and refusals on both adapters), `workers/view/browser-test/look.test.mjs` (Chromium, real two-Worker stack). `workers/view/test/sdk.test.mjs`: one assertion widened (`assets/_sdk` holds `@speck` and `@ui-sdk`).
- Docs: `workers/api/README.md` (publish, smoke), `workers/view/README.md` (the default look section, the tests table).
- `work/tasks/T-0078-default-look-build/contract.md`: not touched (status stays `in-progress`).

## How each criterion is met
1. `browser-test/look.test.mjs`: three fixtures (article, comparison, form), each published **through `/mcp`** with only the link line, opened in Chromium under the viewer's real headers: light and dark, 360 and 1,280 pixels. Per page: CSP starts `sandbox allow-scripts; default-src 'none'`, no violation, no failed request, every `/_sdk/` response 200 with `text/css; charset=utf-8` / `font/woff2`, `Inter` on body and `Iosevka` on `h1`, `document.fonts` reports both loaded, background `oklch(1 0 0)` / `oklch(0.145 0 0)` (shadcn neutral), `scrollWidth <= innerWidth`. Also: a page's own rules and its own `:root` token win (written before the link); `<html class="dark|light">` pins; controls and checkbox rows are at least 44 px; focus ring 2px solid `--foreground`; reduced motion gives `0s`; a 7-column table scrolls inside itself at 360 px. 18 tests pass. Screenshots: below.
2. `workers/api/test/look.test.ts`: look@0.9.0, no version, another file, a directory, another package under `@speck`, `lookx`, `LOOK.css`, and a dot-segment path are each refused (400, `invalid_request`) over HTTP and MCP with the same error, and the message contains the exact line `<link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">`. The link line is accepted on both. `workers/view/test/sdk.test.mjs` passes with one assertion widened (the directory listing); no refusal test was touched (282 pass).
3. `look.test.ts` runs `initialize` and `tools/list` on the key endpoint and on the app's own host (`APP_ORIGIN/mcp`): both contain the address, the line, "unless the person asked for a style" and "keep the look it has"; `instructions` equals `LOOK_WORDS` and the two hosts answer identically.
4. Header set: `look.test.mjs` shows a page that links the look gets exactly the same headers as one that does not, and the CSP still names `style-src 'unsafe-inline' https://speck.page/_sdk/`. No viewer source, `_headers`, or route changed; the existing view, sdk-only, security-header and isolation tests pass unchanged. The smoke (88 tests) passes, including the new step (`smoke: ok: look: 7 files: 200, the repository's bytes, _sdk headers, media types`, `look page`, `look wrong version publish`); its three new failing cases fail with the named messages.
5. Licences read in each project's own repository and recorded below and in `NOTICE`; the licence texts are served as `/_sdk/@speck/look@0.1.0/LICENSE`. Font bytes: 85,776 in all (target was under 150 KB).
6. After merge and deploy (executive): the smoke fetches the look from production; check C with at least one agent that is not Claude Code is still to be added here. Not done by this task.

## Fonts, licences, sources, sizes
| Font | Release and file | Licence | Licence text (read) | Output | Bytes |
| --- | --- | --- | --- | --- | --- |
| Inter 4.1 (variable) | https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip: `InterVariable.ttf`, `InterVariable-Italic.ttf` | SIL OFL 1.1, "Copyright (c) 2016 The Inter Project Authors"; no Reserved Font Name | https://github.com/rsms/inter/blob/v4.1/LICENSE.txt (identical to `LICENSE.txt` in the zip) | `inter-latin.woff2`, `inter-italic-latin.woff2` | 26,804 and 28,688 |
| Iosevka 34.9.1 (Regular, Bold) | https://github.com/be5invis/Iosevka/releases/download/v34.9.1/PkgWebFont-Iosevka-34.9.1.zip: `TTF/Iosevka-Regular.ttf`, `TTF/Iosevka-Bold.ttf` | SIL OFL 1.1, "Copyright (c) 2015-2026, Renzhi Li (aka. Belleve Invis)"; no Reserved Font Name | https://github.com/be5invis/Iosevka/blob/v34.9.1/LICENSE.md | `iosevka-regular-latin.woff2`, `iosevka-bold-latin.woff2` | 15,140 and 15,144 |
| shadcn/ui tokens | values from https://ui.shadcn.com/docs/theming (`.md`), neutral theme | MIT, "Copyright (c) 2023 shadcn" | https://github.com/shadcn-ui/ui/blob/main/LICENSE.md | (CSS only) | n/a |

Neither OFL file declares a Reserved Font Name (the name tables and the licence headers were checked), so the subset files, which are modified versions, may keep their family names in the CSS. The sources' own SHA-256 are in the scratch root, not the repository: `InterVariable.ttf` 4989b125..., `InterVariable-Italic.ttf` d6f1f6a1..., `Iosevka-Regular.ttf` 1ba24b81..., `Iosevka-Bold.ttf` 19889735....

**Choice.** Iosevka itself (not another cut): its licence is clear, and it is the family `opencode.ai`'s "OpenMono" is cut from. Regular (code, labels) and Bold (headings), the two weights that are used. Inter is the variable font with the weight axis limited to 400 to 700 and the optical size fixed at 14, so two files (upright, italic) cover all text weights.

**Subsetting commands** (a one-off, outside the repository; Python venv in the scratch root, nothing Python in the repository):
```
S=$TMPDIR/spectral-plane/T-0078          # downloads: $S/dl-inter, $S/dl-iosevka-3491 (curl -L of the two release addresses above, unzip)
python3 -m venv $S/tools/venv && $S/tools/venv/bin/pip install fonttools brotli    # fonttools 4.69.1, brotli 1.2.1
U='U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2010-2015,U+2018-201A,U+201C-201E,U+2020-2022,U+2026,U+2030,U+2032-2033,U+2039-203A,U+20AC,U+2122,U+2190-2193,U+2212,U+2215'
V=$S/tools/venv/bin
$V/fonttools varLib.instancer $S/dl-inter/InterVariable.ttf opsz=14 wght=400:700 -o $S/out/inter-inst.ttf -q
$V/pyftsubset $S/out/inter-inst.ttf --unicodes="$U" --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk,tnum,case' --flavor=woff2 --no-hinting --desubroutinize --output-file=inter-latin.woff2
# the same two commands for InterVariable-Italic.ttf -> inter-italic-latin.woff2
for w in Regular Bold; do $V/pyftsubset $S/dl-iosevka-3491/TTF/Iosevka-$w.ttf --unicodes="$U" --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk' --flavor=woff2 --no-hinting --output-file=iosevka-${w,,}-latin.woff2; done
```

## Screenshots (for the founder), under the scratch root
Light and dark, phone (360) and desktop (1,280), in `/tmp/spectral-plane/T-0078/shots/`:
- `/tmp/spectral-plane/T-0078/shots/article-light-phone.png`, `article-light-desktop.png`, `article-dark-phone.png`, `article-dark-desktop.png`
- `/tmp/spectral-plane/T-0078/shots/comparison-light-phone.png`, `comparison-light-desktop.png`, `comparison-dark-phone.png`, `comparison-dark-desktop.png`
- `/tmp/spectral-plane/T-0078/shots/form-light-phone.png`, `form-light-desktop.png`, `form-dark-phone.png`, `form-dark-desktop.png`

Regenerate with `LOOK_SHOTS=<dir> npx vitest run --config vitest.browser.config.ts workers/view/browser-test/look.test.mjs`.

## Verification (real output)
```
scripts/deploy-guard                           -> deploy-guard: ok (2 wrangler config(s))
npx tsc --noEmit -p .                          -> (no output, exit 0)
shellcheck scripts/smoke scripts/vendor-sdk scripts/vendor-sdk.test.sh -> (no output, exit 0)
bash scripts/vendor-sdk.test.sh                -> vendor-sdk.test: 63 passed, 0 failed
npx vitest run --project workers               -> Test Files 25 passed (25); Tests 748 passed (748)
npx vitest run --project view                  -> Test Files 12 passed (12); Tests 405 passed (405)
npx vitest run --project smoke                 -> Test Files 1 passed (1); Tests 88 passed (88)
npm run test:browser                           -> Test Files 13 passed (13); Tests 109 passed (109)
scripts/work-check lint                        -> work-check: 75 task(s) ok
```

## Choices and limitations
- **Cards** are `data-look="grid"` children and `data-look="card"`, not `main > article` (a whole page wrapped in `<article>` would become one card). Hooks: grid, card, wide, and on a button quiet, secondary, destructive. All are documented as an API.
- **Focus ring** is drawn in `--foreground`, not shadcn's `--ring` (light `--ring` is about 2.6:1 on white, under the 3:1 floor); `--ring` colours a focused field's border.
- **Control heights** are 44 px (R-0013 floor), a little taller than shadcn's own 36 px; field borders use shadcn's `--input`, as light as shadcn's (a thin line, not a 3:1 boundary). Not a text-contrast or focus floor.
- **Contrast** of text pairs is checked in both modes (lowest pair passes 4.5). `--muted-foreground` on `--muted` is not used by the stylesheet and is not claimed.
- **The look uses `light-dark()`, `oklch()`, `color-mix()`, `:has()` and cascade layers** (all in current Chrome, Safari and Firefox); tested in Chromium only.
- **Table** is `display:block; width:max-content; max-width:100%`, so a short table is as wide as its content and a wide one scrolls inside itself.
- **The publish check now refuses any mention of `speck/look` not followed by a served version** (the same rule it has for `ui-sdk/web`): prose that names the package without a version is refused, the error gives the line.
- **Check C** (real agents, one not Claude Code) and the production smoke are for the executive after merge and deploy (criterion 6).
- Nothing in `infra/`, `.github/` or governance files changed; no deploy; no cloud resource; no new charge.

## Proposals
- None needing a decision. If agents write poor structure under check C, R-0013 task 3 (`get_page_starter`) is the next step.

## Round 2 (review suggestions 1 to 3, before the look is frozen)
1. **Destructive button in dark.** New tokens `--look-destructive-fill` (light `oklch(0.577 0.245 27.325)`, dark `oklch(0.55 0.22 27.325)`, shadcn also darkens it in dark) and `--look-destructive-foreground`; hover mixes 10% black into the fill (always darker). Button text on fill, now in `PAIRS` for all three buttons: primary 17.16 light / 14.22 dark, secondary 16.42 / 14.48, destructive 4.56 / 5.20 (it was 2.77 in dark). The form fixture now has an enabled secondary and an enabled destructive button (so they appear in the screenshots and the 44 px check).
2. **Prose rule.** `sdk.ts`: only `@ui-sdk/web` is judged wherever it is written (`MENTIONED`); `@speck/look` is judged only as a `_sdk/` path, against the exact served files and the existing dot-segment/encoding handling, so no path that is not an exact served file passes. `@ui-sdk/web` rules unchanged. New tests accept `@speck/look`, `@speck/look@0.1.0`, `<code>` mentions, `speck/lookup`, `@speck/lookalike` and `@speck/look@9.9.9` in prose, over HTTP and MCP; all earlier refusals still pass.
3. **Message.** Now starts "html references an unsupported @ui-sdk/web or @speck/look (default look) version, file or form.", then the `@ui-sdk/web` version (the sentence the old test pins is still contained) and the exact look line. HTTP and MCP identical (tested). No smoke text pinned the old message.
- `look.css` changed, so its hash in the frozen manifest changed (last time: the look is not released). READMEs updated for the rule and message.
- Tests: workers 753, view 405, smoke 88, browser 109 (13 files), deploy-guard ok, work-check lint ok (75), tsc clean.

## Proof after the merge (executive, 2026-12-14)
- Merged as `e29754a` (#122). Deploy 49187489979 succeeded; its smoke on production printed `look: 7 files: 200, the repository's bytes, _sdk headers, media types`, `look page: 200, published bytes, header set`, `look wrong version publish: refused, and the error gives the right address`, and `smoke: PASS`.
- Fetched from this session at 00:55 UTC: `https://speck.page/_sdk/@speck/look@0.1.0/look.css` answered 200, `text/css`.
- Criterion 6's check C (an agent that is not Claude Code, asked for a page with no style named) is not done yet: it waits for the founder's try.
