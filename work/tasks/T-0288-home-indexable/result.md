# T-0288 result

## Design

In `workers/view/src/index.ts` every answer still gets the whole header set, `X-Robots-Tag: noindex, nofollow` included. After that, one line removes the header:

```ts
const INDEXABLE = new Map([["/", 302], ["/favicon.ico", 200], ["/favicon.svg", 200]]);
...
if (!site && INDEXABLE.get(pathname) === response.status) secured.headers.delete("X-Robots-Tag");
```

`!site` keeps connected domains unchanged (FDN-106). The path is matched exactly and the status must be the successful one, so a `404`, `405` or `500` keeps the header. A host that is neither own nor live answers `404`, so it keeps it too. `security-headers.ts`, `header-constants.ts`, `robots.txt` and `scripts/deploy-guard` are unchanged. The `workers.dev` host is one of the viewer's own hosts (`isOwnHost`) and is treated as `speck.page` is.

**`/?x=1`.** Before: `302` to `https://app.speck.page/` (query dropped), with the same headers as `/`, `X-Robots-Tag` included. After: the same `302` without `X-Robots-Tag`, as `/`. Its path is `/`, and it was not answered differently before, so the contract's "if that is answered differently today" does not apply. `/favicon.ico?x=1` and `/favicon.svg?x=1` follow the same rule. `robots.txt` still disallows the query forms to Google's crawlers. To keep the header on query strings instead, add a `search === ""` condition to that line.

## Headers of the three answers

`GET` and `HEAD`, own hosts. The CSP is the plain (not page) policy, unchanged.

| Header | `/` (302) | `/favicon.ico`, `/favicon.svg` (200) | Before | After |
| --- | --- | --- | --- | --- |
| `X-Robots-Tag` | yes | yes | `noindex, nofollow` | **absent** |
| `Content-Security-Policy` | yes | yes | plain policy | same |
| `Referrer-Policy` | yes | yes | `no-referrer` | same |
| `X-Content-Type-Options` | yes | yes | `nosniff` | same |
| `Cross-Origin-Opener-Policy` | yes | yes | `same-origin` | same |
| `Permissions-Policy` | yes | yes | camera, microphone, geolocation, usb, payment, clipboard-read off | same |
| `Cache-Control` | yes | yes | `/`: `no-store, no-transform`; icons: `public, max-age=86400, no-transform` | same |
| `Location` | yes | no | `https://app.speck.page/` | same |
| `Content-Type` | no | yes | `image/x-icon`, `image/svg+xml` | same |

## Acceptance criteria

1. **Met.** `view.test.mjs` (bare root: exact header set once the absent header is put back), `preview.test.mjs` (icons: the page's set without the header), `sites.test.mjs` "X-Robots-Tag" (`speck.page`, `speck.page.`, `workers.dev`; `GET` and `HEAD`).
2. **Met.** `sites.test.mjs` "X-Robots-Tag" walks every path family and the near misses with `GET`, `HEAD`, `POST`, `OPTIONS` on the three own hosts, a live domain (with and without trailing dot), an unknown host and `speck.page:8443`. The one exception it names is the SDK files, which never carried the header (`assets/_headers`, unchanged). `500` is covered by the existing exact-set tests in `view.test.mjs`, which still require the header. `429` is only answered on link paths, none of which is in the map.
3. **Met.** See the commands below.

## Threat model

| Risk | Guard and evidence |
| --- | --- |
| Dropped more widely (helper, default, prefix) | The default is header on; one exact map. The walk in `sites.test.mjs` fails for any path outside the three. |
| A connected domain's home or icons become indexable | `!site`. With `!site` removed in a scratch clone, the two live-domain cases failed (exit 1). |
| A not-found, error or other method loses it | The status is part of the match. With the status condition removed in a scratch clone, the walk and host tests failed (exit 1). `POST /`, `/favicon.ico/`, `/favicon.icon` are in the walk. |
| What becomes visible | A redirect to the app (its home page is already indexable) and the public logo. |

## Changed existing tests and smoke (by design)

- `workers/view/test/view.test.mjs`, bare root test: now requires the header's absence for `/`, `/?x=1`, `/?next=…`; the rest of the set is still compared exactly.
- `workers/view/test/preview.test.mjs`, favicon test: the icons' headers are now the page's without `x-robots-tag`.
- `scripts/smoke` checked the header on all three. `view_headers_but_cache` became `view_headers_indexable`: the same set, and `x-robots-tag` must be absent. It is used for the two icons, the root and the root `HEAD` (which had no header check before).
- `workers/api/smoke-test/smoke.test.mjs`: two ok lines reworded, two failing rows added (an icon and a root `HEAD` that say `noindex`), one passing case added for the previous viewer.

**Deploy order.** The viewer deploys before smoke runs, but the old version may still answer for a moment. A new gate waits for 3 answers of `/favicon.svg` without the header; the root's existing gate now also treats the old redirect (header set, header included) as "not yet". Without this, the deploy that introduces the change could be rolled back. As with the other gates, a request after a gate could still reach an old instance; `/favicon.ico` has no gate of its own.

No browser test asserts the header, so none changed or ran.

## Commands (scratch clone at `8008123a`)

| Command | Exit | Count |
| --- | --- | --- |
| `npm run check` | 0 | |
| `npx vitest run --project view` | 0 | 19 files, 531 tests |
| `npx vitest run --project workers` | 0 | 84 files, 2076 tests |
| `npx vitest run --project smoke` | 0 | 56 tests |
| `scripts/deploy-guard` | 0 | |
| `bash scripts/deploy-guard.test.sh` | 0 | 723 passed |
| `shellcheck scripts/smoke` | 0 | |

A first run at `99a0e637` failed one view test (the walk expected the header on SDK files of the domain's trailing-dot name) and one smoke test (the new icon gate judged the status, which hid the "no favicon" fault row). Both are fixed in `8008123a`.

The added smoke test is one more full smoke run, about 30 s of test time at worst on a busy runner; it runs concurrently with the other passing runs, so it should add little to CI's wall time (not measured on CI).

## Not known

Whether Search Console then indexes `https://speck.page/` (it answers `302`, so Google may index the app's address instead), and whether Google's icon service, and Claude's connector tile, then show the planet. Nothing outside was called.
