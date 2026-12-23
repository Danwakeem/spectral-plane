---
task: T-0246
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 568b2a43f11ab26313e8ea3f527d7023ff150bf2
verdict: pass
---

## Blocking findings
None. No acceptance criterion failed, no existing test changed, and none of the three boundaries is opened.

## What was attacked, and what happened
Domains were seeded rows, since nothing connects one yet. My own probes ran in a scratch copy of the tree.

1. **Who may name.** `setPageName` needs the session and its form token and calls `spacePageOf`, the same function visibility uses. Refused, storing nothing: a publish key (403), no session or a suspended account (401), a wrong form token, a foreign `Origin` or `Sec-Fetch-Site: cross-site` (403), and a Viewer, stranger, grantee, house page or page of another space (the unknown-page 404). A Contributor is refused once the page is archived. No domain or a `removing` one is 409. There is no `/v1` route or MCP tool.
2. **The rule.** `pageNameProblem` is the one rule; `isPageName`, which the viewer uses, is defined by it. Of 25 odd inputs (look-alikes, escapes, dots, slashes, newlines, 63 characters, link-id shapes, wrong types), every one that was stored was served by the viewer's read. The Kelvin sign lower-cases to a plain `k`, which is harmless. The unique index `(owner, name)` decides a race: five requests at once for one name gave one 200 and four plain 409s.
3. **`findByName`.** One caller, `artifactIdByLink`, used only by `getArtifact`, which then judges the right. For a caller without a right, a private page, a public page, a taken-down page, an unknown name and a dead host each gave the same status, headers and body as an unknown link; MCP too. A name that exists costs the same extra reads that an existing `/a/` link always did. `readNamedLink`, `listSitePages`, `readLiveDomain` and `workers/view/src` are unchanged from `origin/main`.
4. **`/a/<linkId>` on any host.** It still resolves to the page, as before, also on another owner's domain. That is not a problem: the caller holds the link id already, the right is judged on the page, and nothing is served there (the viewer still checks the owner). `speck.page` links are parsed by the same checks and cost no extra storage read.
5. **Stale names.** The move drops the name in its own batch; clean-up deletes it with the page. Private, archived and taken-down pages keep it and answer as unknown. All by-name reads also need the page's present owner to be the name's owner, so a leftover row cannot serve. A space with pages cannot be deleted, and an absorbed account has none, so neither leaves a name.
6. **What the app is sent.** A Viewer, a grantee, the shared list and the `/v1` and MCP reads carry neither field. One exception is suggestion 1.
7. **The board.** `/_frame/pages/<id>` has three parts and a chat preview is not http(s), so neither can take itself for public. The flag only picks the words of the prompt; the data request was made in every case before and is unchanged.
8. **End to end, in Chromium.** Named a page from its menu; the local viewer served `/<name>` and listed it at `/` for that `Host`. After a rename the old address was 404 and the new one served. After removal both were 404 with the same body as any unknown name, the list no longer had it, and `/a/<linkId>` still served. At 390 px, with a 63-character name, the list, dialog and page view did not scroll sideways. With no domain there is no control.

## Suggestions (none needs another round)
1. A space **Viewer who also holds an edit grant** on the page is sent `domain` and `shortName`, so sees "Short name…", which then answers 404. `seenWith` goes by the resulting role, `spacePageOf` by the space role. `visitorsCanChange` already had this mismatch. Nothing can be changed by it, but the README's "only to a person who may name the page" is not exact.
2. The board's `version` should be 2 by the rule written in `templates/index.ts`. It does not matter today: the number is only returned by the copy route and nothing reads it, and earlier board changes did not raise it either. Raise it with the test, or drop the rule.
3. For D3: a domain that is `waiting`, `issuing` or `failed` already shows a copyable short address that does not open, and the notice says only "Short address copied." D3 should also remove the `domains` row when a space is deleted; today a live row would stay and answer `/` with an empty list. Names stay when a domain is removed, and cannot be cleared while there is none.
4. In `workers/api/app/src/lib/api.ts` the comment for `copyTemplate` now sits above `setPageName`.

## What was run
- `npm run build:app`, `npm run check`, `npm run lint:react`, `scripts/deploy-guard`: exit 0.
- `npx vitest run --project workers`: exit 0, 73 files, 1857 passed.
- `npx vitest run --project view`: exit 0, 18 files, 475 passed.
- `npx vitest run --config vitest.browser.config.ts short-names-react no-sideways app-react`: exit 0, 3 files, 38 passed.
- The same with `browse-react page-state-react chat-preview` (the board on `/a/`, in the app's frame and in a chat): exit 0, 3 files, 50 passed.
- Eight mutations in the scratch copy, each run against `short-names.test.ts` and each failing it: no permission check, no domain requirement, `removing` allowed, no drop on move, another owner's name found, a domain that is not live accepted, no delete in clean-up, no role check in `getArtifact`.

## Not verified
Nothing ran against Cloudflare or a real domain. The rest of the browser suite and the smoke project were not run; CI runs them. Response times were judged by counting storage reads, not measured.
