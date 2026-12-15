---
task: T-0090
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 91c6903a7791d3cb263c4e6d849f2ed2ffb15ea9
verdict: pass-with-notes
---

## Verdict

Pass with notes. Every acceptance criterion holds when the pages are used as a person would, nothing that worked before breaks, and the three boundaries (publish keys, take-down, what the public viewer serves) are untouched: the diff changes only app markup, `/app.css`, tests, docs and the smoke's wording. No blocking finding.

## What I ran (worktree at 91c6903, base origin/main 88d2e4b)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | clean |
| `npx vitest run --project workers` | 28 files, 1046 passed |
| `npx vitest run --project smoke` | 1 file, 122 passed |
| `npm run test:browser` | 17 files, 134 passed (includes `sign-in`, `google-sign-in`, `allow`, `app-design`, `my-pages`, `keys`, `agents`) |
| `shellcheck scripts/*` | clean |
| `scripts/work-check lint` | 87 task(s) ok |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `npm pack lucide-static@1.91.0` and a script comparing each `LUCIDE` entry to the inner elements of `icons/<name>.svg` | all 9 icons byte-identical |
| Downloaded `https://brand.github.com/GitHub_Logos.zip` | `INVERTOCAT_PATH` is byte-identical to the path in `GitHub_Invertocat_White.svg` and `GitHub_Invertocat_Black.svg`; the dropped `<g clip-path>` clips to the file's own 98 x 96 box |
| Fetched `developers.google.com/identity/branding-guidelines` | colours #131314 / #1F1F1F / #747775 / #8E918F and padding 12 px, G, 10 px, text, 12 px are on the page, matching `app-style.ts`; "Continue with Google" is an allowed wording |

No scratch test files were added to the repository. Downloads live under `$TMPDIR/spectral-plane/T-0090-review/`.

## Checks

1. **Threat model.** `SECURITY_HEADERS` and the CSP are not in the diff; `app-design.test.ts` still asserts all headers on every page. Every `<svg>` comes from `icons.ts`: `icon(name)` takes `IconName`, a key of a `const` object, and every call site passes a literal. The two brand marks are constants. No value from a person, key, agent or provider reaches SVG. `alert()` gets text that is `esc`-ed or fixed in code. Forms keep method, action, hidden fields (`csrf`, `artifactId`, `takedownId`, `keyId`, `agentId`) and `type="submit"`. Take down stays `destructive-outline` and Revoke stays `destructive`. The new test asserts that no page contains `<use>`, `<image>`, `<foreignObject>`, `<style>`, `<script>` or a non-stylesheet `<link>`, that every `<svg>` is `aria-hidden`, and that every `<svg>` is one of the closed set. The GitHub mark is only on `/auth/github` and the G only on `/auth/google`.
2. **Moved assertions.** The wording changes in browser tests, `google-sign-in.test.ts` and the smoke are one-for-one. The `allow.test.ts` regex still pins `href="/auth/github">`, a `class="mark …"` svg, and the exact words up to `</a>`; `.` does not cross lines and the mark has none. That is not a meaningful weakening. The smoke: both places now look for `Continue with GitHub`, which is what `signInButtons` serves. The wait loop doubles as the "new version is live" gate, so it now waits for this deploy's words, which is right. The smoke project runs against the real workers (`startWorkers`), and its passing case prints `smoke: ok: app home: … a sign-in link`, so the new grep matches the real page. The svg-stripping in `agents`, `my-keys` and `my-pages` keeps the exact surrounding markup; see suggestion 1 for the one place it narrows a check.
3. **Icons.** Lucide 1.91.0, all nine shapes unchanged. The ISC notice and Feather's MIT notice (both `external-link` and `log-out` are on Feather's list in the package's LICENSE) are in the header of `icons.ts`, and DESIGN.md points to them. The GitHub mark is exact. For the Google G, see "Not verified".
4. **Acceptance criteria.** (1) `grep '<svg' workers/api/src` finds only `icons.ts`, and each entry names its source. (2) Both buttons show their marks in the screenshots, and both flows pass in the browser tests. (3) Headers are unchanged and the no-style/no-script test covers the pages with icons. (4) In the screenshots (light and dark, phone), the interface icons follow the text colour: red on Take down, white on Revoke, muted on the notes. The GitHub mark is white on the dark button in light mode and black on the light button in dark mode, and the G keeps its colours. `browser-test/app-design.test.mjs`, which checks 40 px buttons at 390 px wide and no sideways scroll, passes. No screenshot shows sideways scrolling. (5) Every check listed passes, DESIGN.md has "Icons and logos", and the screenshots are in the folder.
5. **Regressions.** None found: GitHub sign-in, Google sign-in (stand-in flag), Allow with sign-in, keys, agents and my-pages all pass in a browser.

## Blocking findings

None.

## Suggestions (not blocking)

1. In `my-pages.test.ts` ("only the tags in the page are ours"), the test strips every `<svg>…</svg>` before collecting tags. A regression that let an agent's title through as raw `<svg>…</svg>` would no longer fail there. The evil titles include `<script>` and `<img>`, which still catch an escaping break, and `app-design.test.ts` checks svgs only on its own pages, not that listing. A tighter version would strip only the strings in the closed set (as `KNOWN_SVG` does) or add `expect` that every svg on that page is in the set.
2. The smoke has no failing case for "app home: no sign-in link". This was already true before this task. It would cost one row in `smoke.test.mjs`.
3. The Google button has 4 px corners and GitHub's has 8 px, so the two buttons are not quite the same shape. The guidelines also allow Google's "Rounded" shape (pill), so making both match, either way, is a design choice left for later.
4. Google asks for Google Sans Medium, but the policy cannot load it, so the app uses the system font stack. This is a known, stated deviation; flag it to the founder before turning `sign-in-google` on.
5. The Lucide check was a one-off script. If more icons are added later, a small `scripts/` check against a pinned package would make the "unchanged" claim repeatable (AP-017).

## Not verified

- **Google G, byte for byte.** The "Generate HTML Button Element" output is produced by script on the guidelines page, and the static HTML I fetched does not contain it, so I could not reproduce the worker's byte comparison. The G in `GOOGLE_G` is Google's standard four-colour G (#EA4335, #4285F4, #FBBC05, #34A853, 48 x 48, with the `fill="none"` frame). It is the same G that Google's generated button markup carries, and it is plausibly Google's own artwork. Google's static sample SVGs on the same page draw a slightly different G export (40 x 40, #E94235 / #FBBC04). I judge the artwork plausible and from Google, not confirmed by me byte for byte.
- GitHub's clear space is taken from the proportions of the `_Clearspace` file (about one sixth of the width) rather than from written guidance. I did not fetch brand.github.com's prose page.
- The after-merge deploy smoke on production, and the real Google and GitHub buttons there (`sign-in-google` stays off).
- Desktop-width screenshots were not opened. I looked at the phone-width ones (home light and dark, pages dark, keys light). The browser test covers the 390 px rule.
