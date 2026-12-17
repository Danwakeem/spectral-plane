---
id: T-0163
title: The app's page view no longer tries to apply a page's own styles to the app
status: done
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-017]
risk: standard
---

## Objective
Found in the T-0152 security review: when the app shows a page that has its own `<style>` block (the page view at `/pages/<id>`), the app shell tries to apply that style and the app's security policy blocks it. It fails safe, but logs one console error on every such page view, and it made the Browse browser test narrow its console watch. The founder now opens the project's own records in the app daily (FDN-082), so the error shows on every visit.

## Scope
- Find where the shell picks up the page's style (start from `workers/api/app/src/routes/page-comments.tsx`, the comment library it uses, and `workers/api/src/app-react.ts` for the frame address) and stop it at the cause: the page's html belongs in its frame only. Do not loosen the app's security policy and do not silence the console.
- Widen the Browse browser test's console watch back to what it was before it was narrowed for this error (see `workers/view/browser-test/browse-react.test.mjs` and its history).
- FDN-027: no `useEffect`, no timers in product code. `npm run lint:react` must pass.
- Out: the security headers, the frame's own policy, the chat preview, any new feature.

## Acceptance criteria
1. Opening a page with a `<style>` block in the app's page view logs no console error and no policy violation; the page still looks the same inside its frame. The Browse browser test, with its watch widened, shows it.
2. No security header of the app or the frame changes (say how you checked).
3. `npm run build:app`, `npm run check`, `npm run lint:react`, the browser test file you changed and `scripts/work-check lint` pass.

## Budget / stopping condition
About 50 tool steps. Stop and report if the error comes from the frame's own document rather than the shell, or if the only fix is a policy change.
Review rounds: 0
