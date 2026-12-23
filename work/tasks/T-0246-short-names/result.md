---
task: T-0246
author: worker
---

## Summary
A page whose owner has a domain can be given a short name in the app. It is inert in production: nothing writes a `domains` row yet.

| Where | What |
| --- | --- |
| `packages/core/src/site-names.ts` | `pageNameProblem`: the one name rule, with a plain reason for each break; `isPageName` (the viewer's read) is now defined by it |
| `packages/core/src/capabilities.ts` | `setPageName` (session and form token; who may is `spacePageOf`, the visibility check). `getArtifact`'s link also takes `https://<live domain>/<name>`. Page reads carry `shortName` and `domain` |
| `packages/core/src/store.ts`, `workers/api/src/store.ts` | `setPageName` (owner and domain checked in the writing statement), `findByName`, two columns on `listMine`, the name dropped in `movePage`'s batch |
| `workers/api/src/cleanup.ts` | Deleting a page deletes its name, in the same batch |
| `workers/api/src/app-react.ts` | `POST /_api/pages/name`; `domain` and `shortName` sent only where there is a domain |
| `workers/api/app/` | `components/short-name.tsx` (address line with copy, "Short name…" dialog), in the card and the page view |
| `packages/core/src/templates/board.ts` | A one-part path on http(s) counts as a public address |

No migration, binding, viewer change, `/v1` route or MCP tool.

## Acceptance criteria
`api` = `workers/api/test/short-names.test.ts` (34 tests); `browser` = `workers/view/browser-test/short-names-react.test.mjs` (2 tests).

1. api "naming a page of a space": a space Admin names through the route; name serves and is listed; rename and removal answer as unknown; the long link still serves (viewer's capabilities). browser: a personal page is named from its card, and the local viewer answers `/roadmap` and `/` to a request with the domain's `Host`.
2. api "the naming rules": 21 refusals with their words; duplicate refused; two owners accepted.
3. api "who may name": `Authorization` refused (403), no session, wrong form token, no `/v1` route, no tool; Viewer, stranger, grantee, a Contributor on an archived page; no domain, another owner's, `removing`.
4. api "names stay true": move drops it (and moving back does not restore it); clean-up deletes it and it is reused; private and taken-down pages keep it, answer as unknown, and naming brings nothing back.
5. api "a short address given by an agent": both forms resolve, private page included for its owner; 12 other shapes, another person, and a domain that is not live answer byte for byte as an unknown link; a link id and a `/a/` link read no domain.
6. browser, second test: a copied board at `/team-board` reads `/s/team-board`, shows its address in the agent prompt, saves two slots by `POST /s/team-board` and draws them on Refresh. The writes are made by the test from the page's origin: the board itself only reads.
7. api "says nothing of names or domains"; browser checks there is no menu item without a domain. All existing tests pass unchanged.
8. Below.

## How to verify
- `npm run build:app`, `npm run check`, `npm run lint:react`: pass. `scripts/deploy-guard`: ok.
- `npx vitest run --project workers`: 73 files, 1851 passed.
- `npx vitest run --project view`: 18 files, 472 passed.
- `npx vitest run --config vitest.browser.config.ts` (all of it): 40 files, 367 passed, 3 skipped. The new file takes about 12 s.
- Screenshots: set `T0246_SHOTS=<dir>` for the new browser test.

## Decisions the contract left open
- **`/a/<linkId>` on a host that is not a live domain still resolves**, as before: `read.test.ts` requires "any other host", and limiting it would need a storage read for ordinary links. "A host that is not live finds no page" therefore holds for the name form.
- **`findByName` is a second by-name lookup**, without the viewer's public condition: a private page must be found by its owner (criterion 5). It returns only an id, `getArtifact` judges the right, and nothing is served from it. The viewer's `readNamedLink` is unchanged.
- A domain in any state but `removing` shows the control and the address, so an address can be shown before the domain is live. D3 may want to say so on screen.
- The name and domain go only to those who may name (not Viewers or grantees).
- Removing a name also needs a domain, as the contract says of the capability.
- The board's template `version` stays 1: an existing test asserts it.

## Limitations and follow-ups
- A house page has no owner, so it cannot be named; a direct request answers as an unknown page.
- The pinned strip's small tiles show no short address; the page's card below does.
- D3 should remove or keep `page_names` deliberately when a domain is removed or a space deleted (a space with pages cannot be deleted, so none are left today).
- Nothing was run against Cloudflare.

## Proposals
none
