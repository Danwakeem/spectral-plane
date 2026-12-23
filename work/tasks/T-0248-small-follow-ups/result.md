---
task: T-0248
---

# T-0248 result

## Done
1. **A refused request is refused unread.** `rateLimit` (`workers/api/src/rate-limit.ts`) returns the `429` right after the first count, counting 1 request and 1 refusal, and reads the body only for a request that passed. The limit's own batch counting never needed the body before that decision, so it is unchanged. A refused `tasks/get` now counts as a request (accepted by the contract).
   - New test in `abuse.test.ts`: a body stream records being pulled. Unrefused `tasks/get`: read, not counted. Refused: `429`, not read.
   - One existing assertion changed with the behaviour: after a refused check, `requests` is 2, not 1.
2. **Short name only for who can use it.** The role test in `spacePageOf` is now `changesSpacePage` (core), and `readMyPage` uses it too: a page of a space sends `domain` and `shortName` only if it passes. The app shows the control only where `domain` is sent, so no React change. The space list already went by the space role, and the shared list never carries the fields. README sentence updated. Test in `short-names.test.ts`.
3. **Board template** is version 2; the assertion in `app-templates.test.ts` follows.
4. **Ids.** One test in `page-templates.test.ts` over every `PAGE_TEMPLATES` entry: it renders each with every field filled, then again with every text written like each id found, with and without the optional dates.
5. **Wording.** The viewer comment and two README lines say the `405` on `/s/` has no cross-origin header; the `copyTemplate` comment is back above `copyTemplate`.

## The new tests fail without their fixes
| Mutation (restored after) | Failed |
| --- | --- |
| `rate-limit.ts` as at the contract commit | 2 of `abuse.test.ts`: the body was read; `requests` 1, not 2 |
| `readMyPage` sends the fields as before | the new short-name test |
| `explainer`, `trip`, `summary`, `plan` each calling `ids()` with no fixed ids | the id test, naming the template and id |

`calendar` without its `["agenda"]` still passes, rightly: its ids come from dates, so no title can collide with it.

## Checks
- `npm run build:app`, `npm run check`, `npm run lint:react`: exit 0. `scripts/deploy-guard`: ok (2 wrangler configs).
- `npx vitest run --project workers`: 73 files, 1869 passed.
- `npx vitest run --project view`: 18 files, 475 passed.
- `npx vitest run --config vitest.browser.config.ts short-names-react access-account-react`: 2 files, 22 passed.

## Not done, not verified
- Nothing ran against production.
- Noticed, out of scope: a space Viewer with an edit grant still receives `visitorsCanChange` on the one-page read, though `setMyPageVisibility` refuses them by the same check (T-0246's review mentioned it). Not changed: the contract names `domain` and `shortName` only.
