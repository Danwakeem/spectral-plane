# T-0212 result

## What was built
- `workers/api/app/src/components/space-picker.tsx`: the picker (a dropdown menu near the Pages title): Personal, the person's spaces (name as text, their own role beside it), then "New space…", which opens the app's name dialog (`NameDialog`, now with an optional `label`). Success goes to `/pages?space=<id>`; a refusal is shown in the server's words.
- `lib/spaces.ts`: `canIn(space)` (what a role may do) and `pagesAddress(space, more)` (the one place that builds Pages addresses; no `space` for Personal).
- `lib/api.ts`: `getSpaces`, `makeSpace`, and an optional `space` on every call the Pages screen makes; `inSpace()` leaves the key out for Personal, so it is never sent empty or null.
- `routes/pages.tsx`: the loader reads `?space=`, lists spaces, and loads pages and folders for that space. A space the person has no role in (or empty, or unknown) loads nothing of it and shows a not-found card with "Back to Personal" and the picker. Every internal link (breadcrumb, folder cards, search form, Clear, "where" links, pinned strip, tabs) keeps the space. The router action and the fetcher `send` carry `space`.
- Roles (`Can`) are passed to `PageCard`, `FolderCard` and the bulk bar; an action the role does not allow is not rendered.
- `routes/browse.tsx`: `/browse?space=<id>` makes a copy in the space (Contributor and Admin); private only, with the Public option hidden.

## Decisions beyond the contract's words
- Template copy lives on Browse, not Pages. Pages shows a "New page from a template" button (Contributor and Admin, shared space only) that goes to `/browse?space=<id>`; Browse validates the role, hides Public, and always sends `visibility: restricted` plus `space`.
- The Archived tab is not shown in a space for non-Admins (the server shows archived pages only to Admins).
- In a shared space the empty state has its own words and no "Make a key" button; landing notices are loaded only for Personal.
- Viewer sees no folder ticks, drag handles or folder menu; folders still open. Pin and Copy link and Comments stay for every role.
- An unknown space id shows the not-found state, and the trigger reads "Personal" there.

## Acceptance criteria
1. No shared space: picker shows Personal; `app-react`, `folders-react`, `pins-react`, `bulk-react` pass unchanged.
2. New space, address, name in picker, empty list, folder made in the space (DB check: not in Personal), reload keeps it: the new browser test.
3. Roles: checked by reading the code against scope item 3 (`lib/spaces.ts` `canIn` is the only source; `page-card.tsx`, `folder-card.tsx`, `bulk-bar.tsx`, `pages.tsx`). Not exercised in a browser with Viewer or Contributor rows (not required).
4. Fourth space: the browser test makes two more quietly, then the dialog shows "you have made 3 spaces your account may make, so nothing was made".
5. `npm run check`: pass. `npm run lint:react`: pass. `npm run build:app`: pass. `npx vitest run --project workers`: 62 files, 1592 tests pass. Browser: app-react, folders-react, pins-react, bulk-react and spaces-react: 5 files, 39 tests pass (run with `npx vitest run --config vitest.browser.config.ts <files>`, because the `test:browser` script runs `playwright install`). The new test takes about 9 s, under the 15 s bar.

## Gap, reported not fixed
`GET /_api/spaces` carries no `publicPages` flag, so a Contributor and an Admin are offered "Make public…" in every space. Spaces made through the route have it on, and there is no way yet to turn it off (out of scope), so only a hand-made row can hit the server's conflict refusal; the screen then shows the existing "Nothing was changed…" words. Needs the flag in the list route when the setting arrives.

## Not done or not verified
Role gating not run in a browser; phone width and the arcade theme were not screenshotted (the picker uses the app's own button, menu and dialog components). Moving pages between spaces, invites, members are out of scope.
