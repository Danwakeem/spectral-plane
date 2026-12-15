---
task: T-0088
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8b1f4a8306f3a4e6a9edd1d2d768b63195480270
verdict: pass-with-notes
---

## Criteria
1. **Flag on, a picture by address is stored by the base64 rules and shown in a page: pass.** `workers/api/test/image-fetch.test.ts` (HTTP and MCP) and `workers/view/browser-test/fetched-image.test.mjs` (Chromium renders it, `naturalWidth` 1, served `image/png` although the far side said `application/octet-stream`). After the fetch, the bytes go through `typedImage`, the same signature-and-size check base64 uses, then the shrinker or the 500,000-byte rule, then `store.addImage` with the same `writeGuard` (`packages/core/src/capabilities.ts`, `addImage`).
2. **Refusals, with nothing stored or counted: pass.** There are 39 refused addresses over each adapter, with an assertion that no far request was made. Redirects to each of them are covered, as are a third redirect (never requested), a missing `Location`, `Content-Length` over the cap, a streaming body over the cap, non-picture bodies, 404/500/204/empty/network failure, a slow answer and a stalled body, both fields, and neither field. My own probes are listed under Adversarial checks.
3. **Flag off: pass.** With the flag off or PostHog down, `imageUrl` gets "not available … imageBase64", no fetch is made and base64 works over both adapters (test "with the flag off or not answering"). Existing tests are not weakened. The only edits to existing tests are additions: the `ACCOUNT_LIMITS` literal gains `fetchesPerDay` (`limits.test.ts:88`), the migration list gains 0011 (`rollback.test.ts:80`), `EXPECTED_CHECKS` goes from 540 to 542 for two new deploy-guard cases, and the smoke's `posthog()` helper gains two trailing parameters with defaults. See suggestion S1: `tools/list` is not byte-identical.
4. **The 101st fetch is refused with `limit_reached`: pass.** Tested over HTTP and MCP. Failed fetches count; other accounts and yesterday's rows do not. The count is one `INSERT … SELECT … WHERE COUNT(*) < 100` (`workers/api/src/store.ts`, `countImageFetch`), so it is atomic under concurrency. It runs after the key, page and storage limits and before the fetch, is never given back, and covers both adapters and `add_preview_image` (one handler, `images.ts`). House keys are not counted, which matches the existing rule.
5. **Suites: pass.** My runs are listed below.

## Adversarial checks
**The rule the code applies** (`packages/core/src/image-address.ts:207-230`):
- The input must be a string of 1 to 2,000 characters, with no character ≤ 0x20 and no 0x7f.
- It is then parsed with WHATWG `new URL`. After parsing: `https:` only; `port === ""`, so an explicit `:443` is normalised away and accepted, which is correct; no username or password.
- The lower-cased hostname must have 2 to 127 labels, all LDH, and the last label must start with a letter.
- The hostname must not be at or under `speck.page`, `workers.dev`, or the hosts of `VIEW_BASE` and `APP_ORIGIN`.
- It must not be at or under `localhost`, `local`, `internal`, `lan` or `home.arpa`.

**The rule is sound.** WHATWG parsing applies IDNA mapping, percent-decoding and IPv4 canonicalisation before the check. Whenever the last label is numeric (decimal, `0x…` or octal), the parser turns the host into dotted decimal, which fails "last label starts with a letter". Bracketed IPv6 fails LDH. A trailing dot leaves an empty label, which fails LDH.

Probed with `node --experimental-strip-types` against `imageAddress` (script in `$TMPDIR/spectral-plane/T-0088/probe.mts`):
- **Refused:** `0x7f.1`, `0x7f.0x0.0x0.0x1`, `1.2.3.4a`, `0`, `127.0.0.1.`, `[::ffff:127.0.0.1]`, `[fe80::1%25eth0]`, `speck。page`, full-width `ｓｐｅｃｋ.page`, `speck%2epage`, `speck.page` with a soft hyphen or a zero-width space, `https:\\speck.page`, `https:/speck.page`, `https:speck.page`, `SPECK.page`, `www.`/`api.speck.page`, `foo.workers.dev.`, `metadata.google.internal.`, `instance-data.ec2.internal`, `example.123`, `a@speck.page`, `speck.page..`.
- **Let through, correctly:** the Cyrillic look-alike `spеck.page`, which becomes `xn--spck-w4d.page` (someone else's host, not ours), `example.com:0443`, `https://@example.com`, `ex%61mple.com`, and `example.com\@speck.page`, which parses to host `example.com`. The parsed `URL` is what gets fetched, so no parser differential is possible.
- **Let through, by design:** public names that resolve to private addresses (`127.0.0.1.nip.io`, `localtest.me`), `foo.corp`, `localhost.localdomain`. These rely on the platform; see below.

**Redirects** (`workers/api/src/fetch-image.ts`): every request uses `redirect: "manual"`. A 301/302/303/307/308 cancels the body. `Location` is resolved against the current URL and passed to the core's `imageAddress`, and only the URL the core returns is requested. A redirect when `redirects >= 2` is refused before anything is requested, so the third target is never asked. A loop is cut the same way. Relative, protocol-relative, credentialed, ported, `http:`, IP and own-host targets are all decided by the same rule. Other 3xx codes (300, 304) fall to "not ok" and give `unreachable`.

**Bounds:**
- A `Content-Length` over 3,000,000 is refused without reading. A non-numeric `Content-Length` gives `NaN`, which falls through to the streaming cap.
- The streaming cap counts the bytes that `fetch` delivers, which are already decompressed, so a gzip/brotli bomb is cut at 3,000,000 decompressed bytes. Compression cannot get past the cap.
- One `AbortSignal.timeout` is shared by every hop and by the body read.
- There is at most one fetch chain per call, so at most 3 subrequests, plus PostHog, D1 and R2: far below the Free plan's 50.
- The CPU cost is below that of the existing 4 MB base64 decode.

**What leaves with the request:** only `User-Agent: image-fetch/1.0` and `Accept`, with method `GET` and no body. This is asserted in the tests and confirmed by reading the code: no caller header is copied.

**Errors and logs:**
- Errors come from a closed set. "Refused redirect", "non-2xx" and "network" share one text. Too large, too slow and not-a-picture each have their own.
- Nothing echoes the address (asserted). Nothing is logged.
- Migration 0011 is add-only and holds `id`, `owner` and `created_at`.

**Authorization and take-down:** `principal` and `actableState` run before any fetch, exactly as in `addImage`.

**Untouched:** nothing changed under `.github/`, `.tf`, `workers/view/src`, the governance files, `app.ts`, `providers.ts` or `github.ts`. No `setTimeout`, `setInterval` or `console.` was added to product code.

**Deploy guard:** it now requires `global_fetch_strictly_public` in `workers/api/wrangler.jsonc`. There are two cases, an empty list and a missing key; 542 pass.

**Smoke:**
- **Flag off:** the step prints "not checked" and cannot fail. It fails only with `SMOKE_EXPECT_IMAGE_FETCH=1`, which `.github/` does not set.
- **Flag on:** a far-side failure (5xx, `none`, or any other 4xx) is "not judged". What is judged:
  - the 201 shape, and `/i/` serving `image/png|jpeg` with the header set;
  - four refusals that are decided in our own code before any fetch (`127.0.0.1`, `2130706433`, `169.254.169.254`, and `http:`).
- **The far host:** I checked `https://www.gstatic.com/webp/gallery/1.jpg` from this machine, not from the Worker, with the smoke's own headers. It answered `HTTP/2 200`, `content-type: image/jpeg`, `content-length: 44891`. Depending on it is reasonable, because its failure never fails a deploy.

## Names that resolve to private addresses (my judgement)
**Read:**
- Cloudflare's compatibility-flags page says only that `global_fetch_strictly_public` routes `fetch()` "as if made on the public Internet", so requests to our own zone go through the front door. It says nothing about private addresses.
- The errors page lists 1024, "Worker cannot make a subrequest to a Cloudflare-owned IP address".
- Workers VPC docs: private IPs are reached through a `vpc_networks` binding (`env.MESH.fetch("http://10.0.1.50…")`).
- **Cloudflare's own post-mortem**, https://blog.cloudflare.com/cloudflare-handling-bug-interpreting-ipv4-mapped-ipv6-addresses, says the Workers subrequest proxy checks the resolved address against deny lists that "contain localhost IPs and private IPs". A 2022 bug let an AAAA record of `::ffff:127.0.0.1` bypass the IPv4 list and reach loopback ports on Cloudflare's own server. It was fixed by checking "the deny list of the parsed address", hot-fixed within hours and merged 2022-11-29.

**Judgement:** this is written evidence, even if it is a blog and not a reference page, that the platform resolves the name at request time and refuses loopback and private destinations itself. That also covers DNS rebinding, because the check is on the address actually connected to. Our Worker has no VPC or Tunnel binding, so there is no private network of ours to reach. **The inference is sound enough to turn the flag on at this stage.**

**Residual risk:** a regression of Cloudflare's deny list, as in 2022. That would expose Cloudflare's own internal services, not ours. Even then the attacker gets back only bytes that start with a PNG or JPEG signature, plus a closed-set error, on port 443 with GET only. That makes it a near-blind SSRF whose impact is on Cloudflare, not on our data or keys.

**Second residual:** at 100 GETs a day per account to public https hosts from Cloudflare IPs, the feature is a small fetch proxy. Only the founder issues accounts.

**What would settle it on production:** with the flag on for `e2e` only, `add_image` with `https://localtest.me/a.png`, `https://127.0.0.1.nip.io/a.png`, `https://10.0.0.1.nip.io/a.png` and `https://169.254.169.254.nip.io/a.png` must each give "could not be fetched". This is weak on its own: no PNG is served there, so the same answer would come back if the platform did connect.

The decisive test is to point a name we control at a private address (for example a DNS-only `A` record of a throwaway name to `127.0.0.1`), behind which nothing could produce a PNG anyway. The test then reads the raw platform answer (`error code: 1003/1024`, or a connect failure) from a one-off probe Worker or `wrangler dev --remote`, not from this Worker. That probe creates a resource, so it needs the founder's go-ahead (AP-025).

## Alignment
Fits INIT-003 and R-0014 §5 / §8 task 4 and correction 6:
- the rules are in the core and applied by the core on every hop (AP-009);
- a new port mirrors `ImageShrinker` (AP-003);
- the flag is off and fails closed;
- no resource and no charge (AP-025).

The worker raised the private-address stopping condition openly, did not paper over it, and left the decision to the executive. That is the right call.

## Blocking issues
None.

## Suggestions
- **S1.** With the flag off, `tools/list` is not byte-identical, although `README.md` ("nothing else changes") implies it is. `z.looseObject` adds `"additionalProperties":{}` to `add_image`'s and `add_preview_image`'s `inputSchema`. This was reproduced with the project's zod via `~standard.jsonSchema.input` (`$TMPDIR/spectral-plane/T-0088/schema.mjs`). It means the same as an absent key, and the other tools are unchanged, so it is not a behaviour change. Either say so in the README or emit the loose object only when the flag is on.
- **S2.** With the flag off, two small changes reach the base64 path. A call with neither field now says "give exactly one of imageBase64 … or imageUrl", which names a feature that is off. A call with both fields is refused where `imageUrl` used to be ignored (HTTP) or stripped (MCP). No real client sends `imageUrl` today, but with the flag off the first message could keep the old wording.
- **S3.** The smoke could print, not judge, the answer for `https://localtest.me/a.png` once the flag is on. That gives a standing production signal for the private-name case.
- **S4.** The stalled-body test proves the abort only with a mock body that listens to the signal. That `AbortSignal.timeout` on `fetch` errors a real response body in production workerd is inferred (`flags.ts` relies on the same). The smoke's "took N s" style could record a slow far host once.
- **S5.** `fetched-image.test.mjs` adds the picture to one page and shows it from another. That is fine for rendering, but it differs from the advice "add each picture to the page that shows it".

## Before the flag goes on
1. **The executive accepts the private-address position above, or runs the decisive probe.** The position rests on Cloudflare's 2022 post-mortem, which states that the proxy keeps deny lists of localhost and private IPs, and on the absence of a VPC or Tunnel binding. The probe needs the founder's go-ahead.
2. Turn the flag on for `e2e`/agent keys first. Run `SMOKE_EXPECT_IMAGE_FETCH=1 scripts/smoke` and check for `smoke: ok: image: by address: fetched …` and `… an IP number and http are refused`.
3. Try `localtest.me` / `*.nip.io` addresses once by hand (S3) and confirm "could not be fetched".
4. Keep `global_fetch_strictly_public` (the deploy guard enforces it) and add no `vpc_networks` or Tunnel binding to `spectral-api` while this flag is on. If one is ever added, revisit this review.
5. The founder's ChatGPT test, as the contract says, recorded in the result.

## What I ran (worktree at 8b1f4a8)
- `npx tsc --noEmit -p .`: exit 0
- `npx vitest run --project workers`: Test Files 27 passed (27), Tests 995 passed (995)
- `npx vitest run --project view`: Test Files 13 passed (13), Tests 414 passed (414)
- `npx vitest run --project smoke`: Test Files 1 passed (1), Tests 114 passed (114)
- `npx vitest run --config vitest.browser.config.ts`: Test Files 16 passed (16), Tests 132 passed (132)
- `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`; `bash scripts/deploy-guard.test.sh`: `542 passed, 0 failed`
- `shellcheck scripts/*`: exit 0, no output; `scripts/work-check lint`: `84 task(s) ok`

**Not verified:**
- production behaviour of the Worker's `fetch` toward private-resolving names, and of the abort on a real body;
- Cloudflare reference documentation stating the deny list (only the blog states it);
- ChatGPT's `download_url`.
