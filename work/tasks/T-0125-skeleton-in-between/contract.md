---
id: T-0125
title: The in-between pages show a skeleton of the app instead of the planet
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16, after seeing T-0123 live: "The spinning planet looks good, however, I think it would be better to have a skeleton loader. After seeing the loading page the flicker is jarring."

The page after sign-in, the hop for an arrival from a link elsewhere, and the `/authorize` hop (`waitingPage` in `workers/api/src/app.ts`, `workers/api/src/planet.ts`, styles in `app-style.ts`) show for a moment and then the app replaces them. Make that moment look like the app already loading, so the change to the real screen is not a flicker: a skeleton of the app's shell and content.

Read first: `AGENTS.md`; `waitingPage` and its callers; T-0123's `result.md`; `workers/api/DESIGN.md`; the React shell (`workers/api/app/src/`: the nav bar, the Pages screen's card grid, how the theme and light/dark mode are chosen and where that choice is stored, and what the shell shows before its data arrives).

## Scope
- **The skeleton.** `waitingPage` shows the app's frame as grey placeholder shapes: the nav bar at the app's height with the planet logo and "Spectral Plane" where the app has them, placeholders for the nav items and the account picture, and below it a content skeleton. Same background, widths, paddings and breakpoints as the app, so nothing jumps when the app takes over (wide: the app's nav and grid; phone: the hamburger layout). A soft CSS shimmer or pulse on the placeholders, still under `prefers-reduced-motion`. No spinner and no spinning planet.
- **Which content skeleton.** For a target of `/` or `/pages` (and after sign-in): the Pages screen (heading, search and a grid of card placeholders with the preview-image block on top). For any other target: a neutral one (a heading line and a few blocks). Chosen from the target's path only, from a fixed list; nothing from the request is written into the page beyond what is written today. For the `/authorize` hop (which leads to the server-rendered Allow screen, not the React app) use what fits that screen: say in `result.md` what you chose and why.
- **Theme.** These pages have no script, so they cannot read a choice the app keeps in the browser's storage. Follow light/dark from `prefers-color-scheme` with the app's default ("soft") theme colours. If the app's own first paint does the same before its script runs, match it exactly. Report in `result.md` when a flicker remains (for example the arcade theme, or a mode chosen in the app that differs from the device) and what it would take to remove it; do not add a cookie or script for it in this task.
- **Kept from T-0123:** no script, no timer, no outside resource, no heading text, the Continue link present in the HTML and shown only after about three seconds, focusable, readable by a screen reader; an accessible name for the page's state (for example `aria-busy` and a visually hidden "Loading"). The response headers, cookies and refresh target of all three pages stay byte-identical to `origin/main`; only the body and the style change.
- **Does the flicker have another cause?** Before building, look at what happens between the in-between page and the app's first paint in Chromium (a blank frame? the shell without data? a theme switch?). If the React shell itself paints something different from the skeleton before its data arrives, make the two agree (the shell's own loading state may be the right place for the same skeleton), within the React rules (FDN-027).
- **Remove** the planet-spinner styles and markup that nothing uses any more; keep the planet as the logo.
- **Tests:** update T-0123's tests that assert the planet (workerd and the Chromium test with the held refresh) to assert the skeleton: no heading or visible button at first, the link later, reduced motion stills it, headers identical. One Chromium check at a wide and a phone size that the nav bar's box (position and height) on the in-between page equals the app's nav bar's box on `/pages`.
- **Docs:** the lines in `workers/api/README.md` that describe the planet page.
- **Out of scope:** the hop's conditions, session renewal, cookies, any header, `workers/view`, governance files.

## Acceptance criteria
1. After sign-in and on a hop to `/pages`, the in-between page shows the app's nav and a Pages skeleton in the device's light or dark colours, and the app then appears with its nav bar in the same place and size; tested in Chromium at a wide and a phone size.
2. Other targets get the neutral skeleton; the choice comes from a fixed list of paths.
3. No script, no timer, no outside resource; headers, cookies and refresh target byte-identical to `origin/main` for all three pages; the Continue link behaves as in T-0123; reduced motion stills the shimmer.
4. `npm run check`, `npm run lint:react`, `npx vitest run --project workers`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
5. `result.md`: what was built, screenshots' paths (light, dark, phone) under the task's scratch folder, what causes any flicker that remains, and the founder's step (sign out, sign in with Google; open the app from a link elsewhere).

## Budget / stopping condition
About 150 tool steps. Stop and report if the skeleton cannot be shown under these pages' current content security policy, or if removing the flicker would need a script, a cookie or a header change.
Review rounds: 1
