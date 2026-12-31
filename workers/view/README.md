# spectral-view

The artifact origin (R-0003 §1). Published HTML is untrusted, so it is served by its own Worker on its own origin, with no storage bindings. It reads through RPC methods on `spectral-api`'s `ViewResolver` entrypoint: `env.API.resolvePage(linkId)` (a page, with what its link preview needs; `resolve(linkId)`, the bytes alone, is kept for the viewer before it), `env.API.resolvePreview(linkId)` (its screenshot), `env.API.resolveImage(imageId)`, a [preview image](#images-i), and `readState(linkId)` and `writeState(linkId, body)`, a page's [state](#state-s). They call the core's `viewArtifact`, `viewImage`, `viewState` and `writeState` capabilities (AP-009).

## Hosts

(T-0236, [R-0027 §7](../../docs/research/R-0027-custom-domains.md).) The viewer judges every request by the host of its address, never by a header, **before anything else**, the SDK files included (`src/host.ts`, `isOwnHost`):

- **Its own hosts**, the artifact origin's (`ARTIFACT_ORIGIN`) and its `workers.dev` host (`VIEW_ORIGIN`), with one trailing dot taken as the same name and the port compared: [the routes below](#routes). A local run or a test names further ones in `DEV_HOSTS`, which no deploy sets.
- **Any other host** with no port is looked up (`ViewResolver.findSite`). Not a **live** domain, or one whose owner (or space creator) is suspended: `404 Not found` for every path and method, with the security headers naming only the artifact origin.
- **A live [connected domain](#a-connected-domain)**: its own, smaller set of routes.

Nothing sends another host to the viewer yet (no route), and nothing can write a live domain yet, so in production only the first case happens.

## Routes

The viewer's own hosts.

| Request | Answer |
| --- | --- |
| `GET`/`HEAD /a/<linkId>`, known and not revoked | `200`, the published bytes as `text/html; charset=utf-8` |
| `GET`/`HEAD /a/<linkId>`, unknown, revoked, taken down, **restricted** or malformed | `404 Not found` (one identical answer; taking a page down only revokes its links, and a restricted page's links are not served by the viewer at all (T-0124: the API's reads behind the viewer answer "no such link" for a page whose `visibility` is `restricted`), so the viewer is unchanged, [R-0005 §6](../../docs/research/R-0005-init003-increment2-design.md), [R-0020 §3.1](../../docs/research/R-0020-sharing-visibility-organizations.md)) |
| `GET`/`HEAD /a/<linkId>`, known, not revoked, whose version has a screenshot and a preview slot of 1 or 2 | `200`, the published bytes with [one fixed string added](#the-link-preview-a-linkidpreviewjpg) right after the first `<head …>` start tag |
| `GET`/`HEAD /a/<linkId>/preview.jpg`, known and not revoked, whose version has a screenshot, or has none yet and is under 24 hours old while an earlier version of the same page has one | `200`, the screenshot as `image/jpeg` (the earlier version's, in the second case) |
| `GET`/`HEAD /a/<linkId>/preview.jpg`, any other (unknown, revoked, taken down, suspended, restricted, malformed, or no screenshot) | `404 Not found`, the same answer as a page |
| `GET`/`HEAD /favicon.svg`, `/favicon.ico` | `200`, the planet ([below](#the-favicon)); `Cache-Control: public, max-age=86400, no-transform` instead of `no-store`, and no `X-Robots-Tag` ([below](#what-may-be-indexed)) |
| `GET`/`HEAD /i/<imageId>`, an image of a page with a link that is not revoked | `200`, the added bytes as `image/png` or `image/jpeg`. A restricted page's pictures are served here too, by address, until R-0020 B2 draws them inline in the app (the founder's chosen fallback) |
| `GET`/`HEAD /i/<imageId>`, unknown, malformed or of a page that is taken down | `404 Not found`, the same answer as for a page |
| `GET`/`HEAD /s/<linkId>`, known and not revoked | `200 {"seq","visitorsCanChange","slots":{"<key>":{"value","seq","at","by"}}}` as `application/json`; `by` is `agent` or `guest`; `visitorsCanChange` is false unless the owner allowed visitors to change the page's data (T-0148) |
| `POST /s/<linkId>`, known and not revoked | `200 {"key","seq"}` when the owner allowed it; otherwise `403 {"error":{"code":"refused"}}` and nothing is written; see [State](#state-s) for the errors |
| `/s/<linkId>`, unknown, revoked, taken down, restricted or malformed | `404 Not found`, the same answer as `/a/`, for every method and body |
| `GET`/`HEAD` exactly `/` | `302` to `APP_ORIGIN` + `/` (`https://app.speck.page/`), the query string dropped, no body, no cookie, the usual header set (`Cache-Control: no-store`) without `X-Robots-Tag` ([below](#what-may-be-indexed)). Any other path that is not listed (`//evil.example`, `/a`, `/index.html`) stays a `404`, and `POST /` a `405` (T-0143) |
| `GET`/`HEAD /robots.txt` | `200`; link-preview bots may fetch `/a/` and `/i/`, Google's crawlers exactly `/` and the two icon files ([below](#robotstxt)), everything else is disallowed ([R-0003 §1.4](../../docs/research/R-0003-init003-increment1-design.md)) |
| `GET`/`HEAD` exactly a vendored SDK file | `200`, from the asset directory, with the [SDK headers](#the-ui-sdk-_sdk) |
| `GET`/`HEAD` anything else | `404 Not found` |
| Any other method | `405 Method not allowed`, `Allow: GET, HEAD` (`GET, HEAD, POST` on `/s/<one segment>`) |
| Any error, including a failed RPC | `500 Internal error` |

Holding the link id is the whole authorization.

## A connected domain

A space's own domain shows **public pages of its owner only** (the account or space in `domains.owner`), under the same rule as `/a/` (a live link, public, not taken down or archived, owner and space creator not suspended). Another owner's page, a page that is not public and an unknown one get the same `404`, byte for byte.

| Request | Answer |
| --- | --- |
| `GET`/`HEAD /` | `200`, the home ([cards](#the-home-of-a-domain), `src/site-home.ts`): the owner's **named** public pages (or, with the domain's [list-every-page setting](../api/README.md#list-every-public-page-t-0289) on, every public page), newest first, at most 100, under the brand (the planet and "Spectral Plane") as its heading, with the domain's name as its subtitle. Server-built, no script |
| `GET`/`HEAD /i/<name>/preview.jpg` | a card's picture: the screenshot of the listed page with that short name, by the rule of `/a/<linkId>/preview.jpg`. Unknown, restricted, unnamed, another owner's and no screenshot are one `404` |
| `GET`/`HEAD /i/<linkId>/preview.jpg` | only with the list-every-page setting on: the card's picture of a page with no short name. With the setting off it is a `404`. Unknown ones count as guesses (T-0238) |
| `GET`/`HEAD /<name>` | `200`, the page with that short name, as stored |
| `GET`/`HEAD /a/<linkId>` | `200`, the page, as stored |
| `GET`/`HEAD /a/<linkId>/preview.jpg` | the screenshot, as on the viewer's own host |
| `GET`/`HEAD`/`POST /s/<linkId>` or `/s/<name>` | the page's [state](#state-s): a page's script asks for `/s/` and the last part of its own path |
| `GET`/`HEAD /i/<imageId>` | a picture of a public, live page of the owner. A restricted page's pictures are **not** served here |
| `GET`/`HEAD /robots.txt` | link-preview bots may fetch everything, everyone else nothing; pages keep `noindex` |
| `GET`/`HEAD /favicon.svg`, `/favicon.ico`, a vendored SDK file | as on the viewer's own host, except that the icons say `noindex` here |
| anything else, `/v1`, `/mcp`, `/_api/` and sign-in paths included | `404` (they are not names of pages unless a page is so named); other methods `405` |

- **No link preview tags** are added: they would put the long `speck.page` link into the page.
- **Headers:** the same set on every answer, `sandbox` included. The CSP names **both** origins, the artifact origin's and the domain's, the latter built from the **stored** host name (`withSiteSecurityHeaders`, `withSitePageSecurityHeaders`). The live-page policy covers `/<name>` as well as `/a/<linkId>`.
- **Short names:** 1 to 63 of `a-z`, `0-9` and `-`, no `-` at either end, not `a`, `i`, `s`, `sdk`, `cdn-cgi`, `favicon`, `robots` or `sitemap`, and not shaped like a link id (`packages/core/src/site-names.ts`).
- Cookies the visitor's browser holds for the domain's parent are never read or logged.

### The home of a domain

A card for each listed page, drawn as the app draws its Pages screen (T-0269): the same grid (one column, two from 40rem, three from 64rem), card, picture area, colours (light and dark by `prefers-color-scheme`) and date words. A card is one link to `/<name>`, or, for a page with no short name (listed only with [the setting](../api/README.md#list-every-public-page-t-0289) on), to `/a/<linkId>` on the same domain: the screenshot (or a placeholder), the title (escaped, at most two lines) and the date of the version shown (in UTC). With nothing listed: "No pages here yet."

At the right of the heading (under it on a narrow screen) is one plain link, **Sign in** (T-0273, FDN-122), styled as the app's outline button: `<APP_ORIGIN>/pages?domain=<hostname>`, `rel="noopener"`, same tab. `APP_ORIGIN` is the viewer's configured address of the app and `hostname` the stored name of the live domain, which the visitor typed anyway: no id of a page, space, owner or account is in it. The domain itself gets no session, cookie or private page; which of the person's spaces the name is, is [the app's to say](../api/README.md#sign-in-from-a-domain-t-0273), after they are signed in there.

- The values are copied from `workers/api/app` by hand, as plain CSS in the page: a change to the app's look does not reach the home by itself.
- The app's typefaces, the brand's for the heading included, are inline as `data:` fonts (`src/site-fonts.ts`, generated; about 90 KB of each home answer), which the policy already allows.
- A card's picture is under `/i/` because the policy loads pictures only from `/i/` and `/_sdk/`. By short name it names no link id, and a missing one is not counted as a guess, like `/<name>`; a page with no name has its link id there, the same id its card leads to.
- The home and the pictures say `Cache-Control: no-store, no-transform`, as every answer does, so a take-down removes the card and its picture at the next request.

## Security headers

**Every** response the Worker generates (that is, all but the SDK files it passes through) carries the R-0003 §1.5 set: the CSP (`sandbox allow-scripts; default-src 'none'; …`), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, nofollow` ([but for three answers](#what-may-be-indexed)), `Cache-Control: no-store, no-transform`, `Cross-Origin-Opener-Policy: same-origin` and the `Permissions-Policy`. None of these carries `Access-Control-*` except the answers to `GET`, `HEAD` and `POST` on `/s/` (not its `405`), which carry `Access-Control-Allow-Origin: *` and nothing more; no response at all carries `Set-Cookie`. Non-200 bodies are fixed text. A [connected domain](#a-connected-domain)'s answers name its origin beside the artifact origin. **One answer differs:** a live page (`200` at `/a/<linkId>`, and on a domain at `/<name>`) has two more sources in its CSP's `img-src`, `<ARTIFACT_ORIGIN>/favicon.ico` and `<ARTIFACT_ORIGIN>/favicon.svg`, so that the browser may load the tab's icon ([the favicon](#the-favicon), T-0117); every other answer has the CSP above exactly.

`no-transform` tells Cloudflare's proxy not to rewrite the page: without it, the proxy added a Web Analytics script to artifacts requested by browsers (R-0003 §1.5). Do not remove it. It also turns off edge compression for these responses.

Rules for changing this code:

- `withSecurityHeaders` and `withPageSecurityHeaders` (the page's, from `PAGE_CSP`) live in `src/security-headers.ts` and may import only `src/header-constants.ts`, which imports nothing. Both are ASCII with no backslashes or template literals. `scripts/deploy-guard` enforces this. It also pins the page policy (T-0128): every directive of `CSP`, `PAGE_CSP` as `CSP` plus exactly the two favicon addresses in `img-src`, the two functions, and `index.ts` sending every answer but an SDK file through one of them. To change the policy on purpose, change the source and the canonical lines in `check_page_policy` in `scripts/deploy-guard` in the same reviewed change.
- One of the two (on a live domain, one of their `Site` twins) is applied once, around the whole handler including its `catch`, in `src/index.ts`: the page's for a live page, the other for everything else. `check_page_policy` also pins the host rule's `404` and where a domain's origin comes from.
- **Headers and link checks are what they are for every request** (R-0003 §3.5). There are no feature flags in the product (T-0109).
- **Never set a cookie** on any `workers.dev` or `speck.page` host (R-0003 decision 7), and never inject anything into an artifact except the one fixed link-preview string described [below](#the-link-preview-a-linkidpreviewjpg) (FDN-061).
- **Log nothing taken from a request or an error.** The path holds the capability, and an error may repeat it. See [Logging](#logging). Workers observability is off in `wrangler.jsonc`.
- The header values are written out again, independently, in the tests and in `scripts/smoke`. Change all of them together.

## Guessing links (T-0238)

A page that exists is never counted. A `404` for `/a/…`, `/a/…/preview.jpg`, `/i/…` or `/s/…` is counted against the client address (`LIMIT_GUESS`, 60 in 60 seconds); past it that address gets `429 Too many requests` with `Retry-After`, for links that exist too, before the API is asked. See [the API's rate limits](../api/README.md#request-rate-limits-t-0238). On `/s/…` that `429` carries the `Access-Control-Allow-Origin: *` of the other state answers there (the `405` for another method has none), so a page's script reads it as a `429` and not as a network error (T-0244).

## Images (`/i/`)

A publisher's picture, for a page to show or for the preview of its page's link (R-0005 §7; adding one is [in the API](../api/README.md#images)). The viewer serves the stored bytes as they are, with the type the API read from them (since T-0085 the stored bytes are the small picture the API made, or the file as sent when it could not), and only as `image/png` or `image/jpeg`. The whole security header set applies, so a file that is also HTML runs nothing: it is declared an image, `nosniff` forbids guessing otherwise, and the CSP sandboxes the document (`browser-test/images.test.mjs`). **A page may show its pictures (T-0084, FDN-053, R-0014 §2):** the CSP's `img-src` is `data: blob: <ARTIFACT_ORIGIN>/_sdk/ <ARTIFACT_ORIGIN>/i/` (it ended at `/_sdk/`), the `/i/` source built from `ARTIFACT_ORIGIN` as `/_sdk/` and `/s/` are (a live page's `img-src` has since gained the planet's two addresses, [below](#the-favicon)), so `<img src="/i/<imageId>">` loads and a picture from any other site still does not. Nothing else in any route's header set changed. What this opens for a sandboxed page: a cookie-less, key-less `GET` of one `/i/<segment>` on this origin, and learning whether an address it already holds is live. It cannot read the bytes (a canvas drawn from one is tainted), and it cannot load `/i/` as a script, stylesheet, font, frame or by `fetch`. **Rules `/i/` must keep:** the source matches exactly one path segment; `/i/` never redirects (a redirect would walk past the policy's path); only `image/png` and `image/jpeg` are served, with `nosniff`; and every answer stays `no-store`, because a cached picture would outlive a take-down. A picture follows its own page: taking that page down makes the picture a 404, also inside another page that shows it (`browser-test/images.test.mjs`).

**The reader must stay.** A public page holds its picture's address and is served byte for byte, so removing `/i/` or `resolveImage` would break the picture for good (R-0005 §7.6; the rollback floor is in [`workers/api`](../api/README.md#deploy)).

## The link preview (`/a/<linkId>/preview.jpg`)

(T-0112, R-0018 §8, FDN-061; the rule and the decision are in [the API's README](../api/README.md#the-link-preview-t-0112-r-0018-b3).) The one exception to "the stored bytes, as they are":

- **The string.** For a version whose `preview_slot` is 1 or 2 and that has a screenshot, `src/index.ts` runs `addPreviewTags` (core, `preview-tags.ts`) once, with `HTMLRewriter`'s `prepend` on the first `head` element, so the string comes right after the first `<head …>` start tag:

  ```html
  <meta property="og:image" content="https://speck.page/a/LINKID/preview.jpg?v=7"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
  ```

  (the last tag only for slot 2). It is built in code from `ARTIFACT_ORIGIN`, the link id `resolvePage` already matched and the version number, and refused unless they have those shapes. Nothing of the page, the request or storage goes into it. The slot is decided at publish and revise, never here; no parse decides anything at serve time. A page with an `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image` or `twitter:image:src` of its own (whatever it says), with no `<head>` start tag, with no screenshot, or that the rewriter would change in any other byte, is served byte for byte as stored (`test/preview.test.mjs` removes the string and compares bytes). If the rewrite throws, the stored bytes are served.
- **The picture.** `/a/<linkId>/preview.jpg` is the page's screenshot (the version the link shows), with the fixed header set and `Content-Type: image/jpeg`; `?v=` is ignored (it only changes the address so that a preview that caches by address shows the new picture). It is under `/a/`, so `robots.txt` already lets the preview bots fetch it and no one else. It answers when the page does and the version has a screenshot; otherwise it is the page's unknown-link answer. **For up to 24 hours after a revise** the version has none of its own and the picture shown is the newest earlier version's of the same page (and the tags name that version in `?v=`); after 24 hours without a new one, it is 404 and no tag. Never another page's, and never for a taken-down, suspended or restricted page (T-0126).
- **Take-down.** There is no rule here that differs from the page's: `resolvePage` and `resolvePreview` use the same link and owner conditions, so a take-down by the owner or the founder, or a suspended owner, answers `/a/<linkId>`, its `preview.jpg` and its `/i/` pictures with the unknown-link answer, and put-back answers all of them again for the same version.

## The favicon

(T-0112; the founder, 2026-12-15.) `speck.page` is the page's origin, so a browser shows an icon only if the page names one. `GET /favicon.svg` and `GET /favicon.ico` give the planet of `docs/brand/prism-orbit.svg` (planet and rings, no stars or wordmark, as the app's top bar draws it): the SVG, and an ICO of two PNGs (32 and 64 pixels), both held as data in `src/favicon.ts`. **Nothing is added to any page for it** (T-0117 adds two addresses to a page's policy, below, and no byte to the page), so a page's own `<link rel="icon">` (a `data:` icon, the only kind its policy allows) still wins; a page that names none gets the browser's default request for `/favicon.ico`.

- **Headers:** the whole fixed set, except that `Cache-Control` is `public, max-age=86400, no-transform` (the bytes never change and hold nothing of anyone's; `no-transform` stays) and, on the viewer's own hosts only, that there is no `X-Robots-Tag` ([below](#what-may-be-indexed)). No cookie, no CORS.
- **The page's policy names the two addresses (T-0117).** A browser applies the page's `img-src` to its own request for the tab's icon (shown in a real Chrome, headed: `work/tasks/T-0117-favicon-policy/result.md`), so with `img-src` as it was a published page showed no icon. A live page answer (`200` at `/a/<linkId>`, `GET` or `HEAD`) now has `img-src data: blob: <ARTIFACT_ORIGIN>/_sdk/ <ARTIFACT_ORIGIN>/i/ <ARTIFACT_ORIGIN>/favicon.ico <ARTIFACT_ORIGIN>/favicon.svg`: the two exact paths, no prefix and no `'self'`; nothing else of the set differs, and **no byte of a page is changed** (no `<link rel="icon">` is added; a page's own icon still wins). Every other answer keeps the policy it had, a taken-down or unknown link included. What it opens for a sandboxed page: loading our two static icons as images, which reveals nothing (the same bytes for everyone, and `?x=y` after either path matches too, as in any CSP, and answers the same planet). Not `/favicon.ico/…`, `/favicon.png`, `/Favicon.ico`, `/a/…`, another path or another site (the exact `img-src` is `test/security-headers.test.mjs`, `test/view.test.mjs` and `test/origin.test.mjs`; Chromium refusing another site's picture is `browser-test/images.test.mjs`; `browser-test/favicon-policy.test.mjs` was cut by T-0154); the viewer never redirects, so there is no redirect to follow.
- **Only these two paths.** `/favicon`, `/favicon.png`, `/Favicon.ico`, `/favicon.ico/` and the like are `404`; `/a/`, `/i/`, `/s/`, `/_sdk/` and `robots.txt` are untouched by these routes. `robots.txt` lets [Google's crawlers](#robotstxt) fetch both and disallows them for the preview bots and everyone else (a browser does not read it).

## robots.txt

(T-0285, FDN-127.) On `speck.page` there are three groups. The link-preview bots may fetch `/a/` and `/i/` (FDN-028). `Googlebot`, `Googlebot-Image` and `Google-Favicon` may fetch exactly `/`, `/favicon.ico` and `/favicon.svg` (`$` ends each rule, so no query string and no longer path matches). Everyone else may fetch nothing. The aim is that Google's icon service for `speck.page` shows the planet; user reports (not Anthropic's documentation) say Claude's connector settings take their tile from it. It is advice to crawlers, not access control. A connected domain's `robots.txt` has no such group.

### What may be indexed

(T-0288, FDN-128.) Search Console refused to index `https://speck.page/` because of the header, and Google ties a site's icon to an indexable home page. So on the viewer's own hosts (`speck.page`, its `workers.dev` host) three answers to `GET` and `HEAD` are sent **without** `X-Robots-Tag`: the `302` of `/` and the `200`s of `/favicon.ico` and `/favicon.svg`. The rule is the path and the status, so a query string (`/?x=1`), which changes nothing in the answer, is included. Every other answer says `noindex, nofollow`: pages, pictures, previews, state, `robots.txt`, `404`, `405`, `429`, `500`, and every answer on a connected domain, its home and icons too. The default is the header on; `INDEXABLE` in `src/index.ts` is the whole list of exceptions, and `test/sites.test.mjs` walks the paths.

**This may still not be enough.** `/` answers `302` to the app, the app's hostname is crawlable yet has had no icon at Google either (cause not known), and Google takes its time. To see: ask `https://www.google.com/s2/favicons?domain=speck.page&sz=64` some days or weeks after the deploy. If it is still the globe, what could be tried next, needing its own decision: a home answer that is a small page with `<link rel="icon">` instead of the redirect.

## State (`/s/`)

A page reads and changes the state an agent made for it (R-0007 §4, Task S2; the slots and their limits are in [`workers/api`](../api/README.md#page-state)). **This is the only address a page may call:** the CSP's `connect-src` is `<ARTIFACT_ORIGIN>/s/` (it was `'none'`), built from `ARTIFACT_ORIGIN` as the `/_sdk/` entries are. The rest of the header set is unchanged: the sandbox has only `allow-scripts`, so a page's origin is `null` and its requests carry no cookie and no key. A page cannot reach `/a/`, the API or another origin, and reaches `/i/` only as an image (T-0084) (`browser-test/isolation.test.mjs`, in Chromium).

- **Matching is on the raw path,** as for `/a/`: `/s/<one segment>` and nothing else, so `/s%2F<id>` and `/s/..%2Fa%2F<id>` get the usual `404`. **`/s/` never redirects:** a browser stops checking the path of a CSP source after a redirect, so a redirect would let a page reach any path on the origin (R-0007 §4.2).
- **`POST` body:** plain text (so that a page's `fetch` needs no preliminary `OPTIONS`), JSON of `{"key","value","baseSeq"}`. At most 4,096 bytes are read before anything is parsed; more is `413`. A guest changes the value of a slot an agent created: `baseSeq` is the slot's `seq` as read (1 or more), a missing slot is `404` JSON (`not_found`), a stale `baseSeq` is `409` (`conflict`), a bad key or body `400`, a value over 2,048 bytes, a body over 4,096 or the page's 200th-plus guest change in 24 hours `413`. A guest's `null` is a value; it never removes a slot. The change is recorded as `guest`.
- **Answers are JSON** (`application/json`), built by our code from stored values, never a stored value as a document, with the whole security header set, `X-Content-Type-Options: nosniff` and `Access-Control-Allow-Origin: *` (so the sandboxed page may read them). The unknown-link `404` is the plain text of `/a/`, also with that header.
- **Take-down:** both methods answer exactly as for a link that never existed, and the check is part of the write (one D1 batch). It is never behind a flag.
- **View only by link (T-0148):** a guest's change is saved only when the page's owner turned on "Anyone with the link can change its data" in the app; otherwise `POST` is `403` with `error.code "refused"` (the core's code, mapped here) and nothing is written. A read says `visitorsCanChange`. A taken-down, restricted or unknown link answers as before (`404`, whatever the setting). See [`workers/api`](../api/README.md#view-only-by-link-t-0148). The viewer has no setting of its own.
- **No switch (other than that setting):** a guest can write whenever the link is live, the owner allowed it, and the body is valid. The emergency off switch for guest writes (the flag `spectral-state`) is gone with all the other flags (T-0109); to stop it, revert the change.
- **Deploy order:** API first, then this Worker. If this Worker is rolled back, `/s/` answers `404` and pages lose their state until it returns; a page should treat a failed request as "no state".
- **A page's script** is about fifteen lines. Show values with `textContent`, never as HTML (a guest can write anything). The example is in the `publish_artifact` and `set_state` tool descriptions.

## Real preview check

Whether chat apps show the picture can only be checked by hand, after images are switched on for everyone. **The founder** does the pasting; agents don't send messages.

1. The executive publishes a **made-up** page (no real content), adds a made-up picture of 1200 × 630 under 500,000 bytes (`scripts/agent-artifact image ID FILE`), and updates the page so that its `<head>` names it ([what to add](../api/README.md#images)), `og:url` included. Only then does the founder get the page's link.
2. **WhatsApp:** paste the link into the message field of any chat, **do not send it**, wait for the preview above the field, then clear the field. WhatsApp [documents](https://developers.facebook.com/docs/whatsapp/link-previews) that the preview appears there.
3. **Apple Messages:** paste the link into the message field of any conversation, **do not send it**, wait for the preview, then clear the field.
4. **Pass**, for each app: the preview shows the made-up page's **title and the picture**. A description is welcome but not required (Apple Messages showed none in the founder's earlier test). A title with a generic icon, or no preview, is a **fail**: record which, and what was shown.
5. Record the result for each app in `work/tasks/T-0040-preview-images/` (the `result.md` or a follow-up note), without the link.

Apps may keep an old preview of a link they have seen, so use a link that was never pasted before the picture was added. **LinkedIn is unverified:** nothing is claimed for it beyond following its documentation, and no other app is tried.

## The UI SDK (`/_sdk/`)

One exactly pinned version of [`@ui-sdk/web`](https://ui-sdk.dev) is served from this origin (R-0003 §4), so artifacts depend on no third party. In an artifact:

```html
<link rel="stylesheet" href="/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.css">
<script type="module" src="/_sdk/@ui-sdk/web@0.1.0-beta.23/browser/web.js"></script>
```

**Publish check** (`packages/core/src/sdk.ts`). It judges two packages: `@ui-sdk/web` and our own default look, `@speck/look` ([below](#the-default-look-_sdkspecklook010)). Every `/_sdk/` path is judged for both, against the exact served files. The mention rule below (the name followed by the version) is for `@ui-sdk/web` alone: a bare module specifier or import map could resolve it. A stylesheet resolves nothing, so `@speck/look` in prose or `<code>` (even `@speck/look@9.9.9` or `speck/lookup`) is never refused; only a `_sdk/` path is. The versions served are `SDK_VERSIONS` and `LOOK_VERSIONS` (the second in `look.ts`). The HTML is normalised first: HTML character references and percent-escapes are decoded until nothing changes (refused if still changing after a few rounds), backslashes and repeated slashes become one slash, and tabs and newlines are dropped as a URL parser drops them. Dot segments are then resolved as the URL standard does, after any segment content (spaces, quotes, `<`, `%2F`), both before percent-decoding (a browser) and after it (a server), and each segment is judged as it joins the path, so a later `..` cannot hide it. Names are matched in any case. Then publishing is refused unless:

- every `ui-sdk/web` is followed by `@0.1.0-beta.23/`, and
- every `_sdk/` path, on any host, resolves to **exactly** a vendored file (`packages/core/src/sdk-files.ts`, the list the viewer serves). The path is read as the viewer reads a request: character references are decoded, the URL parser drops tabs and newlines and resolves dot segments and backslashes, and a query or fragment is ignored; there is no prefix match, case folding, percent-decoding or collapsing of slashes. Directory paths (`…/browser/`) are refused.

The URL's end is judged by what opens it: a quote, `url(`, an unquoted `=`, or otherwise whitespace or `<`. In script or style text, a path followed by punctuation is therefore refused. A relative `_sdk/…` is held to the same list although a browser would ask for it under `/a/`.

**Plain text is not checked (T-0162).** Before any of this, `loadingPositions` in `sdk.ts` drops plain text outside every tag (each run becomes one space), so a paragraph that says "served under /_sdk/" or "the @ui-sdk/web package" publishes. Everything else is kept and judged as above: every tag with all its attributes (`src`, `href`, `srcset`, `style`, `srcdoc`, `<meta http-equiv=refresh>`), every comment and declaration, and the content of `<script>`, `<style>`, `<title>`, `<textarea>`, `<xmp>`, `<iframe>`, `<noembed>`, `<noframes>` and `<noscript>`, each to its own end tag. The scanner builds no tree and does not claim to match every browser. It keeps more when unsure: a `<!--` comment ends only at `-->` or `--!>` (`<!-->` and `<!--->` are empty comments that end at once, as in a browser); a tag is read attribute by attribute (a quote opens a value only after `=`); and from an unterminated construct, an `=` that does not follow an attribute name, a script holding `<!--`, `<plaintext>`, or the first `<svg` or `<math` start tag, the rest of the document is kept. So **text after an inline `<svg>` or `<math>` is still checked** like a loading position, and so is prose inside `<title>`, `<textarea>`, `<noscript>` or a comment. Like the whole check, this is a help to publishers; the viewer's CSP and its list of served files are the control. The error says which version to use. Text still changing after five rounds of decoding gets its own error, naming the decode limit.

It is a help to publishers, not a control. **Out of scope:** URLs assembled by script, and JavaScript or CSS character escapes. The viewer's CSP is the control: it blocks scripts from anywhere else, a CDN copy of the served version included.

**Serving.** `run_worker_first` is on. Asset serving alone would answer a differently encoded path (`%40` for `@`, `%77`, `//`, `%5F`, `%2F`) with a `307`, so `sdkFile` in `src/index.ts` passes through only a `pathname` that exactly equals an entry of the generated `packages/core/src/sdk-files.ts`, and everything else gets the 404. Never make that match looser: **this is the only response without the viewer's security headers.** Its headers come from `assets/_headers`:

```text
Access-Control-Allow-Origin: *      (module scripts from a sandboxed page need it)
Cross-Origin-Resource-Policy: cross-origin
Content-Security-Policy: sandbox; default-src 'none'
Cache-Control: public, max-age=31536000, immutable
X-Content-Type-Options: nosniff
```

**SDK-only headers.** Whatever that block sends that the viewer's own set does not (ACAO, CORP, the public cache lifetime, the file sandbox) belongs on SDK files alone. The list is derived from `assets/_headers`, never written by hand: tests check every route and status of both Workers (`test/sdk-only.ts`), `scripts/smoke` checks every response it fetches outside `/_sdk/`, and `scripts/deploy-guard` refuses a Worker source that names one.

Dot segments and backslashes are resolved by the runtime's URL parser before the Worker sees them, so `…/x/../web.js` is served as `web.js`.

`scripts/deploy-guard` fails unless the assets settings and `_headers` are exactly these, and the asset directory holds only `_headers` and, under `_sdk/`, `.js`, `.mjs`, `.css`, `.woff2`, `.map`, `LICENSE` and `NOTICE` files.

**Cost.** Each SDK request is a Worker request. On the free plan, requests over the daily limit fail with `429` (R-0003 §6).

**Changing the version.** Only one is supported today.

1. `npm install --save-dev --save-exact --ignore-scripts @ui-sdk/web@<version>` (never a range or tag).
2. `scripts/vendor-sdk`: downloads from the npm registry, checks the lock file's sha512, refuses other file types, and writes `assets/_sdk/…`, its `NOTICE` and `packages/core/src/sdk-files.ts`.
3. Update the version in `packages/core/src/sdk.ts`, `scripts/smoke`, this file and the tests.

Note that `scripts/vendor-sdk` **removes** the previous version of `@ui-sdk/web` (and only that: `assets/_sdk/@speck/`, our own, is kept and added to the list). Before the first upgrade after artifacts use the SDK, change the script and the tests to keep old versions (R-0003 §4: every version served stays available), and add to the core's list instead of replacing its entry.

## The default look (`/_sdk/@speck/look@0.1.0/`)

Our own stylesheet, served as part of `/_sdk/` under the same exact-path rule and the same headers (R-0013, T-0078). A page for a person who named no style links one line and needs nothing else:

```html
<link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">
```

The look is [shadcn/ui](https://ui.shadcn.com)'s default **neutral** theme (MIT): its variable names and values (`--background`, `--foreground`, `--card`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--radius`, with the `-foreground` partners), thin borders, small rounded corners, restrained shadows, light and dark. Only the tokens and the styling are used, not the React components: the stylesheet styles plain HTML (headings, text, links, lists, `button`, the input types, `select`, `textarea`, `table`, `code`/`pre`, `blockquote`, `hr`, `details`, `fieldset`, `figure`, `img`). Text is **Inter**, and headings, labels, table headers and code are **Iosevka** (the family `opencode.ai`'s monospace is cut from), both self-hosted beside the stylesheet; nothing loads from another host.

- **Light and dark** follow the reader's setting (`light-dark()`); `class="dark"` or `class="light"` on `<html>` pins one.
- **A page's own rule always wins.** Everything is in the cascade layer `look` and under `:where()`, so any unlayered rule beats it whatever its specificity; a token (`--background: ...`) set again in the page's own `:root` rule changes the look under it.
- **Hooks. These are an API: every later look keeps them working**, because pages in the wild use them and are never changed. `data-look="grid"` on a parent makes its children cards in a responsive grid; `data-look="card"` makes one card; `data-look="wide"` on `<body>` or `<main>` widens the column for tables and grids; on a `button`, `data-look="quiet"` is the outline button, `"secondary"` the grey one and `"destructive"` the red one.
- **Floors** (checked, not promised): text contrast at least 4.5:1 and the focus ring (drawn in `--foreground`) at least 3:1, in light and dark (`test/look.test.mjs` reads the tokens from the file); a visible focus ring on keyboard focus; no transitions under reduced motion; no sideways scroll at 360 pixels (a wide table scrolls inside itself); buttons, fields and checkbox rows at least 44 pixels tall.
- **Files** (`workers/view/assets/_sdk/@speck/look@0.1.0/`): `look.css`; `inter-latin.woff2` and `inter-italic-latin.woff2` (Inter 4.1, variable weight 400 to 700, Latin); `iosevka-regular-latin.woff2` and `iosevka-bold-latin.woff2` (Iosevka 34.9.1, Latin); `LICENSE` (the three licences in full) and `NOTICE` (what was taken from where, and how the fonts were subset). The fonts are 85,776 bytes in all, loaded with `font-display: swap`, with system fallbacks.
- **Licences.** shadcn/ui: MIT. Inter and Iosevka: SIL Open Font License 1.1, neither declaring a Reserved Font Name; the subset fonts are modified versions, as the licence allows. The licence texts are served beside the fonts.
- **A released look never changes.** The address serves the same bytes for ever (`/_sdk/` files are `immutable` for a year, and pages made with it must keep their look). `test/look.test.mjs` holds the SHA-256 of every file of the directory and fails if one changes, appears or disappears, and `scripts/smoke` compares the deployed bytes with the repository's. A better look is a new directory (0.2.0 is one, [below](#chart-blocks-_sdkspecklook020)), with its version added to `LOOK_VERSIONS` in `packages/core/src/look.ts` (which the words agents are told name, last one first) and its files to `sdk-files.ts`; the old one stays.
- **Publishing** accepts exactly the served look files and refuses another version, file or package under `@speck/`, with the right address in the error ([the API's README](../api/README.md#publish-api)).

## Chart blocks (`/_sdk/@speck/look@0.2.0/`)

The newest look is 0.1.0's stylesheet plus chart building blocks (R-0014 section 7, T-0083), in a directory of its own with its own copies of the fonts and licences (`workers/view/assets/_sdk/@speck/look@0.2.0/`, seven files, like 0.1.0). New pages are told to link it; the words (`LOOK_WORDS` in `packages/core/src/look.ts`) name the last version in `LOOK_VERSIONS`:

```html
<link rel="stylesheet" href="/_sdk/@speck/look@0.2.0/look.css">
```

**Pages made with 0.1.0 are unaffected.** Its files are byte for byte the same, still served and still accepted by publish; a block on a 0.1.0 page does nothing and reads as a plain list. Every 0.1.0 hook (`grid`, `card`, `wide`, and a button's `quiet`, `secondary`, `destructive`) works in 0.2.0, whose stylesheet starts with 0.1.0's rules unchanged (`test/look-0.2.0.test.mjs` checks it). Revising a page keeps the look it has.

**The blocks** are CSS only (no script under `/_sdk/`), driven by `data-look` on plain HTML. A value is a number in `--value` in a `style` attribute (the policy allows `style-src 'unsafe-inline'`); `--max` on the parent is the largest value (default 100). **The number and the label are always text in the page**, so nothing depends on colour or on the stylesheet: with 0.1.0 or none, every block is a plain list. One colour for one series (`--chart-1`). `--value` and `--max` are plain numbers (no commas or units); bars and columns need `--max`. A bar or column is clamped to its box, so a missing or wrong `--max` or a too-big value never overflows or scrolls the page. The five chart colours (`--chart-1` to `--chart-5`, blue, orange, aqua, yellow, magenta, each with a light and a dark step) only in `share`, in a fixed order.

```html
<!-- stats: headline numbers. Optional small note: <dd>14 <small>3 more than 2025</small></dd> -->
<dl data-look="stats"><div><dt>Finalists</dt><dd>5</dd></div><div><dt>Video parts</dt><dd>14</dd></div></dl>

<!-- bars: compare a few things; --max is the largest value -->
<ul data-look="bars" style="--max: 18400">
  <li style="--value: 18400"><span>Sam Reyes</span> <b>18,400</b></li>
  <li style="--value: 9100"><span>Kit Tanaka</span> <b>9,100</b></li>
</ul>

<!-- share: parts of one whole, one bar in segments with a legend (up to five parts, then "Other").
     One <span> per part holding the label and the number; the swatch is drawn on the first child only,
     so a label and a number in two elements still get one swatch. -->
<ul data-look="share">
  <li style="--value: 52"><span>Street 52%</span></li>
  <li style="--value: 31"><span>Transition 31%</span></li>
  <li style="--value: 17"><span>Other 17%</span></li>
</ul>

<!-- columns: a few values over time (the words say at most 8, which fit a phone). Items as in bars, on an <ol>.
     Each column keeps room for its label and number; more than fit scroll inside their own box
     (as a wide table does) rather than run their labels together. -->
<ol data-look="columns" style="--max: 9">
  <li style="--value: 4"><span>2024</span> <b>4</b></li>
  <li style="--value: 9"><span>2025</span> <b>9</b></li>
</ol>

<!-- timeline: dated events -->
<ol data-look="timeline">
  <li><time datetime="2026-08">August 2026</time><strong>Contest win</strong><p>First place at the final.</p></li>
</ol>

<!-- line: a trend, inline SVG the page writes. x runs 0 to 100, y runs 0 (top) to 40 (bottom). The look sets the
     colour, a 2-pixel stroke that does not stretch, and the height. fill and stroke on the polyline keep it
     right with no stylesheet. -->
<figure>
  <svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Votes per week, rising">
    <polyline fill="none" stroke="currentColor" points="0,36 20,30 40,31 60,18 80,12 100,4"/>
  </svg>
  <figcaption>Votes per week: 4,000 in week 1, 36,000 in week 6.</figcaption>
</figure>
```

A single share or progress value needs no block: `<progress value="72" max="100">72%</progress>` takes the look's colours in 0.2.0 (the track is `--muted`, the fill `--chart-1`). What CSS cannot draw (a pie or donut, a scatter plot, axes, hover values) is inline SVG written by the page; there is no chart script under `/_sdk/`.

**Frozen from this merge.** `test/look-0.2.0.test.mjs` holds the SHA-256 of every file, as `test/look.test.mjs` does for 0.1.0 (neither is edited to make a change pass). **How a later version is added:** copy the newest directory to `@speck/look@<next>/`, change only the copy, add the version to `LOOK_VERSIONS` and the files to `sdk-files.ts` (the words and the publish check follow), write its frozen-manifest test, add a `look_step <next> "look <next>"` line to `scripts/smoke` with its cases in `smoke.test.mjs`, and leave every older directory and test alone.

## Logging

Both Workers log only through `packages/core/src/log.ts`. A line holds nothing but an event (`publish`, `revise`, `take_down`, `put_back`, `image`, `error`), an HTTP status and, for errors, a class naming where it was caught (`view_request`, `view_resolve`, `api_request`). `view_resolve` means the API failed to resolve a link: its `ViewResolver` passes the viewer a fixed error, never the original. A custom domain's outside calls that fail have two lines of their own, fixed words and numbers only ([the API's domain section](../api/README.md#connecting-a-domain-t-0260)).

**The control is at run time** (`packages/core/src/log-guard.ts`):

- The guard makes every `console` method inert and keeps the originals private. Its only writer checks each record against the closed sets, so direct, computed or aliased calls, other modules and dependencies are all silently dropped.
- It **must be the first import of each Worker entry**: ES modules evaluate imports depth-first, in source order, before the importing module's body, so everything else loads after `console` is already inert.
- Built-in modules load earlier still, and `node:console` copies the native functions as it loads. Each `wrangler.jsonc` therefore replaces `node:console` and `console` with `@spectral/core/inert-console` through `alias`.
- Node compatibility is on through the compatibility date, so more built-ins can print (`process.stdout`, `util.debuglog`, `fs` writes to 1 and 2, warnings). In `workerd` they go through the `console` methods the guard made inert; `test/log-guard-builtins.test.mjs` holds that path by path (T-0255).
- `scripts/deploy-guard` checks the first import, `main` and the alias. Its refusal of the word `console` (and `\u`/`\x` escapes) elsewhere in sources is only a cheap lint, which can be got round; do not rely on it.

**Not covered:** lines the platform writes itself (uncaught exceptions, and request logs or live tail, which show URLs); what is published on a `node:diagnostics_channel`, which goes to a Tail Worker without passing `console` (neither Worker has a tail consumer, and `scripts/deploy-guard` refuses one, and Logpush); code that patches `JSON.stringify` or a prototype's `toJSON`, which `workerd` uses to ship every line; and code that deliberately encodes data in valid records.

The cost: a log line does not say what went wrong. Reproduce locally to find out.

## What an artifact can and cannot do

Blocked (R-0003 §1.5 G1–G3, tested in Chromium), except for requests to `/s/` of this origin (R-0007 §5): fetch, XHR, WebSocket, EventSource, `sendBeacon`, `<a ping>`, form submission, `window.open`, `target=_blank`, frames, workers, and images (other than this origin's `/i/`), scripts or stylesheets from elsewhere; cookies and `localStorage`; any authenticated request to the API.

**Not** blocked, accepted for increment 1 (decision 7) and pinned by tests so that a change is noticed:

- **N1:** a script can navigate the page, and a meta refresh works, so anything the page holds (including what a guest types) can be sent in a URL.
- **N4:** Chromium does not recognise `webrtc 'block'` (it logs "Unrecognized Content-Security-Policy directive"), so WebRTC reaches STUN/TURN servers.

See R-0003 §1.5 for N2 and N3. The list is not exhaustive.

## Configuration

| Name | Kind | Meaning |
| --- | --- | --- |
| `API` | service binding | `spectral-api`, entrypoint `ViewResolver`. `spectral-api` must be deployed first. |
| `APP_ORIGIN` | var | The management app's origin, where `GET /` redirects: `https://app.speck.page`. Configured, never taken from the request. It must equal `spectral-api`'s `APP_ORIGIN`; `scripts/deploy-guard` fails if either differs from that literal. |
| `ASSETS` | assets binding | `assets/`, with `html_handling: "none"` and `run_worker_first: true`. Read only by `sdkFile`. |
| `VIEW_ORIGIN` | var | This Worker's `workers.dev` origin, `https://spectral-view.spectral-plane.workers.dev` ([Hosts](#hosts)). |
| `DEV_HOSTS` | var, local and tests only | Further host names treated as the viewer's own, comma-separated, at any port ([Hosts](#hosts)). Never set in `wrangler.jsonc`. |
| `ARTIFACT_ORIGIN` | var | This Worker's public origin, named in the CSP. Configured, never taken from the request: `https://speck.page`, the Custom Domain attached by hand (no `routes` in the config; [`infra/MANUAL.md`](../../infra/MANUAL.md)). It must equal `spectral-api`'s `VIEW_BASE`; `scripts/deploy-guard` and `test/origin.test.mjs` fail if they differ. |

**At the old address.** `workers_dev` stays on, so `https://spectral-view.spectral-plane.workers.dev` still answers with the same code and headers. But the CSP names only `https://speck.page/_sdk/`, so an artifact that loads the SDK by a relative path does **not** render its components there: the browser blocks the stylesheet and script, because they come from the old host (`browser-test/old-address.test.mjs`). Pages that load nothing from `/_sdk/` render normally. A link id works on both hosts, so the same artifact renders in full at `https://speck.page/a/<linkId>`. New links name `speck.page`; links issued before the switch name the old host. An absolute `https://speck.page/_sdk/…` URL loads on either host (checked in T-0022's review, not by a maintained test); publishing refuses an SDK URL that names the old host.

`preview_urls` is off. There are no D1, R2, KV or secret bindings; a test fails if one is added.

## Local loop

No Cloudflare account, login or token is needed.

```sh
npm ci --ignore-scripts
npm run check
npm test               # both Workers in local workerd over the real service binding
npm run test:browser   # Chromium against both Workers under local dev servers (downloads Chromium once)
```

To try it by hand, run `npm run dev` (API) and `npm run dev:view` (viewer) in two terminals; they find each other. Pass the viewer's local origin to both, for example `npm run dev -- --var VIEW_BASE:http://localhost:8788` and `npm run dev:view -- --port 8788 --var ARTIFACT_ORIGIN:http://localhost:8788`. The viewer answers `404` on a host that is not its own ([Hosts](#hosts)), so add `--var DEV_HOSTS:localhost,127.0.0.1` to the viewer's command (or put it in `workers/view/.dev.vars`). See [`workers/api`](../api/README.md#local-loop) for the publish key and local tables.

| Tests | What they cover |
| --- | --- |
| `test/view.test.mjs` | headers on every path and failure, routing, bindings, logs |
| `test/sdk.test.mjs` | the vendored files against the npm package, `/_sdk/` serving and routing, the pass-through, publish refusals |
| `browser-test/sdk.test.mjs` | the SDK in Chromium under the sandbox CSP, and its failure without ACAO |
| `test/look.test.mjs` | the default look: the frozen hash of every file, what it may load, contrast of its tokens, `/_sdk/@speck/look@0.1.0/` serving and media types, a page's headers unchanged |
| `test/look-0.2.0.test.mjs` | the look 0.2.0: its frozen hashes, that it holds 0.1.0's rules unchanged, what it may load, `/_sdk/@speck/look@0.2.0/` serving, and that no other route's headers change |
| `browser-test/look.test.mjs` | the look and its chart blocks in Chromium under the real headers, one stack: three pages (article, comparison, form) published over `/mcp` with only the link line (one page in each scheme: fonts load, nothing blocked, no sideways scroll; a page's own rule wins; controls, focus ring, reduced motion, a wide table); one page with every chart block written as the words give it (light and dark; the same page with the 0.1.0 line and with no stylesheet still shows every label and number); screenshots to `$LOOK_SHOTS` and `$CHARTS_SHOTS` |
| `test/robots.test.mjs` | `robots.txt`: its exact text, and under Google's matching rules preview bots reach `/a/` and `/i/` only, Google's crawlers `/` and the two icon files only, everyone else nothing |
| `test/preview.test.mjs` | The link preview: the added string (byte equality), `preview.jpg`, take-down, put-back, suspension, and the favicon |
| `test/images.test.mjs` | `/i/`: bytes, type and headers; take-down; a rollback to the Workers from before images (`test/fixtures/before-images/`) |
| `browser-test/images.test.mjs` | a PNG holding HTML runs nothing at `/i/`; a page shows its own picture; a take-down makes it a 404, also in another page, and a put-back restores it; a page still cannot load a picture from another site or read `/i/` bytes through a canvas |
| `test/sites.test.mjs` | [hosts](#hosts) and a [connected domain](#a-connected-domain): every other host `404`, the routes, headers, owner limits, the home list. The rules are in `workers/api/test/sites.test.ts` |
| `browser-test/sites.test.mjs` | a named page on a domain in Chromium, from the home list: styles, a picture, state |
| `test/security-headers.test.mjs` | the header function ignores extra arguments and reads no other global |
| `test/origin.test.mjs` | `ARTIFACT_ORIGIN` equals `VIEW_BASE` in the configs; both Workers on those values: HTTP and MCP links on `https://speck.page`, a CSP naming `https://speck.page/_sdk/` and no `workers.dev` |
| `browser-test/old-address.test.mjs` | an SDK artifact opened where the CSP names another origin (the old `workers.dev` address) loses its components; a plain page renders |
| `browser-test/isolation.test.mjs` | the blocked channels (each with a control page that proves the attempt works without the headers), G1, G2, N1, N4; `/s/` is reachable and nothing else is, and its requests carry no cookie |
| `test/state.test.mjs` | `/s/`: reading, a guest's change (when the owner allowed it, and `403 refused` when not), conflicts, limits, take-down and put-back, restricted pages, encoded paths, methods |
| `browser-test/state.test.mjs` | a page reads, changes and shows its state in Chromium; a second browser sees it; two pages at once; take-down |

## Deploy

By `.github/workflows/deploy.yml` only, after `spectral-api`, in the same step. `scripts/smoke` checks both published links (one also with a browser's navigation headers, which must get exactly the published bytes), `HEAD`, an unknown link, the exact `robots.txt` (after waiting, for at most 60 seconds, for 3 answers in a row with the new rules; only the previous rules' exact text is waited for), a preview image on its own page (`GET` and `HEAD`), one SDK file and two missing `/_sdk/` paths against the deployed viewer at `https://speck.page`, and requires every link and the CSP to name that origin. Before those checks, one readiness gate polls the plain view of one artifact until 3 answers in a row carry the new `Cache-Control`, for at most 60 seconds; it waits only for an answer that is right except that `Cache-Control` is plain `no-store`. After the gate each request is made once, so a request still answered by an old version fails the smoke, and `scripts/deploy-rollback` rolls back every Worker that changed. See [`workers/api`](../api/README.md#deploy).
