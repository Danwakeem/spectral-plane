---
task: T-0275
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 1ae00201d04c9755e869ee5cde677615bc206ab4
verdict: pass
---

# Verification of T-0275

No blocking findings. Not checked by anyone yet: a real Claude app (side panel, phone). The hosts here are AppBridge in Chromium.

## What I ran

In a scratch clone of the reviewed commit, after `npm ci` and `npm run build:app`. Results are exit codes.

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | 0, 0, 0 |
| `npx vitest run --project workers` | 0, 2061 passed |
| `npx vitest run --project view` | 0, 521 passed |
| `npx vitest run --project smoke` | 0, 55 passed |
| Browser: `chat-preview`, `sizing`, `comments`, `save-comment`, `comment-library` | 0, 104 passed, 3 skipped |
| My own browser probe (six cases, scratch only) | 0; measurements below |
| `scripts/work-check lint` (worktree) | 0 |

## Findings by check

1. **Documentation** (both pages read 2026-12-29). `preferredDisplayMode` is on the content item's `_meta.ui`; both modes are declared under `appCapabilities.availableDisplayModes`; the request is `{mode}` and the answer `{mode}`. `rpc` posts synchronously, so nothing is awaited between the click and the request, and nothing cancels `mousedown`. In the probe: a theme-only change kept fullscreen; fullscreen reported with no click laid out correctly; missing insets fell back to 0; `maxHeight` only fell back to the window's height; `inline` restored 640px.
2. **Inline.** The frame is 640px everywhere. One existing assertion changed, `_meta` in `chat-preview.test.ts` (and its twin in `scripts/smoke`), and it is what criterion 3 asks for. One assertion was added to an existing browser case (Expand hidden). `sizing.test.mjs` is untouched. With **Expand** showing at 390px, the two buttons sit on a second row; the bar is 70px, where one row is 40px. It is tidy, and only in hosts that offer fullscreen. No harm. In fullscreen at 390px **Reload** alone also wraps with an ordinary title.
3. **Fullscreen**, measured (container; frame height):

   | Container | Reading | Writing a comment |
   | --- | --- | --- |
   | 390×844, insets 47 and 83 | 520 | 192 |
   | 480×900, left inset 12 | 784 | 384 |
   | 700×900 | 788 | 392 |
   | 320×700 | 506 | 192 |

   The comment bar ends 8px above the bottom inset, the last of four threads scrolls clear of the inset, and a comment written in fullscreen was saved and listed. No sideways overflow (`scrollWidth` equals the window). One `size-changed` per container, equal to its height; no loop, also when the host echoed the height as `height` or `maxHeight`. No timer added.
4. **Hosts that ignore this**: both host shapes, with no host context, theme only, or `inline` only: no button, 640px, no request, no script error. The one console line (`webrtc` directive not recognised) comes from the viewer's policy, which this branch does not touch.
5. **Smoke.** The expected object in `scripts/smoke` has the same keys and values as `mcp.ts` returns (jq compares objects without regard to key order), and the smoke project passes.
6. **URI kept.** Sound: only this address is registered, so an app holding an old tool list would fail on a new one, and the documentation says nothing about caching resources. The risk left is an app showing a cached old view, which `result.md` covers. The new comment on `PAGE_PREVIEW_URI` is accurate: the history this clone holds has three earlier interface changes (T-0115, T-0197, T-0207), all at this address.
7. **Security.** The content security policy, the page frame's `sandbox`, tool visibility and the message source check are unchanged. Host lengths are set only as finite, non-negative numbers.
8. **README** matches the code. `result.md` has the three things criterion 5 asks for.

## Mutations

| Change | Tests |
| --- | --- |
| Always show Expand | fail (3) |
| Ignore the returned mode | fail (1) |
| Fullscreen CSS applied inline | fail (4) |
| A change without `displayMode` resets the mode to inline | **pass** (48): not covered |

## Blocking

None.

## Suggestions

- Cover the surviving mutation: after fullscreen, send a change with only `theme` or `containerDimensions` and expect fullscreen to stay. The code is right today, but Claude sends such changes whenever the panel is resized.
- On a phone, writing a comment leaves the page 192px and **Save** starts under the bottom inset until the view is scrolled. It is reachable. Look at it with the real keyboard in the founder's try-out.
