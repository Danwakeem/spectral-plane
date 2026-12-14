---
task: T-0082
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 34443a5fd04d75ee9bdc06a34c2a4d629cef78a6
verdict: pass-with-notes
---

## Criteria

1. **First screen: A, B, the charge with its source, the decisions. Met.** R-0014 opens with "The answer in short" (A, B), "New charge: none" quoting `developers.cloudflare.com/images/pricing` with the AP-025 caveat, and the V1 to V5 table with one recommendation each and a one-line reply.
2. **The exact policy change and what it opens for the three boundaries, against the code. Met.** §2 gives the before/after `img-src` line and the `{images}` placeholder filled in `withSecurityHeaders`, the same mechanism as `{sdk}` and `{state}` (`workers/view/src/header-constants.ts`, `security-headers.ts`). I checked each claim about the code (see Adversarial checks). The claims hold.
3. **B: HTML for each block, and what was and was not tried. Met.** §7 has six snippets. §9 and `experiment/` (`page.html`, `charts-draft.css`, `results.txt`, three PNGs, `shoot.cjs`) record what was tried. §9 also lists what was not tried: the real headers, Safari and Firefox, a screen reader, and print. I looked at all three screenshots. The blocks read well in light at 360 px and in dark at 1,280 px. With no stylesheet every label and number is still readable as a plain list. I re-ran the draft CSS in Chromium (Playwright, `file://`) and found one mismatch between the MCP words and the tested HTML (Corrections, item 1).
4. **Ordered build tasks with criteria and founder steps; lint; scope. Met.** §8 has four ordered tasks plus a "later" list. Each has 3 to 5 observable criteria and its founder steps, and each is marked `risk: boundary`. `scripts/work-check lint` gave `work-check: 79 task(s) ok`, rc=0. `git diff --stat origin/main...HEAD` changes only `docs/research/R-0014-visuals-in-pages.md` and `work/tasks/T-0082-visuals-design/**`. HEAD is `34443a5…`, as expected. The report is 235 lines, under the 250 budget.

## Adversarial checks

**Claims about our code**
- *`/i/` reads check the page's state on every request.* True. `workers/api/src/store.ts:446-459` `readImage` serves an image only if `EXISTS (… links … revoked_at IS NULL)` and `NOT suspended(i.artifact_id)`. `suspended` (`store.ts:21`) joins the owning account's `suspended_at`. **A suspended account's pictures stop too.** `takeDown` (`store.ts:478-497`) revokes every link of the artifact, so the picture is a 404 on the next request. Put-back (`store.ts:694`) clears `revoked_at`. Every viewer answer gets `Cache-Control: no-store, no-transform` (`SECURITY_HEADERS`). The viewer Worker has `"observability": { "enabled": false }` and logs only `logEvent("error", …)` (`workers/view/src/index.ts:162`).
- *"Take-down already covers pictures exactly."* True for take-down, put-back, suspension and the founder's take-down, all of which act on the picture's own page. Two limits are not new, but the report states the first only partly and the second not at all: (a) a picture shown inside **another** page stays served when that other page is taken down, because it follows the page it was added to, not the page that shows it; (b) revising a page to remove an `<img>` does not remove the picture, which stays served at `/i/` while the page is live, and no capability deletes a single image. Neither opens a boundary (take-down of the owning page still removes it everywhere), but a person who asks for a photo to come down will expect (b) to work (Corrections, item 4).
- *Who may add an image.* `addPreviewImage` (`packages/core/src/capabilities.ts:846-869`) needs `ctx.principal` and `actableState` (owner or founder). The image id comes from `newLinkId()` and only its hash is stored. Correct as stated.
- *Limits.* `ACCOUNT_LIMITS` (`capabilities.ts:306`): 100 MB storage, 200 pages, 200 writes a day. Image adds pass `newVersion: false`, so the writes count does not apply to them, as §4 says. Today's `MAX_IMAGE_BYTES = 500_000` and its base64 bound match the report.
- *Body size for 3,000,000 bytes as base64.* 4,000,000 characters fits under `MAX_BODY_BYTES = 6 MiB + 64 KiB` (`workers/api/src/context.ts:8`; MCP `maxRequestBodySize` uses it). Cloudflare's limit for a Free zone is 100 MB [read: workers/platform/limits, 2026-12-14]. Plausible. CPU is the real risk on Workers Free (10 ms [read: same page]): JSON parse of a ~4 MB body, `fromBase64`, and SHA-256 over 3 MB of input and over the result. The report marks this [inferred, to confirm]. Task 3's production criterion (a 2.5 MB upload) would catch a CPU failure, but the contract should state what to do if it does (Corrections, item 3).

**The policy change (`img-src … <ARTIFACT_ORIGIN>/i/`), on paper, from a sandboxed page (null origin, scripts allowed, `connect-src` only `/s/`)**
- *Send data out with `<img src="/i/<data>">`.* The request reaches only our viewer. It carries no credentials, the page sends `no-referrer`, the viewer has logging off and records nothing about the path, and the regex `^/i/([^/]+)$` sends any other path to a fixed 404. No one but us receives it. This is not a new way out: navigation (N1) and `connect-src /s/` (a page can already write to the state of a page the attacker owns) already exist. The report names N1 but not `/s/`; that changes nothing.
- *Learn whether another page or image exists.* `onload`/`onerror` and timing (the R2 read happens only when a row exists) tell a page whether an `/i/` id it **already holds** is live. Anyone holding the id can already learn that outside the sandbox. Ids are random and only their hashes are stored. Page link ids (`/a/`) live in another table, so `/i/<pageLinkId>` is always 404 and reveals nothing about pages. Not new; the report says so honestly.
- *Show another account's pictures.* Yes, given the address. Today any website can do the same, because `/i/` has no CORP header. The report says this plainly ("the address is the permission").
- *Reach a taken-down page's pictures.* No. `readImage` checks on every request and the answer is `no-store`. A different encoding such as `/i/..%2Fa%2Fx` still matches the `/i/` regex and resolves to null, and an HTML body would not decode as an image anyway. `sdkFile` matches exact listed paths only, so it never touches `/i/`.
- *Read the bytes.* `/i/` answers carry no `Access-Control-Allow-Origin` (only `STATE_ANSWER_HEADERS` on `/s/` add it), so a canvas that draws one is tainted. The report marks this [inferred] and puts it into task 2's criteria. Good.
- *"Any site" stays out.* V1(c) is listed and marked "Never", with reasons: reader tracking, a quiet way to send data out, and broken pages.
- Conclusion: if built as written, the change opens none of the three boundaries.

**Cloudflare Images (spot-checked, fetched 2026-12-14, treated as data)**
- `images/pricing`: "request up to 5,000 unique transformations each month for free"; "New transformations will return a `9422` error"; "You will not be charged for exceeding the limits in the Free plan"; `.info()` not billed; $0.50 per 1,000 on paid; $5 per 100,000 stored, $1 per 100,000 delivered. **Matches R-0014.**
- `images/transform-images/bindings`: "Calls to the Images binding are billed as unique transformations"; input "up to 20 MB"; a low-fidelity local simulator. **Matches.** Neither page says whether a Free account can use the binding without a dashboard step, or whether metadata is stripped. R-0014 §10 lists both as unread, and task 3's founder step and GPS criterion cover them. One small inference is not marked: that the free-plan 9422 refusal applies to **binding** calls exactly as to URL transformations. The pricing page says it of transformations in general.
- "No new charge" is supported by what was read, and AP-025 confirmation is stated twice (first screen, task 3's founder step). The fallback when the allowance runs out is explicit (§3 rule 4: store as sent up to 500,000 bytes, else refuse with words).
- `workers/platform/limits`: 10 ms CPU on Free and 100,000 requests a day [read]. **Matches.**

**Fetch by address (V3).** Named: `https` only, no IP-literal hosts, not our own hosts, at most two redirects, stop reading at 3,000,000 bytes, type from the bytes, its own flag off by default. Missing or underspecified, for that task's contract: a time bound (result.md honestly raises the FDN-027 timer question about `AbortSignal.timeout`); re-applying every host rule to each redirect hop (`redirect: "manual"`); names that resolve to private or loopback addresses (largely moot from a Worker's public `fetch`, but the contract should say so with a source); and a per-account count of fetches. These are not blockers, because V3 is only proposed as a later task.

**Chart blocks.**
- 0.1.0 stays frozen: the draft adds a separate file and the report keeps 0.1.0 under the hash test. The versioning matches R-0013 §5 ("an address, once released, serves the same bytes for ever"; new look = new address) and §9. `LOOK_VERSIONS` in `packages/core/src/look.ts:10` and its use in `sdk.ts:59` confirm that adding `"0.2.0"` is how publishing learns the new address.
- An agent could write each snippet from §7. **But the MCP words for `share` do not produce the tested HTML.** The words say "share" uses "same items" as bars (`<span>label</span> <b>N</b>`). The tested snippet has a single `<span>Street 52%</span>`. I rendered the words' version with `charts-draft.css` in Chromium at 360 px (scratch `/tmp/spectral-plane/T-0082/rev.I0bto8/`): each part gets **two** legend swatches (`■ Street ■ 52 ■ Other ■ 48`), because the swatch rule targets `li > *`.
- `columns` with 12 items at 360 px (the stated "up to about 12"): the year labels run together ("201520162017…"). No sideways scroll, but the labels are unreadable.
- `stats` puts `<small>` directly inside the `<div>` of a `<dl>`, which is not valid HTML there (only `dt`/`dd` are). It renders, but agents copy markup exactly.
- `experiment/page.html`'s line block has a `<polygon>` with no `fill` attribute. That is not in the §7 snippet, but without the stylesheet it draws a black area. result.md discloses the related screenshot.

## Alignment

Serves the contract's objective and the founder's 2026-12-14 direction. AP-003 (one image pattern, no second store) and AP-009 (rules in the capability) are respected. AP-025 is respected: no resource is created, and the new Cloudflare product is the founder's to confirm. AP-017: B was tried in a real browser, and A's code claims were read, not guessed. No product code, `infra/` or governance file is touched. It is honest about A's main limit: base64 upload does not help chat agents.

## Blocking issues

None.

## Suggestions

- In §2, add `connect-src /s/` to the list of existing ways out, next to N1. That strengthens the "not new" argument.
- Mark as [inferred] that the free-plan `9422` refusal applies to binding calls, and that §3 rule 3 (retry a PNG as JPEG) can cost two transformations per upload rather than one.
- Move `<small>` in `stats` into the `<dd>`, or make it a second `<dd>`.
- Give the `page.html` polygon `fill` and `stroke="none"` attributes, or drop it, so the experiment matches the snippet rule it argues for.

## Corrections the build contracts must carry

1. **Task 1 (look 0.2.0):** the MCP words and the snippets must describe the same HTML. For `share`, either the words name one `<span>` per part with the number in it, or the CSS draws one swatch per `li`. Add a browser criterion that renders the HTML **as the words describe it**, not only the §7 snippets.
2. **Task 1:** `columns` labels must stay readable at 360 px with the largest count the words allow (12), or the words lower the cap. Style `<progress>` as proposed.
3. **Task 3 (made small):** add a criterion that measures the CPU time of a 3,000,000-byte upload on Workers Free on production, and a stated fallback if it exceeds 10 ms (a lower accepted size). Keep the README's location-data warning for the fallback path, because bytes stored as sent keep GPS. Count the PNG-to-JPEG retry as a second transformation in the arithmetic.
4. **Task 2 or 3:** say in the tool's description and the README that removing an `<img>` from a page does not remove the picture, and that a picture shown by another page follows its own page. Consider a `remove_image` (owner and founder) as a later task.
5. **Task 2:** the strings to change also live in `scripts/deploy-guard.test.sh`, `workers/view/test/view.test.mjs` and the fixture `workers/view/test/fixtures/before-images/view.mjs`, besides `scripts/smoke` and `browser-test/images.test.mjs`.
6. **Task 4 (by address):** add a time bound (settle the FDN-027 timer question first), `redirect: "manual"` with every host rule re-applied to each hop, a stated position on names that resolve to private addresses, and a per-account daily count of fetches. Record whether a plain ChatGPT connector receives `download_url` file parameters before building the file path.
