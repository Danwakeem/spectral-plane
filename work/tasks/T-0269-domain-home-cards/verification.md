---
task: T-0269
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: eabadd1b4fa9b8250c02256a75786b5722e44809
verdict: pass
---

# T-0269 verification

No blocking finding.

Re-confirmed after the rebase onto `dfcc78f` (T-0268): `git range-diff` shows the three commits reviewed at `c4c0e3c` unchanged. T-0268 changes how a
domain is checked and what is logged, not what the viewer reads. Run again on the rebased branch in a fresh clone, exit 0 each: `npm ci`,
`npm run check`, `scripts/deploy-guard`, `--project view` (521 passed), `--project workers` (2055 passed). Everything below was run at
`c4c0e3c` and not repeated.

## What the viewer serves

My own test (scratch only, not committed) ran against both real Workers in local workerd.

- **The home** names no title, link id or page id of a restricted page, a public page without a short name, a page with a revoked link, another
  owner's page or a page on a domain that is not live.
- **`/i/<name>/preview.jpg`** gives one answer (status, body and headers, leaving out `Date` and the local server's connection headers) for `GET`, `HEAD` and
  `POST` to: an unknown name, each of those pages, the link ids of a public, an unnamed and a restricted page, `OK` in capitals, an
  escaped or slashed name, and a reserved word.
- **Work done** (by reading, not timed): unknown, restricted, revoked and other owners' names all end at the same one query, `readNamedLink`. A name that breaks the rules
  ends one query earlier, which only says what the public rules say. A listed page without a screenshot takes one query more, but it is public.
- **Other hosts:** `404` on `speck.page`, the workers.dev host, a waiting domain and an unknown host. A second live domain serves only its own page.
- **No collision:** `/i/<imageId>` matches one segment only, and `/i/ok`, `/i/ok/x` and a trailing slash stay `404`.
- **Guessing:** `LINK_PATH` does not match the new address, so misses are not counted. `/<name>` is not counted either and tells the same thing, so names
  cannot be probed faster than before. Link ids do not work there, so it is no way round the count on `/a/`.
- **The 24-hour rule:** the earlier picture is found only behind the same `servable` check, so it does not outlive the page. After 24 hours the card
  and the address stop together. Screenshots are taken from the public address, so a private version should have none (by reading).

## Take-down

With a current version that has no picture and an earlier one standing in (the worst case), each of these removed card and picture at the
next request: restricted, link revoked (take-down and archive), renamed, moved to another owner, domain `removing`. The changes were
made as rows in the database, not through the app. Both answers say `no-store, no-transform`.

## Markup, headers, look

- A title with `</title></style><script>`, an `onerror` attribute, quotes, `&` and 3,000 more letters stays text; one `</style>` and one `</title>` in the
  page, no script, no inline handler. The name `javascript` gives `href="/javascript"`.
- `header-constants.ts` and `security-headers.ts` have no diff, and the policy assertions pass untouched.
- In Chromium under the real policy, at 320, 390 and 1280 wide with a long host name and a 500-letter word: all three fonts load, no script, no sideways scroll.
- The screenshots in `shots/` match the app's cards, less the controls a visitor cannot use.

## Mutations (scratch copy)

| Mutation | `view/test/sites` | `api/test/sites` |
| --- | --- | --- |
| The home lists unnamed pages too | 5 fail | 1 fails |
| The home lists restricted pages | 4 fail | 2 fail |
| The named preview skips the public check | 2 fail | 1 fails |
| `hasPicture` inverted | 2 fail | 1 fails |
| The new address takes link ids | 3 fail | none (viewer only) |
| Title not escaped | 2 fail | none (viewer only) |

## Runs (scratch clone, `npm ci`, Node 22)

| Command | Result |
| --- | --- |
| `npm run check`, `npm run lint:react`, `scripts/deploy-guard` | exit 0 each |
| `vitest --project view` | 521 passed, exit 0 |
| `vitest --project workers` | 2044 passed, exit 0 |
| `vitest --project smoke` | 55 passed, exit 0 |
| Browser `sites`, `short-names-react`, `domain-react` | 4 passed, exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |
| `wrangler deploy --dry-run`, viewer | 151.58 KiB, 99.08 KiB gzip (before: 32.21 and 9.22) |

## Suggestions (none blocks)

1. **Fonts: keep them inline for now.** The bundle is small in absolute terms, and about 118 KB on each home load is fine for one user. If the home gets real
   traffic, serve them from a versioned `/_sdk/` path, which the policy already allows and a browser could cache. System fonts would lose the
   look the founder asked for.
2. `packages/core/src/store.ts`: `SiteListedPage` was put between `StoredComment` and its doc comment, so "One comment as stored" now sits
   above the wrong interface. Move it back.
3. "Preview not ready yet" reads oddly to a visitor when a page will never have a screenshot. An empty placeholder would do.

The READMEs of both Workers match the code.

## Not checked

Production, a real domain, Safari or Firefox, and response times.
