---
task: T-0288
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: cf359a8200ee3fb1fb0353420aaad207931bb12d
verdict: pass-with-notes
---

# Verification of T-0288

All three acceptance criteria hold and nothing blocks. Exactly the redirect at `/` and the two icon files, on the viewer's own hosts, lose `X-Robots-Tag`. I found no request for which a page, picture, preview, state answer, `robots.txt`, error or any answer on a connected domain loses it.

## Commands

In a scratch clone at the exact `reviewed_head`, after `npm ci` and `npm run build:app`:

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `npx vitest run --project view` | 0 | 19 files, 531 tests |
| `npx vitest run --project workers` | 0 | 2076 tests |
| `npx vitest run --project smoke` | 0 | 56 tests, 176 s |

Not run: the browser tests (outside this review), and anything against production.

## main compared with HEAD

I started both real Workers twice in local workerd, once from `origin/main` (`8ee7c7c1`) and once from HEAD, with the same rows, and with `DEV_HOSTS` empty as in production. I sent the same 20,868 requests to both over raw sockets, so that no client normalised a path, and compared status, headers (except `Date`) and body.

- **Paths:** every route of `route` and `siteRoute` for a public, a restricted and a taken-down page and one named `favicon`; the SDK files; and the hostile forms: `//`, `/./`, `/%2e`, `/a/..`, `/a/x/../../`, `/a/<id>/../..`, `/a/<id>\..\..\`, `/%2F`, `/%5c`, `/favicon.ico/`, `/favicon.ico.`, `/favicon.ico%00`, `/Favicon.ico`, `/favicon%2Eico`, `//favicon.ico`, an absolute-form target, `*`, and others.
- **Methods:** `GET`, `HEAD`, `POST`, `OPTIONS`, `PUT`, `DELETE`.
- **Hosts:** `speck.page` in upper case, with one and two trailing dots, with ports 80, 443 and 8443, and in full-width letters; the `workers.dev` host; a live domain in the same variants; live domains named `speck.page.example.com` and `xspeck.page`; `www.speck.page`; an unknown host; an IP address; an empty and a malformed host. Also `X-Forwarded-Host`, `Forwarded`, `X-Original-URL` and `X-Rewrite-URL` naming the other kind of host.

Result:

- **Status and body:** no difference in any request.
- **`X-Robots-Tag`:** differs only on own hosts, for `GET` and `HEAD`, on the `302` to `https://app.speck.page/` and the two icon `200`s, with or without a query string. The dot-segment forms (`/a/<id>/../..`, `/%2e`, `/_sdk/../favicon.ico`) are in this set only because the URL parser turns them into `/` or `/favicon.ico` before the Worker reads them: they get the same redirect or icon, never the page. `//`, `/%2F`, `/favicon.ico/`, `/favicon.ico%00`, `/Favicon.ico` and the like stay `404` with the header.
- **`ETag` on SDK files:** differs between the two checkouts. The bodies are identical and the branch does not touch `workers/view/assets`, so this comes from the local asset server, not the change.
- **Without the header on both sides:** the SDK files (as before), and the local server's own `400`/`500` to a malformed request, which never reaches the Worker.

## Threat model

| Point | Verdict and evidence |
| --- | --- |
| Dropped more widely than meant | Holds. The default is unchanged; the deletion needs an exact path and its status. The comparison above shows only the three. |
| A connected domain becomes indexable | Holds. `/`, both icons, pages, names, pictures and state are identical to main on three live domains, two of them with names like the viewer's. The home's `<meta name="robots" content="noindex, nofollow">` is unchanged. |
| `site` judged wrongly | Holds. `site` is set only when `isOwnHost` is false and `findSite` finds a live domain, both from `request.url`; forwarded headers change nothing. A host that is neither gets a `404`, and a `findSite` that throws gives a `500`; neither status is in the map. |
| A not-found, error or other method loses it | Holds. `405` on all three paths keeps it; the existing `500` tests still require it. `429` is answered only on link paths. |
| What becomes visible | Only the redirect to the app and the public logo. |

**Query strings.** `/?x=1` is acceptable. The redirect target is `env.APP_ORIGIN + "/"`, a configured value; nothing of the request is in it. All 528 redirects in the run, `/?next=https://evil.example` and `/?url=//evil` included, had `Location: https://app.speck.page/`. There is no open redirect and no content. The icons are constants in `src/favicon.ts`; neither a request nor a publisher can change them.

## Tests

Each change to `src/index.ts` below made the view tests fail (exit 1); the unchanged code passed.

| Mutation | Fails |
| --- | --- |
| `!site` dropped | the live-domain walk, with and without a trailing dot |
| status condition dropped | the own-host walk and the unknown-host tests |
| `/a/` added; `/i/` added | the own-host walk and others |
| `/robots.txt` added | the walk, `robots.test.mjs`, `view.test.mjs` |
| header deleted for all | the walk and many others |
| header deleted on `500` | the five `500` tests in `view.test.mjs` |
| header never deleted | root, icons and walk |

Two existing assertions changed, for the root and for the icons, and both now require the header's absence while comparing the rest of the set exactly. No assertion about any other path was removed or loosened.

## The smoke and the deploy

I ran `scripts/smoke` against the local Workers with altered answers.

| Case | Exit | Outcome |
| --- | --- | --- |
| Header missing, or `noindex` alone, on a live page | 1 | fails at `viewer ready` |
| Header missing on an unknown link, `robots.txt`, a picture, a state answer | 1 | fails at that check |
| Icon and root answer old, new, old, old, then new | 0 | passes: both gates wait |
| Old viewer for ever | 1 | fails when the budget ends |
| Another value of the header on the SVG | 1 | fails |
| One old answer at `/favicon.ico` after the gate | 1 | **fails** (suggestion 1) |

So the deploy that introduces the change is waited for, and the checks that a published page carries the header are still there and strict.

The rollback risk from one old answer at `/favicon.ico` (or the root `HEAD`) is small: it needs an old instance to answer after three new answers in a row, spaced three seconds apart. The script already accepts this risk after each of its gates, and the result would be a rollback to the previous viewer, which is safe, and a new run. Not blocking.

**Time.** The added smoke case takes about 10.5 s and runs beside another of the same length. The two together took the same time as the one alone (15.4 s and 15.4 s); the whole project took 176 s with it and 170 s without, on 4 cores. It adds about 6 s, under the 15 s line.

`workers/view/README.md` matches the behaviour I observed.

## Blocking findings

None.

## Suggestions

1. Let the icon gate ask for `/favicon.ico` as well as `/favicon.svg`, so that one old answer there cannot roll back a deploy.
2. The added smoke case could be merged into "waits out two answers from the previous API and viewer". I tried the viewer's old answers of both cases in one run, and it passed in 9.9 s; this saves a whole smoke run.
