---
id: T-0050
title: A wish list page that keeps what is taken, to prove shared state with two people
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
Prove shared state with the use it was designed for (R-0007 §3.2, decisions 5 and 6): a wish list where a guest taps "I'm getting this", the next guest sees it taken, and two guests can't both take the same gift. No new platform code: the page uses only what T-0047 put live (`GET` and `POST https://speck.page/s/<linkId>`). The founder asked for this on 2026-12-11.

## Scope
- In `work/tasks/T-0050-wish-list/`: the page's source `wishlist.html` (one file, script inline, a marker where the gifts go), a small builder that fills it from a JSON list of gifts (name, optional note, optional link) and prints the page plus the slot names to create (`gift.1` … `gift.n`, each `{"taken": false}`), and a sample `gifts.json` with five plainly made-up test gifts. Bash with `jq` for the builder (the repository's tooling rule), unless escaping HTML safely in Bash is not practical; then say so and stop.
- The page, following R-0007 §3.2:
  - It first asks "Are you a guest?" Only after "Yes" does it read the state and show taken gifts struck through. After "No, it's my list" it shows the gifts and nothing about what is taken, and says in one line that it is hiding this and how to look anyway (decision 6). Nothing is remembered between visits (no storage; the page is sandboxed).
  - "I'm getting this" posts `{key, value: {"taken": true}, baseSeq}` with the slot's own `seq` as read; on success the gift shows "Marked as taken" and a "Not any more" button that sets it back the same way.
  - A `409` (someone changed it first) shows "Someone just took this one" and reads the state again. A gift with no slot shows as not available to mark. A failed read or write says so in plain words and changes nothing on screen.
  - No free text from guests goes into a slot (R-0007 §5: a page for strangers keeps free text out). Every value from state and every gift field is shown with `textContent`, never as HTML. A gift's link is used only if it starts with `https://`.
  - It must pass `publishArtifact`'s rules (share metadata) and work under the viewer's content security policy: read `workers/view/src/header-constants.ts` and `packages/core/src/state-example.ts` first. `GET /s/<linkId>` answers `slots` as an object keyed by slot name.
  - Usable on a phone: large tap targets, readable without zoom, light and dark.
- A check you can run again, in the task folder: load the built page in Chromium (Playwright is installed; `NODE_PATH=$(npm root -g)` and `createRequire`) with `/s/` mocked, and show the guest path, the owner path, take, give back, the conflict message, and no page errors. The check may use timers; the page may not (FDN-027: no `setTimeout` or `setInterval` in the page; wait for the response).
- Out: any change under `packages/`, `workers/`, `scripts/`, `infra/`, `.github/`; publishing anything (the executive publishes the proof copy and creates the slots); the founder's real list.

## Acceptance criteria
1. The builder turns `gifts.json` into one HTML page and the list of slots; a gift name such as `<b>&"x` shows as that text.
2. The Chromium check passes all the steps listed above and prints one line for each.
3. The page holds no timer and no `innerHTML` of a value that came from state or from the gift list.
4. `scripts/work-check lint` passes with the new files in the task folder. If it refuses files there, stop and report; do not move them elsewhere.
5. After merge the executive publishes a copy with five slots, and the founder marks a gift on one device and sees it taken on another (recorded by the executive in `result.md`).

## Budget / stopping condition
About 50 tool steps. If the page cannot work under the viewer's policy without a platform change, stop and report what is missing.
Review rounds: 1

## Changes
- 2026-12-11 (executive, after review round 1): a take no longer sends the literal `{"taken": true}`. The store answers a repeat of the same value with `200` even when `baseSeq` is stale, so two guests could both appear to take one gift. A take sends `{"taken": true, "mark": "<random hex made once for each page load with crypto.getRandomValues>"}`; a gift counts as taken when `value.taken` is `true`; "Not any more" still sends `{"taken": false}`. The check's mock must answer an equal value with `200` and the held `seq`, as the real store does (`workers/api/src/store.ts`). Review rounds: 2.
