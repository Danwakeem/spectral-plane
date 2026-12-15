---
id: T-0118
title: Folders on the Pages screen, with drag and drop and bulk move
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
The founder asked on 2026-12-15: "I think we should allow creating folders and drag and dropping items into folders as well as bulk moving them." His answers (FDN-065): folders are **nested**; they exist **in the app only** for now (no MCP tool, no key route: agents neither see nor change folders); and for drag and drop "there are lots of react libraries out there … that are battle tested. We should use those rather than building our own … **Let's go with dnd-kit**."

After this task the founder can, on `/pages` in the React app: make a folder (inside another if he likes), rename it, delete it, open it and go back up, drag a page card or a folder onto a folder, tick several pages and move them at once, and move anything through a "Move to…" menu without dragging.

Read first: `AGENTS.md`; `DESIGN.md`; `docs/research/R-0018-app-in-react.md` §5 (the `/_api/` rules and policies), §6, §11; `workers/api/README.md` (the app and `/_api/` sections); `workers/api/app/src/routes/pages.tsx`, `components/page-card.tsx`, `lib/api.ts`; `workers/api/src/app-react.ts`; `listMyPages`, `takeDownMyPage` and their store calls in `packages/core/src/capabilities.ts`; the results of T-0107, T-0111 and T-0113.

## Scope
- **Data** (migration `0020_…`, add-only, every new column nullable or a new table): a `folders` table (id, owner, name, parent folder or none, created_at) and which folder a page is in (none = the top level). A page is in at most one folder. Folders belong to an account (the same owner identity `listMyPages` uses, so they follow a person across sign-in methods). Nothing about folders is ever read by the viewer, `resolve`, the MCP or key HTTP adapters, the screenshot code or the smoke's e2e pages.
- **Capabilities** in `packages/core/src/capabilities.ts` only (AP-009), each for the signed-in owner, each returning `Result<T>`: list my folders; make a folder (optionally inside one of mine); rename; delete; move pages and folders (a list of ids, so bulk move is one call and all-or-nothing) into one of my folders or to the top level. Rules, enforced in the capability and tested there:
  - every folder and page named must be the caller's, else the same answer as an unknown id (never reveal that another account's id exists);
  - a folder cannot be moved into itself or into one of its descendants; depth is limited (propose a limit, such as 8) and so are folders per account and name length (propose bounds, state them in the README); names are trimmed, non-empty, and drawn as text only; two folders in the same place may not share a name (or say why you allow it);
  - **deleting a folder never deletes or archives a page**: its pages and sub-folders move up to its parent (or the top level), in one transaction;
  - moving does not change a page's link, version, comments, state, screenshot or archived status; an archived page can sit in a folder and keeps its place when restored;
  - account suspension, take-down and put-back behave exactly as before.
- **`/_api/` routes** in `workers/api/src/app-react.ts`, thin adapters under the existing rules exactly (strict session cookie, form token, exact `Origin`, `Sec-Fetch-Site`, JSON content type, size limit, no `Authorization`, no CORS, the fixed JSON policy). The pages list answer gains each page's folder; search (`?q=`) searches all folders and shows where each hit lives.
- **The screen**, in the look T-0107 built, both modes and both themes, phone layout:
  - folders shown as cards before the pages of the current place; opening a folder is part of the address (so reload, Back and a pasted address work); a breadcrumb leads back up; the tabs and counts apply to the current place;
  - "New folder", rename and delete (with a confirmation that says its contents move up, not away) from a menu on the folder;
  - **drag and drop with dnd-kit** (`@dnd-kit/core`, plus only the dnd-kit packages you need), added as exact pinned versions with the lockfile, license noted in the result (must be permissive). Drag a page card or a folder onto a folder card or a breadcrumb crumb. Pointer, touch (long-press so scrolling still works on a phone) and keyboard sensors: the whole thing must be doable from the keyboard, with dnd-kit's screen-reader announcements in plain words. A drop that the server refuses puts the card back and says why. Clicking a card still opens the page as today: a drag must not also open it.
  - **bulk move**: a way to tick several pages (and folders), a bar that says how many are ticked, "Move to…" and clear; dragging one ticked card moves all ticked ones;
  - **"Move to…"** in each card's menu opens a picker of the folder tree: the path that needs no dragging at all.
  - FDN-027 holds: no effect hooks, no timers (dnd-kit's own internals are a library's, but our code adds none; if dnd-kit cannot be used without an effect hook or timer in our code, stop and report). The shell's policy must not be loosened: no inline styles beyond what the existing nonce rule allows. dnd-kit moves things with inline `style` transforms: try it under the real policy first, and if it needs a looser `style-src`, **stop and report** with what you saw rather than changing a policy.
- **Tests:** workerd tests of every capability rule above and every route's refusals (another account's folder or page, cycles, limits, no session, wrong origin); browser tests of what a person does, against the real Worker under the real policy, waiting on locators and events only: make, nest, rename, delete (contents move up, pages still there and still served); drag a page into a folder with the mouse; move by keyboard only; bulk move; "Move to…"; search finds a page inside a folder; phone width. No policy violation is reported on the screen during a drag. `scripts/smoke` runs with no session, so it gains only what holds for it (for example that the folder routes refuse a caller with no session), each with a passing and a failing harness case.
- **Docs:** `workers/api/README.md`, `DESIGN.md` if the look gains anything. Proposed `AGENTS.md` text in the result only.
- Never change a file in another task's folder. Do not modify `AGENTS.md`, `opencode.jsonc`, `.opencode/**`, `infra/`, `workers/view/src`. Other tasks in flight touch `workers/api/src/page-preview.html`, `mcp.ts` and `workers/view/src/header-constants.ts`: stay out of them.
- Out: folders over MCP or key routes; sharing a folder; sorting or colouring folders; folders on the Access or Account screens; the commenting view.

## Threat model
New session-authorized writes that name several ids at once. The risks: moving, renaming or listing another account's folder or page by guessing ids (every id is checked against the caller, and a stranger's id answers as unknown); a cycle or unbounded depth that hangs a listing; a delete that loses pages; a folder name drawn as markup; a looser content security policy to make drag and drop work. None of the three boundaries may change: no key is involved, take-down is untouched, and the public viewer does not know folders exist.

## Acceptance criteria
1. A person can do everything in the Objective's last paragraph, by mouse, by touch-sized layout and by keyboard alone, tested in a browser against the real Worker.
2. Every capability rule in Scope is enforced in `capabilities.ts` and tested; no adapter adds authorization of its own.
3. Deleting a folder leaves every page it held live at the same link, tested.
4. No policy string changes anywhere; no violation is reported during drag and drop; `npm run lint:react` is clean.
5. The MCP tool list, the key HTTP routes and everything `workers/view` serves are unchanged (their tests pass untouched).
6. The type-check, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
7. `result.md` has screenshots of the screen (wide and phone, light and dark), the dnd-kit versions and license, the bounds chosen, and founder steps.

## Budget / stopping condition
About 300 tool steps. Stop and report if dnd-kit needs a looser policy or an effect hook or timer in our code, if a rule above cannot be enforced in one transaction on D1, or if anything would add a charge.
Review rounds: 2
