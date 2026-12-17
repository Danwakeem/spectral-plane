# T-0156 result

## Built
- `packages/core/src/capabilities.ts` (`copyTemplate`): the answer gains `viewUrl`: for a public copy `new URL("/a/<linkId>", ctx.viewBase).href` (the viewer's origin, the same address the page's card on Pages opens); `null` for a private copy. Nothing in the request can set it.
- `workers/api/app/src/routes/browse.tsx`: after a successful copy the action redirects to the answer's `viewUrl` (the router makes a full navigation for another origin); it first checks the address is an http(s) URL whose path is exactly `/a/<link>` with no query, fragment or credentials. With no usable `viewUrl` (a private copy, none can be made today) it keeps `/pages/<id>`.
- Docs: `workers/api/README.md` (route answer, landing place) and `workers/api/DESIGN.md` (Browse bullet). `board.ts` does not mention the landing place, so it is unchanged.

## Tests
- `workers/api/test/app-templates.test.ts`: the copy route's answer carries `viewUrl` equal to `VIEW_BASE` + `/a/<link>` (added to the existing main-path test).
- `workers/view/browser-test/browse-react.test.mjs`: after Make my copy the tab ends on `${view}/a/<link>`, the board's lanes load, and the console is watched for the whole run (the T-0152 narrowing is removed); going back to `/pages`, the Board card's link has that same href.

## Checks
- `npm run build:app`, `npm run check`, `npm run lint:react`: clean.
- `npx vitest run --project workers workers/api/test/app-templates.test.ts`: 16 passed.
- `npm run test:browser -- browse-react`: 3 passed.
- `scripts/work-check lint`: run after this file was written.
- No new timer or effect; no header changed.

## Founder proof (2026-12-16)
- The founder made a public copy of the board from Browse and it opened at its public link (confirmed in the executive session; recorded from the handoff of 2026-12-17).
