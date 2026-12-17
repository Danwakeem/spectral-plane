---
task: T-0164
author: architect
---

## Summary

Wrote `docs/research/R-0024-invite-to-a-private-page.md`. It re-orders R-0020 revision 2 so that sharing a Personal restricted page with a second account, by invite link, view or edit, comes before organizations. Three build tasks:

- **I1. The rule and the grants table** (`risk: boundary`): migration `0024_page_grants.sql`; `roleOf` (R-0020 rules 1, 2, 3, 5, 7 for accounts) at every call site of `mayActOn`/`mayReach`; `readMyPage` by role; limits counted against the page's owner; labels without account ids (S6); the account join carries grants. There is no way in yet, and nothing changes for the founder.
- **I2. Invite by link, view or edit** (`risk: boundary`): migration `0025_invites.sql` (kind `page` only); the form post that shows the link once; `/invite/<secret>` with hop and resume; conditional accept; Sharing with people, invites, Remove and Revoke. The founder's outcome is reached here.
- **I3. Shared with me** (`risk: boundary`): `/pages/shared` and `list_artifacts scope: "shared"`.

The order is no shorter than R-0020's only if a founder decision says so. None does, so the order is cut as asked. No product code was written.

## Pictures (B2)

B2 is not needed first:

- `store.readImage` serves a picture while its page has an unrevoked link and the owner is not suspended. It does not check visibility.
- Restricted pages keep their link (`store.create`, `setVisibility`).
- `framePolicy` and `previewPolicy` allow `<viewer>/i/`.

So an invited person's browser draws the pictures as the owner's does today. B2 only narrows the F2 exposure (see Q2 below).

## Acceptance criteria

1. Each task in R-0024 §2 names its tables, capabilities, routes and screens. Every claim about current code names a file and a function (§1, §3).
2. Each task gives what it builds, acceptance criteria as a person would see them, risk, what it needs first, and the founder's steps. Each points at the exact R-0020 section it relies on, so a worker reads only that section.
3. The founder's decisions are listed below.
4. `scripts/work-check lint` passes (see "How to verify").

## Decisions for the founder

- **Q1.** Where Shared with me sits before the rail exists:
  - (a) tabs on Pages (recommended);
  - (b) its own item in the main navigation;
  - (c) no list until B3.
- **Q2.** Build B2 before inviting:
  - (a) no, invite first (recommended);
  - (b) yes.
- **Q3.** Does the `founder` key keep raw `user:<id>` labels after S6:
  - (a) yes, the operator needs account ids (recommended);
  - (b) no.

R-0020's O1 (what organization members may do) is not forced by this order.

## How to verify

`scripts/work-check lint`; read R-0024 and follow its function references in `packages/core/src/capabilities.ts`, `workers/api/src/store.ts`, `workers/api/src/app.ts`, `workers/api/src/app-react.ts` and `packages/core/src/preview-policy.ts`.

## What I could not verify

- Nothing was run. Behaviour after each task is inferred from the code.
- The restricted AP and log pages were not reachable. I worked from the contract, R-0020 and the code.
- Whether migration numbers 0024 and 0025 will still be free when the tasks start.

## Proposals

- The executive may merge I1 and I2 into one task to get two tasks. That makes one larger boundary review. R-0024 §5 recommends keeping them apart.
