---
id: T-0194
title: The first paint uses the theme and mode you chose
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: standard
---

## Objective
From the founder's backlog (picked up on the founder's word, 2026-12-20): "The skeleton pages have no script, so they follow the device. With a mode chosen in the app that differs from the device, or the arcade theme, every full load paints the device's colours first and then switches. A cookie holding only the theme and mode lets the server paint the right one. It holds no secret."

## Scope
- When a person chooses a theme (normal or Arcade) or a mode (light, dark, or follow the device) in the app (`workers/api/app/src/lib/appearance.ts` and where it is used), the choice is also kept in a cookie that holds only those two values.
- The server uses it for the first paint of the app's shell (`workers/api/src/app-react.ts`: the `<html>` attributes/classes the app's CSS keys on, so the skeleton and the app's first frame already have the chosen colours) and of the server-rendered pages of `app.speck.page` (`workers/api/src/app.ts`, `oauth.ts`, their stylesheet), where that is a small change; if those pages cannot follow Arcade without restyling, they follow the mode only, and the result says so.
- The cookie: a fixed name, values from a closed list only (anything else is ignored and treated as no cookie, never echoed into the page), `Path=/`, `SameSite=Lax`, `Secure`, about a year, not `HttpOnly` only if the app must write it from script (say which and why). It is never read for anything but appearance and is not a sign-in signal.
- Whatever the app stores today (for example in `localStorage`) keeps working; a person with an old stored choice and no cookie gets the cookie on their next load or choice, without an effect (set it where the appearance is first applied or on the choice).
- The app's Content-Security-Policy stays as strict as it is: no inline script is added for this.
- Responses that vary by the cookie must not be cached across people (check the shell's cache headers).
- Out: the public viewer `speck.page` (pages there are not themed by the app), the page's frame, new themes.

## Acceptance criteria
1. With mode dark chosen on a light device: a full reload's very first paint is dark (the response's HTML already carries what the CSS needs; shown by reading the HTML of the response, and by a screenshot taken before the app's script runs or with script disabled).
2. The same for Arcade.
3. "Follow the device" removes the forcing: the first paint follows the device again.
4. A cookie with an unknown or hostile value (markup, a very long value) changes nothing and appears nowhere in the response.
5. Sign-in, the session cookie and every `/_api/` rule are untouched; the workers tests for them pass.
6. Tests in the workers project for 1 to 4 at the response level (the HTML for each cookie value; the hostile value). One browser assertion, added to an existing React browser test, that choosing dark then reloading gives a dark first document. No new test file unless there is no fitting one.
7. `npm run lint:react` and `npm run check` pass; `npx vitest run --project workers` passes; `npm run build:app` after the last source change, THEN the browser file(s) you touched and `app-react` pass (the reviewer runs the whole suite). `workers/api/README.md` says the cookie exists, what it holds and that it is not a secret.

## Budget / stopping condition
About 80 tool steps. Stop and report if this needs inline script, a weaker policy, or would make a signed-out response differ per person in a cache.
Review rounds: 0
