---
task: T-0050
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ca4262e9dfa6c5fc22c6c51f0d6db572a7e56d0e
verdict: pass-with-notes
---

# Round 2 (head `ca4262e9dfa6c5fc22c6c51f0d6db572a7e56d0e`)

`git rev-parse HEAD` -> `ca4262e9dfa6c5fc22c6c51f0d6db572a7e56d0e`; `git status --short` was empty before I edited this file. `git diff 0c5a3af ca4262e --stat`: only files in `work/tasks/T-0050-wish-list/`: `check.mjs` (+22/−13), `contract.md` (+3, a "## Changes" note by the executive: a take sends `{"taken": true, "mark": <random hex per page load>}`, review rounds 2), `result.md` (round-2 notes), `verification.md` (my round-1 file, committed unchanged), `wishlist.html` (+3/−1: `overflow-wrap: anywhere` on `li`, a `mark` of 8 bytes from `crypto.getRandomValues` made once per load, and the take's value `taken ? { taken: true, mark } : { taken: false }`).

## Criteria (round 2)

```
cd work/tasks/T-0050-wish-list && NODE_PATH=$(npm root -g) node check.mjs
  -> 12 PASS lines, incl. "take: … slot holds {taken:true} and a 16-hex mark",
     "conflict: second guest sees the message and the list refreshed (struck through, no button)",
     "failed write (500, plain-text 404, 413): says so and the list is unchanged"; exit 0
./build gifts.json >/dev/null      -> gift.1 … gift.5, each {"taken":false}; exit 0
shellcheck build                    -> no output, exit 0
scripts/work-check lint             -> work-check: 46 task(s) ok
grep -nE "setTimeout|setInterval|requestAnimationFrame|innerHTML|outerHTML|insertAdjacentHTML|document\.write|localStorage|sessionStorage|indexedDB|cookie" wishlist.html
                                    -> no match (exit 1)
```

1. Builder: **met** (unchanged since round 1; template change is CSS and script only).
2. Chromium check: **met.** The mock now follows the real store's order (`check.mjs:47-49`: missing -> 404, equal value -> 200 with the held `seq`, stale `baseSeq` -> 409), which is `workers/api/src/store.ts:333-335`. The conflict step passes against it. The mock is now faithful on every point I listed in round 1; taken-down (plain-text 404) and the daily limit (413) are covered in the failed-write step.
3. No timer, no storage, no `innerHTML` of outside values: **met** (grep above). The owner path is unchanged and still reads no state.
4. `scripts/work-check lint`: **met.**
5. After merge; not reviewed.

### My own real-rule probe

`/tmp/spectral-plane/T-0050/round2.3dKgMi/probe.mjs`: my own mock written from `changeSlotAsGuest` (not the worker's), the real CSP, the built page. It records every real change.

```
1 B after stale take: "…blue kettle…\n\nTaken\n\nSomeone just took this one" class=taken
1 B buttons on gift: 0 slot keeps A mark: true mark c82d45156dd2f943
1 B after reload: "…blue kettle…\n\nTaken" class=taken
2 A after double tap: "…<b>&\"x…\n\nMarked as taken\n\nNot any more" class=taken
2 changes recorded: 1
3a after failed send: "Test gift: garden gloves\nI'm getting this" class=null
3a after retry: "Test gift: garden gloves\n\nMarked as taken\n\nNot any more" class=taken
3b after lost answer + retry: "…a good book…\n\nMarked as taken\n\nNot any more" class=taken
3b extra changes from retry: 0 status: ""
4 D after A took and gave back: "…blue kettle…\n\nI'm getting this\n\nSomeone just took this one" class=null
errors: []
exit 0
```

- **Round-1 blocking issue fixed.** Guest B's stale take is a real 409; B sees "Someone just took this one", the gift struck through, and no button, so B cannot free A's gift (also not after a reload). The slot keeps A's mark.
- **A guest's own double tap** (two clicks before any answer) records one change and ends on "Marked as taken" with "Not any more", with no conflict message: the second request carries the same mark, so the store answers it 200 unchanged.
- **Retry:** a send that never reached the store says "Could not save that…" and leaves the gift as it was; tapping again takes it. A send the store recorded but whose answer was lost, then retried with the old `baseSeq`, answers 200 (same mark), records nothing more, and ends on "Marked as taken" with the status line cleared.
- No page errors; `crypto.getRandomValues` works under the viewer's sandboxed CSP.

### Does the take step assert the mark?

No. The take step's label (`check.mjs:90`) says "slot holds {taken:true} and a 16-hex mark", but its assertion (`:91`) checks only `taken === true` and the "Not any more" button. The mark is asserted one step later, in the conflict step (`:97`, `/^[0-9a-f]{16}$/.test(slots["gift.1"].value.mark)`), after B's 409, so it is proven by the run, but the label claims a check the line doesn't make. Not blocking (suggestion below).

## Blocking issues (round 2)

None.

## Suggestions (round 2)

- Move the mark test from the conflict step into the take step's assertion (`check.mjs:91`), so the line checks what it prints.
- Any 409 says "Someone just took this one", also when the gift is free again: probe case 4 (guest D loaded, A took and gave the gift back, D taps) shows "I'm getting this" next to "Someone just took this one". Harmless (D can tap again), but the message could be shown only when the re-read gift is taken, or say "Someone just changed this one".
- Round-1 suggestions still open: gift text containing `/_sdk/` or `@ui-sdk/web` would make publishing refuse the page. The long-name overflow is fixed (`li { overflow-wrap: anywhere; }`).

# Round 1 (head `0c5a3af2e3fc8052343737a38583a95f49b1470f`, verdict `fail`)

## Criteria

I reviewed head `0c5a3af2e3fc8052343737a38583a95f49b1470f`, branch `t-0050-wish-list`. `git status --short` was empty before I wrote this file. `git diff --stat origin/main...HEAD`: 6 files, +377, all in `work/tasks/T-0050-wish-list/` (`build`, `check.mjs`, `contract.md`, `gifts.json`, `result.md`, `wishlist.html`). Nothing under `packages/`, `workers/`, `scripts/`, `infra/` or `.github/` changed. Nothing was published. Scratch work is in `/tmp/spectral-plane/T-0050/`.

Commands run:

```
cd work/tasks/T-0050-wish-list && NODE_PATH=$(npm root -g) node check.mjs
  -> 12 lines, all PASS (owner; <b>&"x as text; link https only; owner no errors; guest/not available;
     take; conflict; give back; failed write; failed read; no page errors; no timer/innerHTML), exit 0
./build gifts.json >/dev/null
  -> {"key":"gift.1","value":{"taken":false}} … {"key":"gift.5","value":{"taken":false}}, exit 0
scripts/work-check lint                      (worktree root)
  -> work-check: 46 task(s) ok, exit 0
shellcheck work/tasks/T-0050-wish-list/build
  -> no output, exit 0
```

1. **Builder makes one page and the slot list; `<b>&"x` shows as text: met.** See the commands above and the hostile-data probes under "Adversarial checks".
2. **The Chromium check passes every listed step and prints one line each: met as written, but the conflict step is proven only against a mock that does not answer as the real `/s/` does.** See blocking issue 1. Against a mock that follows the real store, the check fails at the conflict step (`locator.waitFor: Timeout 30000ms exceeded … 'Someone just took this one'`).
3. **No timer and no `innerHTML` of outside values: met.** `grep -nE "setTimeout|setInterval|requestAnimationFrame|innerHTML|outerHTML|insertAdjacentHTML|document\.write|localStorage|sessionStorage|indexedDB|cookie|caches|useEffect" wishlist.html build` -> no match (exit 1). Every gift field and state value goes through `textContent` (`wishlist.html:66-90`); links only via `startsWith("https://")` (`:69`). The owner path (`:146-150`) calls only `render()`, which reads no state; the check confirms no `/s/` request (`reads === readsBefore`), and my hostile render below confirms the guest path makes exactly one `GET /s/<id>`.
4. **`scripts/work-check lint` passes: met** (`46 task(s) ok`).
5. After merge; not reviewed.

### Is the check's mock faithful to the real `/s/`?

Compared with `packages/core/src/capabilities.ts` (`viewState`, `writeState`), `workers/api/src/store.ts` (`changeSlotAsGuest`), `workers/view/src/index.ts` (`state`, `STATE_STATUS`) and `workers/view/src/header-constants.ts`:

- `GET` answer `{seq, slots: {name: {value, seq, at, by}}}`: faithful.
- `POST` body `{key, value, baseSeq}` with `baseSeq` = the slot's own `seq` (>= 1, as `writeState` requires): faithful. Sent as a string body, so `text/plain`, a simple request with no preflight (the viewer has no `OPTIONS` route): fine.
- Success `{key, seq}`, 409 `{error:{code,message}}`: faithful in shape; the page reads neither body.
- Link id from `location.pathname.split("/").pop()`: same as `STATE_PAGE_EXAMPLE`; works with a query or fragment (my render used `/a/abc?x=1#frag` and fetched `/s/abc`).
- Taken-down or unknown link: real answer is plain-text `404` (`notFound()`); page treats any non-OK as "Could not read what is taken" / "Could not save that". Not in the mock, same branch as the mocked 500.
- Daily guest limit: real answer is `413 too_large`; flag off: `404` "page state is switched off right now". Both land in "Could not save that. Nothing changed." Not in the mock, same branch.
- CSP: the check serves the page with the viewer's real `CSP` string (sandbox, `connect-src {state}`), so the null-origin fetch and the `Access-Control-Allow-Origin: *` answer are exercised. Faithful.
- **Not faithful: a write whose value equals the slot's current value.** The real store answers it `200` ("unchanged", `store.ts:334`) **before** comparing `baseSeq` (`:335`), on purpose: `workers/api/test/state.test.ts:129-131` ("A repeat of a change that was followed by others still finds the slot as it asked", stale `baseSeq: 1` -> 200) and the smoke's "a repeat succeeds". The mock (`check.mjs:46`) answers `409` whenever `seq !== baseSeq`. So the mock's conflict is not what two guests taking the same gift get in real use.

## Adversarial checks

`risk` is standard; done anyway because the contract asked for hostile gift data.

Hostile `gifts.json` (`/tmp/spectral-plane/T-0050/hostile.3hM6uC/hostile.json`): names `</script><script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, U+2028/U+2029 with `"` and `'`, a 20,000-character name; notes `<!-- <script>` and `&amp; &lt;b&gt;`; links `javascript:alert(1)`, ` https://evil.example` (leading space), `https://ok.example/?a=<b>&c="d"`, and a number; a `note: null`.

```
build hostile.json > page.html  -> exit 0, 6 slot lines on stderr
grep -o '</script' page.html | wc -l  -> 2 (only the template's own)
grep -c '<!--' page.html              -> 0
build empty.json ([])  -> "build: empty.json must be a non-empty JSON array of {name, note?, link?}", exit 2
build obj.json ({...}) -> same message, exit 2
```

Rendered in Chromium under the real CSP with a state answer that also held a string value `"</b><script>alert(2)</script>"` and `{taken:"yes"}` (`render.mjs` in the same folder):

```
names: ["</script><script>alert(1)</script>"," line sep \"q\" 's","x","<img src=x onerror=alert(1)>","xxxx…(20000)","null note"]
elements inside li other than expected: 0
hrefs: ["https://ok.example/?a=<b>&c=\"d\""]          (javascript: and " https://" dropped)
requests: ["GET https://speck.page/a/abc?x=1","GET https://speck.page/s/abc"]
events: ["CONSOLE Unrecognized Content-Security-Policy directive 'webrtc'."]   (no dialog, no page error)
long name li width 576, page scrollWidth 209197
```

Nothing ran as script. Share metadata (`shareMetadataRefusal`): `<title>`, `description`, `og:title`, `og:description` are fixed text in the template's `<head>`, all within the first 4 KiB the rewriter reads; gift data lands at the end of `<body>` with every `<` escaped, so it cannot add or break a tag. Met for any gift list.

The real-store rule, reproduced: a copy of `check.mjs` whose mock answers `200 {key, seq: held.seq}` when the posted value equals the held one (as `store.ts:334`), otherwise as before (`/tmp/spectral-plane/T-0050/real.aflLcH/`):

```
check-real-mock.mjs -> PASS through "take", then
  locator.waitFor: Timeout 30000ms exceeded … getByText('Someone just took this one'), exit 1
probe-b.mjs (same mock, then guest B's item and B pressing "Not any more"):
  GUEST B SEES: "Test gift: blue kettle\n\nAny shade of blue\n\nSee it online\n\nMarked as taken\n\nNot any more"
  AFTER B UNDOES, slot gift.1: {"value":{"taken":false},"seq":6,"by":"guest",…}
```

## Alignment

Fits the objective (R-0007 §3.2 wish list, no platform code) and AP-003 (uses only `GET`/`POST /s/`, the pattern of `STATE_PAGE_EXAMPLE`). AP-017: the check is a real-browser end-to-end run under the real CSP, which is the right kind of proof; its weakness is only the mock's write rule. Bash + `jq` builder follows the repository tooling rule; escaping by JSON in `<script type="application/json">` with `<` as `<` is sound.

The worker's choices the contract left open:
- Any 409 shows "Someone just took this one": fine for this page (the page sends nothing else that could conflict), but see blocking issue 1: in real use the two-guests case does not produce a 409.
- "Not any more" only for gifts marked in this visit: right; with nothing stored, this is the only way to stop a guest undoing another's mark. Blocking issue 1 breaks exactly this guarantee.
- The owner's answer not remembered: right under "nothing is remembered between visits" and the sandbox.

## Blocking issues

1. **Two guests taking the same gift are both told they are getting it, and the second can undo the first's mark.** Guest A and guest B both load the list; A taps "I'm getting this" (200, slot becomes `{"taken":true}`); B, still on the old screen, taps it too and posts the same value with the old `baseSeq`. The real store answers `200` (unchanged), not `409` (`workers/api/src/store.ts:334`, tested in `workers/api/test/state.test.ts:129-131`). The page then adds the gift to `mine`, shows B "Marked as taken" and a "Not any more" button, and B's "Not any more" sets the gift free again (reproduced above). "Someone just took this one" never appears in this case. This fails the contract's objective ("two guests can't both take the same gift") and the conflict step of criterion 2 in real use; the check passes only because its mock (`check.mjs:46`) answers 409 on any stale `baseSeq`.
   Suggested fix, page-only: make each take's value unique to the visit, e.g. `{"taken": true, "mark": "<random hex from crypto.getRandomValues, made once per page load>"}`; `isTaken` already reads only `taken === true`. B's stale take then differs from the held value and gets the real 409; a retry of one's own take still answers 200. This is not free text from a guest (R-0007 §5). It changes the value the contract wrote as `{"taken": true}`, so the executive should accept that wording in the contract's "Changes" or choose otherwise. And make the mock in `check.mjs` follow the real rule (equal value -> 200 with the held `seq`, before the `baseSeq` check) so the conflict step proves the real behaviour.

## Suggestions

- A very long unbroken name (or a long word) overflows the phone width (`scrollWidth` 209197 for a 20,000-character name). `overflow-wrap: anywhere` on `.name, .note` fixes it.
- Gift text containing `/_sdk/` or `@ui-sdk/web` would make `publishArtifact` refuse the whole page (the SDK reference check reads the bytes after decoding). Unlikely in a gift list; the builder could refuse such text with a clear message.
- After a successful write whose following read fails, the gift keeps its old look with "Could not read what is taken" in the status line. Harmless (a repeat answers 200); a fresh read on the next tap would clear it.
- The check could add a taken-down case (plain-text `404`) and the `413` daily-limit answer; both use the same page branch as the mocked 500 today.
- `check.mjs:13` comment ("plus no slot for gift 5 on purpose is NOT done; gift.4 is missing instead") reads like a leftover; `void stored` at `:117` computes a value nothing checks.
