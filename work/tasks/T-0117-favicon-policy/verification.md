---
task: T-0117
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: dd418713bcb34fbb4658f1bd56065ba26374dd1c
verdict: pass-with-notes
---

# T-0117 verification

Round 1. HEAD bb978aa is one commit on origin/main (1180e08). The risk is `boundary`, so I probed it adversarially. I read the contract, then `result.md`, then the whole diff. I ran every suite myself in this worktree. I compared real answers from this tree and from origin/main, and I wrote my own hostile page. I made product edits only in scratch clones under `$TMPDIR/spectral-plane/T-0117-review/`, never in the worktree. Nothing blocks. The notes below are suggestions.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npm run build:app` | built |
| `npm run check` | clean |
| `npm run lint:react` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 560 passed, 0 failed |
| `scripts/work-check lint` | 111 tasks ok |
| `npx vitest run --project view` | 15 files, 432 passed |
| `npx vitest run --project smoke` | full run, alone: 179 passed, 0 failed, 0 timeouts (441 s) |
| `npx vitest run --project workers` | 40 files, 1187 passed |
| `npm run test:browser` | 25 files, 281 passed, 3 skipped |

`result.md` gives different counts ("29 files, 297 passed" for the browser tests, "172" for smoke). This tree has 25 browser test files. The counts in `result.md` are wrong, but nothing in the work depends on them.

## 2. Acceptance criteria

1. **The planet loads in a browser.** I reproduced this myself in full Chrome 1243, headed under Xvfb, with a fresh profile. A recording proxy sat in front of the local viewer, and the policy named the proxy's origin. With origin/main, the browser asked only for `GET /a/<link>`. With this head, it asked for `GET /a/<link>` and then `GET /favicon.ico`, which answered 200. `browser-test/favicon-policy.test.mjs` passes: a page loads both icons as images with no violation. **Pass.**
2. **The page policy differs by exactly the two addresses, and only on live pages.** I recorded 38 answers from each tree and diffed them (status, every header except the transport ones, and the body). Only these answers differ, and only in `content-security-policy`:
   - live page GET
   - live page HEAD
   - live page with `?x=1`
   - the same live page requested with spoofed `X-Forwarded-Host` and `Forwarded` headers

   Each of them gains exactly ` <O>/favicon.ico <O>/favicon.svg` after `<O>/i/`. These answers are identical to origin/main:
   - unknown link, GET and HEAD
   - taken-down page, GET and HEAD
   - suspended owner's page, GET and HEAD
   - `/a/<id>/`, `/a/<ID uppercased>`, `/a/`
   - POST `/a/<id>` (405), DELETE `/` (405)
   - `preview.jpg`: live (GET and HEAD) and taken down
   - `/i/`: live (GET and HEAD), taken down and unknown
   - `/s/`: GET, POST, PUT (405) and taken down
   - both favicons, GET and HEAD, and `/favicon.ico/`
   - `robots.txt` and `/`
   - 500s at `/a/`, `/i/` and `/s/` (I forced them with a throwing API)

   Two other differences have nothing to do with this change. The `/s/` body differs only by its timestamp. The SDK file's `etag` comes from miniflare and depends on the directory, not the code; the asset files are identical, and SDK answers return before the changed code runs. **Pass.**
3. **No other path or site loads.** I tested 32 addresses in headless Chromium with my own page:
   - **Load:** `/favicon.ico`, `/favicon.svg`, the same with `?x` or `#f`, `/a/../favicon.ico` and `/./favicon.svg`. URL parsing turns the last two into the same two paths.
   - **Blocked by `img-src`, with no request reaching the viewer or the other site:**
     - case and suffix variants: `/FAVICON.ICO`, `/Favicon.svg`, `/favicon.icox`, `/favicon.ic`, `/favicon.svgz`
     - sub-paths and separators: `/favicon.ico/`, `/favicon.ico/x`, `/favicon.ico;x`
     - encoded traversal: `/favicon.ico%2F..%2Fa%2F<id>`, `/favicon.ico/..%2Fa%2F<id>`
     - other paths of this origin: `/a/<id>`, `/a/<id>/preview.jpg`, `/s/<id>`, `/robots.txt`, `/`
     - other origins: another host name (`localhost`), another port, `https:` on the same host and port, a third-party server, and a URL on that server that redirects to `/favicon.ico`
   - **Allowed by CSP but 404:** `/%66avicon.ico` and `/favicon%2Eico`. CSP percent-decodes paths before matching, but the viewer compares the raw pathname, so it answers 404.
   - **Other resource types:** `fetch`, `<script>`, a stylesheet, `<iframe>` and `<object>` of an icon are each refused by their own directive.
   - A loaded icon taints a canvas, so the page cannot read its pixels.

   The viewer never redirects these paths. **Pass.**
4. **Take-down is unchanged.** A taken-down page's GET and HEAD, its `preview.jpg`, its `/i/` and its `/s/` are byte-for-byte as on origin/main, and as an unknown link. The page variant is gated on `status === 200`. Removing that gate fails 21 view tests, including every take-down and suspension test. **Pass.**
5. **The commands pass.** All of them pass (section 1). **Pass.**
6. **The founder step.** `result.md` ends with the step: open a page in a private window and see the planet in the tab. **Pass.**

## 3. Where the origin comes from

The sources are built from `env.ARTIFACT_ORIGIN` only (`workers/view/src/security-headers.ts`, the same path as `/_sdk/`, `/i/` and `/s/`). That variable is pinned to `https://speck.page` by `scripts/deploy-guard` (`check_artifact_origin`). Nothing is read from the request except its pathname, which picks between the two policies. A spoofed Host or forwarded header gave the same policy (section 2). On the old `workers.dev` host the policy still names `https://speck.page`, so there the icon is cross-origin and refused. That is harmless: the host serves the same pages, just without a tab icon.

## 4. What a hostile page gains

It can load two fixed public files as images. The bytes are the same for everyone, and the page cannot read them back (the canvas is tainted). The one new signal is cache timing. The icons are `public, max-age=86400`, so a page can time a load to guess whether this browser fetched the icon in the last day. That means "this browser opened a speck.page page recently". The page itself is on speck.page, and the browser fetches the icon for its own tab at the same moment, so the signal is about nothing beyond the visit itself. `/i/` stays `no-store`, so pictures give no such signal. I see nothing that tells anything about another page or a person.

## 5. `scripts/smoke` and its readiness gate

I read the gate line by line against deploy order. `deploy.yml` deploys the API, then the viewer, then runs smoke. `deploy-rollback` does not run smoke again.

- **Cannot wait forever.** `gate_start` and `gate_limit` bound the gate by the 60 s stale budget, as before.
- **Waits for the right previous answer.** The previous production viewer (origin/main) sends exactly `security_headers` on a page, with the plain policy and `no-store, no-transform`. `previous_version` matches it, so the gate keeps waiting. Dropping the old "plain `no-store`" stale answer is right: production has sent `no-transform` since well before this change, so no live viewer sends that answer.
- **Accepts only the new page set.** Any other answer must match `page_security_headers` exactly, or the gate fails at once.
- **Passing too early** is the same as before: three new answers in a row, then nothing waits. That is a T-0026 property, not a new one.
- **Every expectation matches the real viewer in this tree:**
  - live page answers (`judge_artifact`, view HEAD, the gate) expect the page set;
  - unknown link, take-down, preview, image, favicon, robots and state answers expect the plain set.

  The harness runs `scripts/smoke` against both Workers from this tree and prints `smoke: PASS`. The new failing cases catch:
  - a prefix source on a page;
  - a favicon answer carrying the page policy;
  - a page without `/i/`;
  - a viewer that never serves the page policy.

## 6. `scripts/deploy-guard`

The header-module closure check (`check_header_closure`) still covers both functions, because both live in `security-headers.ts` and import only `header-constants.ts`. The guard never pinned the policy's contents, and it still does not: a `'self'` mutation passes the guard and is caught by the tests instead (section 7). See suggestion 2.

## 7. The tests bite (mutations in a scratch clone, then restored)

| Mutation | Result |
| --- | --- |
| `'self'` added to the page's `img-src` | 8 view tests fail, 2 of 3 browser tests fail |
| favicon source widened to `<origin>/` (a prefix) | 9 view tests fail, 2 of 3 browser tests fail |
| page variant on any `/a/<id>` answer, whatever its status (404s included) | 21 view tests fail (take-down, suspension, 404, 405) |
| page variant on every answer | 20 view tests fail |

## Round 2 (rebased onto T-0116)

Main gained T-0116 (#160, 327839f) after round 1. The change is now the single commit dd41871 on 327839f (branch `t-0117-main`).

- **It is the same change I reviewed.** `git diff 1180e08 bb978aa | git patch-id` and `git diff origin/main HEAD | git patch-id` both give `b4c4253d59fc59bc8cc7ace6ba2442fac59e539b`, over the same 14 files (+308/-34).
- **The two changes don't touch the same files.** T-0116 changes `workers/api/src/page-preview.html`, `workers/api/README.md`, two browser-test files and its own task folder. T-0117 changes none of those.
- **What I ran on dd41871**, after `npm run build:app` (built):

| Command | Result |
| --- | --- |
| `npx vitest run --project view` | 15 files, 432 passed |
| `npx vitest run --project smoke` | 179 passed, 0 failed, alone |
| `npm run test:browser` | 25 files, 289 passed, 3 skipped (T-0116 added browser tests) |

The two changes work together. The verdict is unchanged, and so are the suggestions below.

## Blocking findings

None.

## Suggestions (non-blocking)

1. **Reverting this change needs care in the smoke gate.** If T-0117 is ever reverted, the reverted `scripts/smoke` will see the T-0117 viewer as "anything else" while Cloudflare's edge switches over, so its gate fails at once and the deploy is rolled back to the T-0117 viewer. A revert should keep `page_security_headers` as an accepted previous answer in the gate for one deploy. Every header change in the gate's history has this one-way property; worth one sentence in `result.md` or the gate's comment.
2. **The guard does not police the new function's definition.** `check_header_use` (`scripts/deploy-guard:505-517`) makes any file that names `withSecurityHeaders` import it from the header module. It says nothing about `withPageSecurityHeaders`. In a scratch clone, I defined a local `withPageSecurityHeaders` in `index.ts` that set `img-src *`, and the guard said ok (the view tests would catch it). Adding the name to `check_header_use` would keep the guard's intent: no header function is defined anywhere unchecked. This is tooling hardening, so it does not block.
3. **Fix the counts in `result.md`.** The browser tests are 25 files, 281 passed and 3 skipped; the smoke harness is 179 tests.
4. **Fix one smoke error message.** The `image: the page that shows it` check now greps for the full page `img-src`, but its message still says "does not name the /i/ source". It could say "the page's img-src differs".
