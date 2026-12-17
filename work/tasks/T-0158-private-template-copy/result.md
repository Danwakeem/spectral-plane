# T-0158 result

## Built
- `copyTemplate` no longer refuses a restricted copy of a state-keeping template; its starting slots are written as for a public copy. `visitorsCanChange` with `restricted` is still refused. `needsState` and `TEMPLATE_NEEDS_PUBLIC` were used by nothing else and are removed (core, app `TemplateData`, list answer, tests, README).
- Browse: Private is enabled with "Only you, signed in to this app."; a private copy lands on `/pages/<id>` (existing path).
- Board prompt (`templates/board.ts`): on a public address (`/a/`) the prompt is unchanged byte for byte (a test hashes it against the pre-change text). Elsewhere the script writes a second prompt that names the page by id (last segment of the frame address) and title, and replaces the "Anyone who has the link…" sentence.
- `readMyPageState` passes a guest's slot through as `"guest"`; `workers/api/README.md` "Restricted pages" and the templates entry, and `workers/api/DESIGN.md` Browse line, updated.

## Files
packages/core/src/{capabilities.ts,index.ts,templates/index.ts,templates/board.ts}; workers/api/app/src/{lib/api.ts,routes/browse.tsx}; workers/api/{README.md,DESIGN.md}; tests workers/api/test/{app-templates,app-page-state}.test.ts, workers/view/browser-test/browse-react.test.mjs.

## Tests and commands
- `npm run build:app`, `npm run check`, `npm run lint:react`: pass.
- `npx vitest run --project workers`: 52 files, 1372 tests pass (new: private copy allowed/state written/`visitorsCanChange` refused/unknown at `/s/`; prompt hash and private prompt content; guest label).
- Browser: `npx vitest run --config vitest.browser.config.ts browse-react page-state-react`: 5 passed, 9.2 s for both files; the one added private-copy test (lands in app, five lanes, prompt names id and holds no link or privacy claim, row is restricted) is a few seconds.
- Smoke not changed (no step asserted the refusal), so not run. `scripts/work-check lint`: see end of this file.
- The `/a/` answer of a private copy as unknown is covered through `viewState`/`writeState` (the viewer's reads); `/a/` itself is the existing restricted-page test of the viewer, unchanged.

## Deviations
- Added a `DESIGN.md` line fix (stale wording about the disabled Private) beyond the listed scope.
- The private prompt avoids the word "Spectral" because a template test forbids it in page html; it says "my pages".
- AC2 (set_state with the owner's key shown after the next read) is covered by the existing restricted-page tests in app-page-state (agent write, app read) rather than a new browser test.

## Review round 1 fix
The first version showed the "private page / Only I can see" prompt on every non-`/a/` address, wrong for a public board in the frame and for a chat preview. Now: `/a/` unchanged (hash test); exactly `/_frame/pages/<uuid>`: neutral prompt; anywhere else: the pre-T-0158 text with "(paste this page's public link here)". Tests extend the prompt test in `app-templates.test.ts`.

## Prompt in the app's frame (first line, last line)
```
You are helping me keep a board up to date. The board is a page in my pages, titled "Board", with the page id <id> (look it up with get_artifact or list_artifacts, and pass that id as artifactId to the state tools). Its cards are ...
...
Keep card details free of secrets, passwords, keys and private links.
```

## Founder proof (2026-12-16)
- The founder made a private copy of the board from Browse and it opened in the app (confirmed in the executive session; recorded from the handoff of 2026-12-17).
