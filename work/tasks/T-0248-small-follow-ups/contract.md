---
id: T-0248
title: "Small follow-ups from the reviews of T-0244, T-0245 and T-0246"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0248: small follow-ups from three reviews

## Objective

The reviews of T-0244, T-0245 and T-0246 passed with a few suggestions worth taking. Read each `verification.md` for the finding in the reviewer's words.

## Scope

1. **A refused request is refused unread (T-0245, suggestion 1).** Since T-0245, a request from a valid key that the rate limit refuses has its body read, and a batch parsed, before the `429`. Restore the earlier order: decide the limit first, and read the body to tell a `tasks/get` check apart only for a request that is not refused. A refused check then counts as a request in the "unusual" count; that is accepted. The limit's own counting of a JSON-RPC batch (each message counts, more than 10 is 400) must keep working as it does today; if that already needs the body before the decision, say so and change only what the abuse count added.
2. **The short-name control is shown only to someone who can use it (T-0246, suggestion 1).** A space Viewer who also holds an edit grant on a page is sent `domain` and `shortName` and sees "Short name…", and saving answers 404. Send those fields, and show the control, by the same check `setPageName` authorizes with. Fix the README sentence to match.
3. **The board template's version (T-0244 and T-0246).** `packages/core/src/templates/board.ts` changed in T-0246 without its `version` being raised, against the rule in `templates/index.ts`. Raise it and update the test that asserts the number.
4. **Ids stay unique in every template (T-0244, suggestion 3).** One test that renders every entry of `PAGE_TEMPLATES` with section titles colliding with that template's fixed ids and asserts no id repeats, so a future template that forgets to pass its fixed ids fails it.
5. **Wording (T-0244, suggestion 1; T-0246, suggestion 4).** The comment in `workers/view/src/index.ts` and the line in `workers/view/README.md` about which `/s/` answers carry the cross-origin header say what is true (the `405` does not). The misplaced `copyTemplate` comment in `workers/api/app/src/lib/api.ts` goes back above `copyTemplate`.

Out of scope: anything about connecting a domain (D3), thresholds, new notices, any header change.

## Acceptance criteria

1. A test shows a rate-limited request from a valid key is answered `429` without its body being read (for example a body stream that records being read), and that an unrefused `tasks/get` is still left out of the request count.
2. A space Viewer with an edit grant on a page gets neither `domain` nor `shortName` on any read and sees no control; an Admin still does. Tested in the workers project.
3. The board template reports the new version; items 4 and 5 are done.
4. No behaviour changes beyond items 1 and 2. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers and view projects and the `short-names-react` and `access-account-react` browser tests pass. No test is skipped or weakened.

## Budget / stopping condition

Stop and report if item 1 cannot be done without changing how the rate limit itself counts or refuses, or if item 2 needs a change to who may name a page.

Review rounds: 1
