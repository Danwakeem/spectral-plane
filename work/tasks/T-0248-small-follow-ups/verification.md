---
task: T-0248
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 8fce37d6caedc37a1ef03f5ffcaf5412553a180b
verdict: pass
---

# T-0248 verification

All four acceptance criteria hold. Nothing blocks.

## Blocking findings

None.

## What I checked

1. **Refused unread.** A request from a valid key over its limit gets `429` with `Retry-After` and its body stream is never pulled; on `origin/main` the same request pulled it.
   - I ran one probe on this branch's `rate-limit.ts` and on `origin/main`'s: batches of 1, 2, 10 and 11, batches of 1, 3 and 11 already over the limit, a batch refused part-way, a limiter that throws, non-JSON, an empty body, and publishes of 10 bytes, 0.9 MB, 1.9 MB and 3 MB (each up to 1.9 MB both whole and streamed, 3 MB streamed). Statuses, the start of each answer, `Retry-After` and every limiter count were identical. The only difference was the unread body.
   - A batch still counts each message. 11 messages is still `400` after the first count, and `429` if already over the limit. That is also the order in the code before T-0245.
   - The real handler still gets the whole body: the 0.9 MB publish succeeded, and the larger ones got the handler's own "html must be at most" answer.
   - The guess, session and sign-in paths are untouched by the diff.
   - Changed assertions in existing tests: the refused check in `abuse.test.ts` (1 to 2, accepted by the contract) and the board's version number in `app-templates.test.ts` (1 to 2, asked for by the contract). No other was changed, removed or skipped.
2. **Short-name fields.** `changesSpacePage` is one function, called by `spacePageOf` (which authorizes `setPageName`) and by `readMyPage`. Its condition is the one that was in `spacePageOf`, so who may name a page is unchanged.
   - I tried Admin, Contributor, Viewer and non-member, each with no grant and with a view, comment and edit grant, on a public, a restricted and an archived page (48 cases). For each I read the one page with and without `space`, the space's list, search, Personal and shared-with-me, then sent `POST /_api/pages/name`. The fields were sent exactly where the post answered 200.
   - With `origin/main`'s core, the Viewer with an edit grant was the one mismatch. The owner of a Personal page still gets the fields and can name it.
   - The app draws the control only where `domain` is sent (`page-card.tsx`, `page-comments.tsx`). I read that; no browser test covers this Viewer.
3. **Board and ids.** The board is version 2, and that number is the only line changed in `board.ts`. The id test fails for `explainer`, `trip`, `summary` and `plan` when each stops passing its fixed ids. It passes for `calendar`, correctly: that template makes ids only from `day-<date>` and `month-<month>`, never from a title, so none can be `agenda`.
4. **Wording.** True against the code: `state()` and the `429` on `/s/` set the cross-origin header, the `405` does not. `workers/view/src/index.ts` differs by one comment line. The `copyTemplate` comment is above `copyTemplate`.

## Mutations (in a scratch copy, not in this worktree)

| Change | Result |
| --- | --- |
| `rate-limit.ts` as on `origin/main` (read, then refuse) | 2 of 20 in `abuse.test.ts` fail |
| `readMyPage` without the new check | 1 of 35 in `short-names.test.ts` fails, the new one |
| `ids()` with no fixed ids in `explainer`, `trip`, `summary`, `plan` | 2 of 13 in `page-templates.test.ts` fail each time: the new test and an older one |
| the same in `calendar` | all 13 pass, as explained above |

## Suggestions (none needs another round)

1. A space Viewer with an edit grant is still sent `visitorsCanChange` on the one-page read, though they may not change it. This was so before; `result.md` says it too. `changesSpacePage` could cover it in a later task.
2. `workers/api/README.md` says a `tasks/get` is not counted "unless the rate limit refuses it". A batch that passes the first count and is refused on the second has been read, so its checks stay uncounted. Too small to matter in use.

## What I ran

- `npm run build:app`, `npm run check`, `npm run lint:react`: exit 0. `scripts/deploy-guard`: exit 0, ok (2 wrangler configs).
- `npx vitest run --project workers`: exit 0, 73 files, 1869 passed.
- `npx vitest run --project view`: exit 0, 18 files, 475 passed.
- `npx vitest run --project smoke`: exit 0, 1 file, 55 passed.
- `npx vitest run --config vitest.browser.config.ts short-names-react access-account-react`: exit 0, 2 files, 22 passed.

Not verified: anything in production, and Cloudflare's real rate limiter (tests use the stand-in).
