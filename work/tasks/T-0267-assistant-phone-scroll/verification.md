---
task: T-0267
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 43257f980f1ea6f780b62681dcf7028441e68415
verdict: pass
---

# T-0267 verification

No blocking finding.

Re-confirmed after the rebase onto `6438e32` (T-0266) by `git range-diff`: the three commits reviewed at `65e1cce` are unchanged in content. The runs below were made at `65e1cce` and not repeated.

## The founder's bug: the likely cause, and it is fixed

`result.md` says the founder's case was not reproduced. The likely cause is in the old shell, not the chat card: `layout.tsx` drew every
screen in `min-h-screen`, which is `100vh`. In iOS Safari `100vh` is the window with the bars folded away, so while the address bar shows, the
shell is taller than what can be seen and the page scrolls by the difference. In Chromium the two heights are equal, so it cannot show there.
Imitated at 390×664 by making whatever is `min-h-screen` 100 px taller than the window: the old build's page scrolls by 100 px, the new one's
by 0, because this route no longer has that class. This is an imitation, not a run on an iPhone.

## Suggestions (none blocks)

1. **A large phone on its side, default text: hardly any room for messages.** The 24rem floor is gone and the wide layout keeps its title row and
   its 2rem padding, so the message list gets what is left:

   | Window | Message list now | Before (the page scrolled) |
   | --- | --- | --- |
   | 844×390 | 81 px | 195 px |
   | 932×380 | 71 px | 195 px |
   | 844×340 | 31 px, no readable line of the last reply | 195 px |
   | 740×360 (phone layout) | 139 px | 243 px |
   | 667×331 (phone layout) | 110 px | 243 px |

   The box and Send stay inside and the list still scrolls, so nothing is unreachable, but at 844×340 it is not usable for reading. Not blocking:
   the request is about a phone held upright, and to my knowledge (not checked here) Safari without `viewport-fit=cover` takes the side insets off
   the width, so a normal-size iPhone on its side is under 768 px and gets the phone layout. Large phones do get the wide one. Smallest
   fix (not tried): on a short window use the phone's padding and hide the "Assistant" title row, about 96 px back.
2. **Text at 200% (`html` at 32 px).** At 390×844 and 390×664 the chat is usable (list 407 and 227 px, box and Send inside). At 390×400 the list is
   0 px high, and the "This chat is not there" card is cut by 265 px with nothing to scroll (its link back can be out of reach). `overflow-y-auto`
   on `main` for this route would be a safety net.
3. **The on-screen keyboard** is the most likely thing still to be seen on the iPhone (below).
4. The loading skeleton is still `min-h-screen`, so on an iPhone the page can scroll for the moment before the screen is drawn.
5. The byte-bound test covers the prompts that make a page, not `changePrompt`. The added sentence is safe for another reason: a change is
   measured at run time against the 16,000 limit and refused before anything is counted. `result.md` reads as if the test covered it.

## iOS Safari, by reading (nothing here was run in WebKit)

- **`100vh` on the old shell:** the most likely cause; removed for this route.
- **Keyboard:** the second most likely. Safari shrinks the visual viewport, not `dvh`, and pans the window to show the focused box, even with
  `overflow-hidden`. While typing, the top bar and title can slide away and the window can be dragged. Smallest fix: the shell's height from
  `window.visualViewport` through `useSyncExternalStore`, as `result.md` says.
- `h-dvh` with `overflow-hidden`: sound. It follows the bars; the shell is `relative`, so positioned children are cut by it too.
- `overscroll-behavior: contain`: harmless. A list too short to scroll may still let the whole page rubber-band; `overscroll-behavior-y: none`
  on `html` for this route would be the fix. Unlikely to be what was seen.
- `env(safe-area-inset-bottom)`: 0 without `viewport-fit=cover`, and the viewport tag does not have it. The `max()` then gives 0.75rem. Harmless.
- `column-reverse`: scroll positions are negative and `scrollTo({top: 0})` is the newest message, which is what the code relies on. Unchanged
  by this task; not a likely cause.
- Zoom on focus: the box is 16 px on a phone (`text-base`, `md:text-sm`), so no zoom. In the wide layout it is 14 px, so a large phone
  on its side or an iPad may zoom.

## What was checked

**Layout**, local Workers and Chromium, the house session, 24 chats, a chat of 18 messages; at 390×844, 390×664, 390×400 and 1280×800; light, dark and
Arcade (with dark); on the chat, the start screen, the chat list and a chat that is gone. In all 48: page overflow 0, `scrollTo` and
the wheel past both ends move the page by 0, nothing hidden in the shell, box and Send inside, title in place, newest message in view at the
end of the list. The message list, suggestions and chat list scroll inside when longer than their place. The old build scrolled
by 64 px at 390×400. With the phone menu open: the same, and the menu is complete.

**Other routes**, old build against new at 390×844 and 1280×800: Pages, Browse, Access, Account, a space's settings and the page view have the same
scroll size and the same places for header and main. The screenshots are identical, except Pages, where the card says v2 instead of v9:
that is the reply change (no version for unchanged data).

**Replies.** `Same data` compares two results of the template's check, which writes fields in the schema's order, trims texts and leaves out empty
optional fields. So key order, spaces and empty against absent do not count, and any difference that reaches the page does. No way found to report a
changed page as unchanged. The other way round (stored data the template no longer accepts) only makes a version, as before. A link
the guard drops is named after the nothing-changed words. A past date is refused before the comparison. The model call is reserved and
settled before the comparison. `refused` is only the log's word: the chat's own status is written as `made`, the list does not show it, and
caps read `model_calls`, where the turn counts no page. The "never make up" rules are unchanged. The changed assertions are only the new strings.

Mutations of the comparison (`agent-turn.test.ts`): never equal, 1 test fails; always equal, 5 fail. Comparing without checking again passes,
since both sides were already checked.

**FDN-027:** no effect or timer in the added lines or in the files touched, by grep and by the lint.

## Runs (scratch clone, `npm ci`, Node 22; CI uses 26)

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 each |
| `vitest --project workers` | 80 files, 2043 passed, exit 0 |
| `vitest --project view` | 19 files, 517 passed, exit 0 |
| `vitest --project smoke` | 55 passed, exit 0 |
| Browser `assistant-react`, twice | 4 passed, exit 0, both times |
| Browser `app-react`, `folders-react`, `access-account-react`, `app-comments-react` | 4 files, 57 passed, exit 0 |

## Not checked

Safari or any WebKit; a real on-screen keyboard; a real browser text-size setting (the root font size stood in for it); a real model's answer
to the new prompt sentence. No model or outside service was called, apart from package installs.
