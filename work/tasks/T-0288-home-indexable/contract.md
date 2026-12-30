---
id: T-0288
title: "The home address and the two icon files of speck.page no longer say 'do not index'"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: boundary
---

# T-0288: three addresses of speck.page without `noindex`

## Objective

After T-0285 Google's crawlers may fetch `/`, `/favicon.ico` and `/favicon.svg` on `speck.page`. On 2026-12-30 the founder asked Search Console to index `https://speck.page/`; it answered "Crawl allowed? Yes. Page fetch: Successful. Indexing allowed? No: 'noindex' detected in 'X-Robots-Tag' http header". Google ties a site's icon to its home page being indexable, and Claude's connector tile is said to come from Google's icon service for `speck.page`.

Founder decision (FDN-128, 2026-12-30): "Go ahead and drop the do not index header" on the home address and the two icon files of `speck.page`.

## Scope

- `workers/view/src/index.ts`: on the viewer's own host (`speck.page`, and its `workers.dev` host if it is treated the same today), the responses for exactly `GET`/`HEAD` `/` (the redirect to the app), `/favicon.ico` and `/favicon.svg` are sent without the `X-Robots-Tag` header. Every other header of those three responses, and their status and body, stay as they are.
- Every other response of the viewer keeps `X-Robots-Tag: noindex, nofollow` exactly as today: published pages, pictures, previews, state, SDK files, `robots.txt`, not-found answers, errors, and any other path, including `/` with a query string if that is answered differently today (say what happens), and everything on a connected domain (FDN-106: nothing there changes, including its home page and icon files).
- Tests in `workers/view/test/`: the three addresses carry no `X-Robots-Tag`; every other path family still carries it; a connected domain's `/`, `/favicon.ico` and `/favicon.svg` still carry it.
- `scripts/smoke`: if it checks this header on any of the three addresses, update it with its test; if it checks it elsewhere, leave it.
- Docs: `workers/view/README.md` (and any place that says every response carries the header).

## Threat model

The boundary is what the public viewer serves and tells search engines. What could go wrong:

- The header is dropped more widely than meant (a shared helper, a default, a path prefix), so a published page, picture or preview becomes indexable. That would put pages shared only by link into search results. Guard: the header is removed by exact path on the exact responses, not by loosening a default; a test walks every path family the viewer serves on its own host and on a connected domain and asserts the header, so a new path family without it fails.
- A connected domain's home page or icons become indexable (FDN-106 says nothing there is for search engines). Guard: tests on a connected-domain host.
- A not-found or error answer on the three paths, or a different method, loses the header. Guard: only the successful answers named above change; tests for `POST /`, `/favicon.ico/`, `/favicon.icon`, `/?x=1`.
- What becomes visible: the home address answers a redirect to the app, whose home page is already indexable; the icon files are the public logo. Nothing else.

## Acceptance criteria

1. On the viewer's own host, `/`, `/favicon.ico` and `/favicon.svg` answer as before but without `X-Robots-Tag`.
2. Every other response on that host, and every response on a connected domain, still carries `X-Robots-Tag: noindex, nofollow`; shown by tests over every path family.
3. `npm run check`, `scripts/deploy-guard`, the view, workers and smoke projects pass.

## Budget / stopping condition

If the header cannot be removed from these three responses without changing how it is set for others, stop and report the design before changing it.

Review rounds: 0
