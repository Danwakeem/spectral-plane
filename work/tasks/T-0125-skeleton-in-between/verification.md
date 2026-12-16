---
task: T-0125
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 40072b8dfb514259da1f6724c94294148979b8e4
verdict: pass-with-notes
---

# T-0125 verification

Round 1. Risk `standard`. I reviewed commit 40072b8, which is one commit on `origin/main` 87d8d1c (`git merge-base --is-ancestor origin/main HEAD` holds). I read the whole diff (17 files).

How I tested:
- My probes ran as temporary test files: one in workerd, and one in Chromium against the browser-test stack.
- I ran the same workerd probe against an extracted copy of `origin/main` in my scratch folder.
- I removed both probe files and reverted the two product-code mutations with `git checkout --`. The only change left in the worktree is this file.
- Scratch output is in `/tmp/spectral-plane/T-0125/review/`.

## Criteria

1. **After sign-in and on a hop to `/pages`, the app's nav and a Pages skeleton in the device's colours, then the app with its nav bar in the same place and size: met.**
   - **Worker's tests.** The four box comparisons in `stay-signed-in.test.mjs` passed in my full browser run: wide and phone, light and dark, comparing the page that waits, the shell before its script, the app's loading state and the app.
   - **Probe method.** My own Chromium probe recorded the real flows frame by frame. It used a `requestAnimationFrame` log in every document plus a CDP screencast. The flows were: a real sign-in (dark, 1280 px) and cross-site link arrivals at `/pages` (wide and phone, light and dark), at `/access` and at a page's Comments view.
   - **No blank frame.** In every flow each frame had either the skeleton (`.sk-shell`) or the app's `<header>`. The order was always: skeleton (page that waits, then the shell), then the app's loading state, then the real screen.
   - **The bar does not move.** The top bar's box was `0,0,1280,56` (wide) and `0,0,390,56` (phone) in every frame of every flow.
   - **No light flash on a dark device in the default mode.** The background was `rgb(16, 15, 37)` from the first skeleton frame to the end. The screencast's mean luminance stayed at 24–27 out of 255 throughout `link-wide-dark`.
   - **Screenshots.** I looked at the worker's screenshots and at my own frames (`review/browser/*/NNN.png`). Bar, search, tabs and the card grid line up with the app.
2. **Other targets get the neutral skeleton, from a fixed list: met.**
   - `skeletonKind` takes the path before `?`/`#` and matches it exactly against `["/", "/pages"]` and `["/authorize"]`. Anything else is `plain`.
   - **Odd addresses.** I tried `/pages?q="><style>…<script>…`, `/pages?x=%3Cb%3E`, `/pages/%2e%2e/authorize` (the URL parser makes it `/authorize`, so the Allow card), `/next/%3Cscript%3E`, `/next//evil.example`, `/pages/<id>?<i>=1`, `/?a=%22%27`, `/next/authorize`, `/PAGES` and `/pages/`. Each skeleton was one of the three fixed strings, with lengths 2423, 1517 and 294 bytes. Outside the skeleton, every page was byte-identical to `origin/main`.
   - **The shell.** It uses `skeletonFor(pathname)` and is reached only for `SCREENS` or `COMMENT_VIEW`. With `/access?q=%3Cx%3E` the query does not appear in the body.
3. **No script, no timer, no outside resource; headers, cookies and refresh target byte-identical; Continue link as in T-0123; reduced motion: met.**
   - **Probe, branch against `origin/main`.** For each of these, status, every response header, every `Set-Cookie` (values masked) and the refresh target are identical:
     - the hops of `/pages?q=x`, `/`, `/access` and `/pages/<id>?thread=t`;
     - the `/authorize` hop (`_hop=1`);
     - the real GitHub callback's "Signing you in" page (state cookie cleared, `__Host-session` with `Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict`, refresh to `/pages`);
     - the shell of `/pages`;
     - `/app.css`.
     This is also true by construction: `waitingPage` still calls `html()` with the same arguments except the body.
   - **No outside resource.** The skeleton is inline SVG plus `/app.css`. `SKELETON_CSS` has no `url(`, `@import` or `@font-face`. The name "Pixelify Sans" loads nothing on these pages.
   - **Continue link.** In Chromium, one Tab from page load focused the `Continue` link while its opacity was still 0. The accessibility tree is `main > paragraph "Loading", paragraph > link "Continue"`. The link becomes visible at about 3 s (the worker's test, and my screenshots `held-light-0s.png` and `held-light-3s.png`).
   - **Reduced motion.** It sets `animation: none` on `.sk-b` (browser-tested). In the React skeleton it is `motion-reduce:animate-none`.
4. **Commands: met.**
   - `npm run check`: clean.
   - `npm run lint:react`: clean.
   - `npx vitest run --project workers`: 44 files, 1245 passed.
   - `--project smoke`: 196 passed.
   - `npm run test:browser`: 30 files, 331 passed, 3 skipped. It passed on the first run.
   - `bash scripts/deploy-guard.test.sh`: 560 passed, 0 failed.
   - `scripts/work-check lint`: 120 tasks ok.
5. **`result.md`: met.** It covers what was built, the screenshot paths (light, dark, phone), the causes of the remaining flicker and the founder's step. It also says which skeleton the `/authorize` hop got and why: the Allow card, because that screen has no app bar and uses the neutral palette. The `.sk-sheet` box matches `main` in `/app.css` (30rem, `2.5rem auto`, `1.5rem` padding).

### The React shell (beyond the in-between pages)

- **Content-Security-Policy is byte-identical** to `origin/main` once the nonce is masked. It still has no `unsafe-` and no new source. The existing test that asserts this still passes.
- **The nonce covers the style.** The one `<style>` carries the same nonce as `<meta name="style-nonce">` and the header, and the nonce differs between two responses. With the nonce attribute removed (a mutation), `app-react.test.ts` fails.
- **In Chromium:**
  - No CSP violation, page error or React or hydration error in any flow. The only console errors were 404s for the three preview pictures that do not exist yet, and the view's existing `webrtc` directive warning on the Comments view. Neither comes from this task.
  - After mount there is no `.sk-shell`, one `<header>` and no `aria-busy`, and the root's first child is the app's own tree. `createRoot` clears the pre-filled root; nothing is duplicated.
  - The nonce'd `<style>` stays in `<head>`. Its `:root:has(.sk-shell)` and `html:has(...)` rules stop matching once the skeleton is gone: the final `html` background was the app's own in every flow. `.vh` matched nothing in the app.
- **FDN-027.** `skeleton.tsx` uses no effect hook and no timer (`npm run lint:react` is clean). Its colours match `app/src/app.css` `:root` and `.dark` token for token.
- **Signed-out visits.** They are unchanged: the shell is only reached after `session === null` redirects, and the hop pages for signed-out arrivals were in the comparison above. All existing shell tests pass.

### The changed assertions

- **`app-react.test.ts`.** The old line forbade any `<style` (case-insensitive). The new one requires the list of `<style …>` tags to be exactly `[<style nonce="${nonce}">]` for this response's nonce, and keeps the ban on `style=` and `on…=` attributes. It is still strict: an extra or un-nonce'd `<style>` fails it. Two small weakenings are in S2.
- **`allow.test.ts`.** One `toContain` moved from the planet to the skeleton's opening tag. Refresh, title, link and the absence of `<h1>` and `<script>` are still pinned, so it is as strict as before (T-0123's S3 still applies).
- **The smoke step.** It now greps for `<div class="sk sk-shell sk-pages"` in the hop of `/pages?q=smoke`. The Worker writes that string deterministically for a `/pages` target, whatever the query, so it will not fail wrongly in production unless something rewrites HTML in transit, which was equally true of the planet grep. Both changed failing cases pass.

### Do the tests bite?

I made two mutations, and each one failed tests:
- An attribute derived from the request target added to the skeleton markup: 2 tests in `stay-signed-in.test.ts`, 1 in `allow.test.ts` and 1 in `app-react.test.ts` failed.
- The nonce removed from the shell's `<style>`: `app-react.test.ts` failed.

## What still changes on screen (honest list)

- **A mode chosen in the app that differs from the device.** I measured this case: "Light" chosen on a dark device. The page that waits and the shell are dark, then the app's loading state switches to light. The screencast's mean luminance went from 27 to 243 in one frame, so the whole screen flashes from dark to light.
  - **On `origin/main`, for reloads and direct visits:** the shell painted light, because it had no `dark` class before the script ran. So for this person, a plain reload of `/pages` gains a dark-to-light flash it did not have before.
  - **For the default "System" mode:** this task removes the opposite flash.
  - `result.md` documents the cause and the fix (a cookie or a script). See S3.
- **The brand's letters.** On the page that waits, "Spectral Plane" is in the system font. It switches to Pixelify when the shell's styles load. The box width is held, so nothing moves.
- **Below the first row.** The data replaces the shapes:
  - With fewer pages than the skeleton draws (six wide, three on a phone), the grid ends early.
  - The tablist's width differs by about 3 px with real counts.
  - The empty state, folders or notices change the height.
- **The pulse restarts** at each handover (page, shell, loading state). This is opacity only.
- **The sign-in page `/` itself** is still the neutral palette (`rgb(10, 10, 10)` dark), so the colour changes when the sign-in hands over to the skeleton. In real use GitHub's page comes in between. Out of scope.

## Blocking issues

None.

## Suggestions

- **S1 (docs).** `workers/api/README.md:112`, the hop bullet, now describes the skeleton. At its end it still says: "The pages that wait (the hop's, the one after sign-in, and `/authorize`'s) show only the 8-bit planet from the logo, inline SVG animated by `/app.css` (spin and wobble, `prefers-reduced-motion` stills it)…". That sentence contradicts the new text and describes CSS that was removed. Delete it, or rewrite it as the link and no-script sentence only.
- **S2 (test).** In `workers/api/test/app-react.test.ts:116`, the `<style\b` match lost the old `/i` flag, so an upper-case `<STYLE>` would not be caught. The style's content is also not pinned. To tighten it:
  - add the `i` flag;
  - add `expect(text).toContain(\`<style nonce="${nonce}">${SKELETON_CSS}</style>\`)`.
- **S3 (follow-up).** A person whose chosen mode differs from the device now sees a dark-to-light (or light-to-dark) switch on every full load of a screen, reload included. Before, they saw it only after the in-between pages. If the founder uses a mode other than System, the cookie that `result.md` proposes is the fix. That would be a follow-up task with its own header and cookie review.
- **S4 (accessibility, minor).** The only text of the page that waits, "Loading", is inside the `aria-busy="true"` element. Some screen readers do not read a busy region's content until it is no longer busy. The React skeleton gives "Loading" `role="status"`. Doing the same on the server page, or putting the paragraph outside the busy element, would make the two agree. This is within what the contract asked for, so it is not a defect.

## Not verified

- Safari, Firefox and in-app browsers (`:has()` support, and how they paint across the refresh).
- A real phone, a classic (non-overlay) scrollbar, and a real screen reader.
- What the founder's real account looks like, with its own number of pages, folders and theme.
- Production: the smoke step was checked against its stand-in only.
- The `/authorize` hop's Allow card was not compared on screen with the real Allow screen. I judged it from the markup and the CSS only.
