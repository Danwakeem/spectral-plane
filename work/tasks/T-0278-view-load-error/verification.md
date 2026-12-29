---
task: T-0278
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 6e114efa280940f72fe72c731d8b06f8828295be
verdict: pass
---

# Verification of T-0278

No blocking findings. Nobody has tried this in Grok yet; the host here is the test host (AppBridge) in Chromium.

## Checks

In a fresh clone at `6e114ef`, after `npm ci` and `npm run build:app`:

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npx vitest run --project workers` | exit 0; 2061 passed |
| `npx vitest run --project smoke` | exit 0; 55 passed |
| `scripts/deploy-guard` | exit 0 |
| `npx vitest run --config vitest.browser.config.ts` on `chat-preview.test.mjs` and `save-comment.test.mjs` | exit 0; 65 passed |
| `scripts/work-check lint` (worktree) | exit 0 |
| Mutation: `hostSaid` returns `""` | the new test fails, as it should; passes again once restored |

By a mistake in my command line (an option took the file name as its value) the whole browser suite also ran once in the clone, which the review brief said not to do: 391 passed, 3 skipped, my 3 probe tests included.

## What I looked at

1. **Diagnosis: right.** The text is set in one place, the `catch` in `load()`, whose `try` holds only the `preview_page` call. That promise rejects only on an `error` answer from the parent window, and `load()` runs only after a tool result with a string `artifactId`, or on Reload once there is one. A wrongly shaped answer (`null`, `{}`, text only, `isError`) gives "This page is not available." instead (tried). So in Grok the host did answer with an error. The error may still have begun behind the host (our server or the connection, passed on by it); `result.md` rightly leaves the cause open.
2. **Safety: holds.** Raw error answers, in both host shapes:

   | Answer | Shown after "The page could not be loaded." |
   | --- | --- |
   | markup with `onerror` and `<script>` | the literal text; no child elements, nothing ran |
   | 5,000 characters, or many words with new lines and tabs | 200 characters, white space collapsed |
   | message `42`, `null`, an object | `42`, `null`, `[object Object]` |
   | no message, code -32601 | `no message (code -32601)` |
   | code a string or 1.5 | the message, no code |
   | extra fields (`data`, `stack`, `fromHost: false`) | none of them shown |
   | `{}`, or a string as the error | nothing appended |

   An answer posted by the page's own frame is dropped, as before. Our side adds nothing about a page, key or person. The real server's refusal for an id that is not there reads "This page is not available."; a tool result saying "switched off" shows those words alone. The suite's take-down cases pass.
3. **Layout: fine.** Longest text (200 unbroken characters) and a short one, at 320, 390 and 700 wide, inline and full screen with insets: starts 8px under the bar, wraps, no sideways overflow. I looked at the screenshots at 390 (both) and 700 (inline); the rest by measurement.
4. **README:** matches the code.

## Suggestions (none blocks)

- A message that ends with a full stop shows two ("Ends with a stop..").
- A message that is not text shows as `[object Object]` or `null`, because `new Error()` turns it into a string before `hostSaid` checks its type. If a host does this, the report is less useful, but the code still shows.
