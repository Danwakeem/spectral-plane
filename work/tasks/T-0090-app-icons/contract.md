---
id: T-0090
title: The app's pages use one free icon set and the brands' own sign-in marks
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-012, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-15: "There are plenty of free icon fonts out there could we use a popular one so we have access to some icons and logos instead of hand drawing?" Stop drawing icons and logos by hand on `app.speck.page`. Use Lucide (the icon set shadcn/ui uses; ISC licence) for interface icons, and Google's and GitHub's own published marks on the two sign-in buttons. The Google button's "G" in `workers/api/src/app.ts` was drawn from memory in T-0089; it must be Google's own artwork before the flag `sign-in-google` is turned on.

Start from `workers/api/src/app.ts` (the sign-in buttons, the top bar, the cards, `SECURITY_HEADERS`), `workers/api/DESIGN.md`, `workers/api/test/app-design.test.ts`, and the review suggestions in `work/tasks/T-0089-google-sign-in/verification.md`.

## Scope
- **Icons as inline SVG, not a font.** The app's policy is `default-src 'none'; style-src 'self'`: a font file or an outside file cannot load and the policy does not change. Add one small module (for example `workers/api/src/icons.ts`) holding the SVG of each icon used, copied unchanged from Lucide at one named version, with the licence notice Lucide's ISC licence asks for (in the module and in a `THIRD-PARTY` note or the README, whichever the repository already uses; if none, a short section in `workers/api/DESIGN.md`). Icons take their colour from `currentColor`, are sized by a class in `/app.css`, and are `aria-hidden` beside visible text. Do not add Lucide as a runtime dependency or a build step; copy only the icons used.
- **Use them where they help, sparingly:** the actions on a page's card (Open, Take down, Put back), Make a key, Revoke, Sign out, the alerts, and the empty states. A button keeps its words; no icon-only button.
- **The brands' own marks:** the Google "G" taken from Google's sign-in branding guidelines and the GitHub mark from GitHub's logo page, unchanged in shape and colour, at the sizes and with the clear space those guidelines ask for. State in the result where each file came from and which guideline rules were applied. If the session cannot fetch them, stop and report; do not redraw from memory.
- **One wording on both sign-in buttons** (T-0089 review suggestion 2, R-0012 §6): "Continue with GitHub" and "Continue with Google". Move every assertion and smoke check that reads the old words; list each in the result.
- **Write the rule into `workers/api/DESIGN.md`:** icons come from Lucide at the named version, inline, never drawn by hand; brand marks come from the brand's own files; how to add one.
- **Screenshots:** signed-out home with both buttons (stand-in flag on), Your pages and Keys and agents, light and dark, 390 and 1280 wide, deviceScaleFactor 2, under `work/tasks/T-0090-app-icons/screenshots/`.
- Out: any change to routes, forms, cookies, checks, headers or the content security policy; the viewer and the looks under `/_sdk/`; published pages; a favicon or a product logo; turning any flag on; `.github/`, governance files.

## Threat model
- `SECURITY_HEADERS` stay byte-identical. No `style=` attribute, `<style>`, `<script>`, `<use href>` to another origin, `<image>`, `<foreignObject>` or event attribute enters any page; the test that asserts this over the app's pages keeps passing and gains the SVG cases.
- Icon markup is a closed set of constants chosen in code. No value from a person, a key, an agent or a provider ever selects or becomes SVG.
- Every form keeps its method, action, hidden fields and button semantics; a destructive button is not made to look like a safe one by its icon.
- A brand mark is used only on that brand's sign-in button, so the button cannot mislead about where it leads.

## Acceptance criteria
1. No hand-drawn icon or logo remains in `workers/api/src`: every `<svg>` served by the app comes from the icons module, and each entry there names its source (Lucide name and version, or the brand's page).
2. The signed-out home shows "Continue with GitHub" and, with `sign-in-google` on in the test stack, "Continue with Google", each with its brand's own mark; both sign-in flows work exactly as before (browser tests).
3. Response headers of every app page are byte-identical to before, and the no-inline-style / no-script assertion covers the pages with icons.
4. Icons follow the text colour in light and dark, and buttons are still at least 40 px tall at 390 px wide with nothing scrolling sideways.
5. `npx tsc --noEmit -p .`, the workers project, `npm run test:browser`, the smoke project, `shellcheck scripts/*` and `scripts/work-check lint` pass with no assertion weakened; `DESIGN.md` carries the rule; screenshots are in the task folder. After merge: the deploy's smoke passes.

## Budget / stopping condition
About 120 tool steps. Stop and report rather than widen: if the brand files cannot be fetched; if a brand guideline cannot be met without a change to the policy; or if an existing security test can only pass by weakening it.
Review rounds: 1
