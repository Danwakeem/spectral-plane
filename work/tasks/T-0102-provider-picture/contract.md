---
id: T-0102
title: Your picture from GitHub or Google, on the Account page and in the chat view
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
R-0017 §12 task 3, founder decisions U5 a and U6 a ("All recommended", 2026-12-15, FDN-059): a person can press "Use the picture from GitHub" (or Google) on the Account page; it shows there and beside their comments in the chat view. U6 a: the founder accepted adding `img-src 'self'` to `app.speck.page`'s Content-Security-Policy for this.

Read R-0017 §2.1 (picture columns), §2.5, §3 (all), §5.2, §7, §8, §9 and §12 task 3; then `workers/api/src/github.ts`, `google.ts`, `account.ts`, `app.ts` (the policy at its header set), the by-address picture fetch from T-0088 (its host checks and limits), `workers/api/src/store.ts` (R2), `mcp.ts` (`preview_page`), `page-preview.html`, and T-0100's profile code.

## Scope
- **Migration** `0017_profile_picture.sql` (add-only): the picture columns of R-0017 §2.1 on `accounts`, and `identities.picture_url`.
- **Sign-in** keeps the provider's picture address on the identity (never shown, never returned to agents).
- **Core:** `setPictureFromProvider`, `removePicture`, `readPicture`; session-only, like `setDisplayName`: no key or grant can call them through any adapter.
- **The fetch:** only to the provider's own picture hosts (a closed list in code, https only, no redirects to other hosts), asked for at 96 px; PNG or JPEG only, decided from the bytes; at most 16 KB and 256 px a side; anything else is refused with words. SVG, GIF and animated PNG are refused. Stored in R2 under `profiles/`. Cost stays $0: no new product, no `spectral-image-shrink`.
- **Account page:** the "Your profile" card gains the picture (or the initials mark), "Use the picture from GitHub/Google" for each connected way that has one, and "Remove picture" (deletes the R2 object). Routes per R-0017 §2.4, with the page's existing session, csrf and Origin checks.
- **Serving in the app:** a route on `app.speck.page` that serves only the signed-in person's own picture, with the stored type, `nosniff`, no caching by shared caches; any other session, or none, gets the unknown-route answer. `img-src 'self'` is added to the app's policy and nothing else in it changes. The picture is never served on `speck.page`.
- **Chat view:** `preview_page`'s answer gains `people`: for each distinct person author of the page's comments (at most 20), an opaque key, the display name and the picture as a `data:` address (at most 16 KB of image). `list_comments` gains `author.key` (an HMAC of the account id per page; never the account id) so the view can match; agents never receive a picture or its address. The view shows the picture with an `<img>` whose `error` event falls back to the initials mark. If the view's frame policy needs `data:` in `img-src` for the interface document, say exactly what changes and why; do not widen the policy of the page's own frame.
- **Flag:** `spectral-profiles`, failing closed; off, none of this is visible and answers are as today.
- Tests per R-0017 §12 task 3's acceptance; a smoke step with passing and failing case; README; founder steps in this task's folder (press "Use the picture from GitHub", see it on the Account page and in the Claude phone app's chat view).
- **T-0101 (save_comment) is changing `mcp.ts`, `capabilities.ts` (comments) and `page-preview.html` in parallel**, and takes migration 0016. Keep changes to shared files small and local.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: uploading a picture (task 4); `save_comment`; the comments page on app.speck.page; authors on published pages (never, U10); governance files.

## Threat model
- **The fetch is a server-side request.** It goes only to the closed list of provider hosts, with the limits above, a deadline (`AbortSignal.timeout` is allowed on an outbound fetch), and no following of redirects off the list. No VPC or Tunnel binding exists on `spectral-api`; say so in the result.
- **The picture is untrusted bytes.** Type from the bytes, not the header; served with its stored type and `nosniff`; only PNG and JPEG; never inline in HTML except as a `data:` image address in the chat view built from the stored type and base64 of the stored bytes.
- **The app's policy is relaxed by exactly `img-src 'self'`.** Show the before and after policy in the result. Nothing on the app's origin serves user-chosen content as an image except this route.
- **The third boundary:** the public viewer's routes, headers and tests are untouched.
- **Agents** never get the picture, its address, the provider or its subject. No timers in product code (FDN-027). No new charge or cloud resource (AP-025): if R2 or anything else would need one, stop and report.

## Acceptance criteria
1. Signed in with the flag on, pressing "Use the picture from GitHub" stores and shows the picture on the Account page; "Remove picture" deletes it from R2 and the initials mark returns.
2. An SVG, a GIF, an animated PNG, 17 KB and 257 px are each refused with words; a host off the list is never fetched.
3. The app's picture route answers only its owner's session; the app's policy differs from main by `img-src 'self'` only.
4. In the chat view with requests to our origin blocked (T-0096's test shape) the picture shows from `data:`; with that blocked too, the initials mark shows. Agents' tool answers carry no picture.
5. A key or grant cannot set or remove a picture through HTTP or MCP. Flag off: as today. The viewer's tests pass untouched.
6. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened; README and founder steps accurate. After merge: the deploy's smoke passes and the founder sees their picture in the app and in a real chat app.

## Budget / stopping condition
About 180 tool steps. Stop and report rather than widen if the picture cannot reach the chat view without loosening the page frame's own policy, if the fetch cannot be kept to a closed host list, or if anything would cost money.
Review rounds: 2
