# T-0050 result

## What was built (all in `work/tasks/T-0050-wish-list/`)
- `wishlist.html`: the page. Asks "Are you a guest?". Yes reads `GET /s/<linkId>` and shows taken gifts struck through; "I'm getting this" posts `{key, value:{"taken":true,"mark":"<16 hex, made once per page load with crypto.getRandomValues>"}, baseSeq}` (the slot's own `seq`); "Not any more" posts `{"taken":false}`. 409 shows "Someone just took this one" and reads again. A gift with no slot says "Not available to mark." Failed reads/writes show a plain message and leave the list as it was. "No, it's my list" shows the gifts only, with one line saying what is hidden and that reloading and answering Yes shows it. No storage, no timer, no `innerHTML`, no `useEffect`; all values via `textContent`; links only if they start with `https://`. Has title, description, og:title, og:description; light and dark; 3rem tap targets.
- `build`: Bash + `jq`. `./build [gifts.json]` prints the page on stdout and the slots to create on stderr (`{"key":"gift.N","value":{"taken":false}}` per line). Gifts are embedded as JSON in `<script type="application/json">` with `<` written as `<`, so no gift text can become markup; the page reads them with `JSON.parse`.
- `gifts.json`: five made-up test gifts (one named `<b>&"x`, one with an `http://` link, one with an `https://` link).
- `check.mjs`: the Chromium check (Playwright, `/s/` mocked in memory, page served with the viewer's real CSP from `header-constants.ts`).

## Commands and output
`cd /home/user/spectral-plane/.worktrees/T-0050/work/tasks/T-0050-wish-list && NODE_PATH=$(npm root -g) node check.mjs`
```
PASS owner: gifts shown, no state read, no taken info, one-line hiding note
PASS gift name <b>&"x shows as plain text, no element made
PASS link: https shown, http not
PASS owner: no page errors
PASS guest: reads state; gift with no slot is not available to mark
PASS take: shows Marked as taken and Not any more; slot holds {taken:true} and a 16-hex mark
PASS conflict: second guest sees the message and the list refreshed (struck through, no button)
PASS give back: Not any more sets it back and the gift is free again
PASS failed write: says so and the list is unchanged
PASS failed read: says so
PASS no page errors under the viewer's policy (guest pages)
PASS page has no timer and no innerHTML
```
(exit 0)

`./build gifts.json >/dev/null` prints the five slot lines `gift.1` to `gift.5`, each `{"taken":false}`.
`scripts/work-check lint` -> `work-check: 46 task(s) ok`.

## Choices the contract did not settle
- The 409 body is not read; any 409 means "Someone just took this one".
- "Not any more" shows only for gifts this visit marked (nothing is remembered, so a reloaded page shows "Taken" with no button). This stops a guest undoing someone else's mark.
- The owner answer is not remembered; reloading asks again.
- The check ignores Chromium's console notices for the policy's `webrtc` directive and for the 500 and 409 answers the mock sends on purpose; it fails on any other console error or page error.
- Slot "gift.4" is deliberately absent in the mock to show "Not available to mark".

## Not done
Acceptance criterion 5 (publishing, creating slots, founder trying two devices) belongs to the executive after merge. Nothing outside the task folder changed.

## Round 2 (review finding: equal value with stale baseSeq answers 200)
- A take now carries a per-page-load `mark`, so two guests never send equal values; the second take gets 409, sees "Someone just took this one", and after the refresh has no "Not any more" button for A's gift. "Not any more" still sends `{"taken":false}`.
- `check.mjs` mock now follows the real store: an equal value answers 200 with the held `seq` before `baseSeq` is checked. The conflict step passes against that rule and asserts B has no button and the slot keeps A's mark.
- Failed-write step now covers 500, a plain-text 404 and 413. Added `overflow-wrap: anywhere` on gift text; removed the stale comment and the unused `stored` value.
- Commands, all exit 0: `NODE_PATH=$(npm root -g) node check.mjs` (12 PASS lines, same names as above, failed-write line now reads "failed write (500, plain-text 404, 413): says so and the list is unchanged"); `./build gifts.json`; `shellcheck build` (no output); `scripts/work-check lint` -> `work-check: 46 task(s) ok`.

## Criterion 5: tried for real (executive, 2026-12-11)
- After merge the executive built the page from `gifts.json`, published it as artifact `01a26665-45a9-723f-ae72-e3e7664bd81d` and created `gift.1` to `gift.5`, each `{"taken":false}` (five answers of `200`).
- The founder opened it on two devices and reported: "When one took the gift, the other was unable to take it. It said someone had taken the gift."
- The page's state afterwards, read with `SPECTRAL_AGENT_PROXY=session scripts/agent-artifact state 01a26665-…`, agrees: three changes by `guest` carrying two different marks (`gift.1` and `gift.2` with `90007e2e1aeaa18b`, `gift.3` with `ec33d9da85bfbbb1`), every gift holding one mark; `gift.4` and `gift.5` untouched.
- Not tried on the real site: "Not any more", and the owner's "No, it's my list" path.
- Recorded first in the executive log as FDN-040, and here once T-0052 let proof be added after a merge.
