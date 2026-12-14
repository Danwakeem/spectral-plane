---
id: R-0014
task: T-0082
title: Pictures inside pages, made small, and chart building blocks in the look
author: architect
date: 2026-12-14
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0014 Visuals in pages: pictures and chart blocks

**The answer in short.**

- **A. Pictures.** Reuse what exists: the same `images` table, the same R2 files, the same `/i/<imageId>` address, the same take-down. Add **one source to one line of the viewer's policy** (`img-src … https://speck.page/i/`) so a page may show them. Make pictures small **once, when they arrive**, with Cloudflare Images' Worker binding, which is free up to 5,000 a month and refuses rather than bills beyond that; if it refuses, we fall back to today's rule (PNG or JPEG, at most 500,000 bytes, stored as sent). Re-encoding inside our own Worker is not workable on the Free plan (10 ms of CPU a request).
- **The honest limit of A:** an agent in a chat app (ChatGPT, claude.ai) cannot type a photo into a tool call. Uploading bytes helps agents with a shell (Claude Code, Cursor, Codex) and the HTTP API. The page that prompted this task was made by ChatGPT; for it, the only thing that would have put photos on the page is **letting our server fetch a picture from an address the agent gives** (decision V3).
- **B. Chart blocks.** A new look, `@speck/look@0.2.0`: the 0.1.0 rules unchanged plus about 6 KB of CSS for **five blocks** (`stats`, `bars`, `share`, `columns`, `timeline`) and a style for a **line the agent writes as a five-line inline SVG** (`line`). No script. Every block is an ordinary list with its numbers as text, so it reads without the stylesheet. I built a draft and opened it in Chromium, light and dark, at 360 and 1,280 pixels (§9).
- **New charge: none.** Cloudflare Images on the Free plan: "up to 5,000 unique transformations each month for free", "You will not be charged for exceeding the limits in the Free plan" **[read: developers.cloudflare.com/images/pricing, 2026-12-14]**. It is still a Cloudflare product we do not use today, so switching it on is yours to confirm (AP-025). If the account ever moves to a paid Images plan the price is $0.50 per 1,000 beyond the first 5,000 **[read: same page]**.

**Decisions for you** (details in §8):

| | Decision | Options | Recommended |
| --- | --- | --- | --- |
| **V1** | May a page show pictures from `/i/`? | (a) yes, add `/i/` to `img-src`; (b) no, pages keep `data:` pictures only; (c) allow pictures from any site | **(a)**. Never (c). |
| **V2** | Where pictures are made small | (a) Cloudflare Images binding at upload, free tier, fall back to the 500,000-byte rule; (b) no shrinking: refuse above 500,000 bytes, the agent shrinks; (c) codecs inside our Worker (needs Workers Paid, $5 a month) | **(a)** |
| **V3** | May our server fetch a picture from an address the agent gives? | (a) yes, as its own later task behind its own flag; (b) only files the person attached in ChatGPT; (c) no | **(a)**, after bytes upload works; it is the only one that helps chat agents |
| **V4** | Chart blocks | (a) CSS blocks plus a styled inline-SVG line, no script; (b) also a chart script under `/_sdk/`; (c) words only, agents draw their own SVG | **(a)** |
| **V5** | The words on rights | (a) one sentence in the tool's description and in the terms (§6); (b) nothing | **(a)** |

The reply you can type: **"V1 a. V2 a. V3 a. V4 a. V5 a."**

Code is cited at commit `3007d3f`. Outside facts are marked **[read: source, date]** or **[inferred]**; what I could not read is in §10.

## 1. One kind of picture, one address (AP-003)

Today `add_preview_image` stores a PNG or JPEG of at most 500,000 bytes for a page and returns `https://speck.page/i/<imageId>`; the viewer serves it only while the page has a live link and its account is not suspended (`packages/core/src/capabilities.ts` `addPreviewImage`, `viewImage`; `workers/api/src/store.ts` `readImage`). **Recommendation: no second kind.** A picture shown in a page and a picture named in `og:image` are the same thing: bytes that belong to one page, reachable by an unguessable address, gone when the page is taken down. A second table or address would need its own take-down, its own count against the 100 MB, its own clean-up and its own tests, for no difference a reader could see.

What changes is small:

- The capability gets a general name, **`addImage`** (MCP `add_image`, the same route `POST /v1/artifacts/{id}/images`), and makes the picture small (§3). `add_preview_image` stays as a second name for the same code, so nothing a client learned breaks.
- Stored and served types stay **PNG and JPEG only**, so the viewer's `IMAGE_TYPES` does not change and every picture also works as a preview picture.
- No migration is needed for the basic path (the `images` table already has everything). The count limits of §4 read existing columns.

## 2. The policy change, and what it opens

**The exact change** (`workers/view/src/header-constants.ts`): a third placeholder beside `{sdk}` and `{state}`, filled from `ARTIFACT_ORIGIN` in `withSecurityHeaders` the same way.

```text
before:  img-src data: blob: {sdk}
after:   img-src data: blob: {sdk} {images}        ({images} = <ARTIFACT_ORIGIN>/i/)
```

Nothing else in the header set moves. The same string is written out again in the tests and in `scripts/smoke` and must change with it; `browser-test/images.test.mjs` ("a page cannot load /i/") flips to "a page can load `/i/` and nothing else new". A page writes `<img src="/i/<imageId>" alt="…" width="…" height="…">` or the full address.

**What a script in a sandboxed page can do after the change that it cannot do today:**

| New ability | Why it is acceptable |
| --- | --- |
| Make a `GET` to `/i/<any one segment>` | It reaches only our viewer. The request carries no cookie and no key (the page's origin is `null`), and the viewer logs nothing from a request (`workers/view/README.md`, "Logging"). Data put in that address goes nowhere. A page can already send anything anywhere by navigating (N1, accepted in R-0003), so this is not a new way out. |
| Learn whether an image address is live (`onload` or `onerror`), and its width and height | Only for an address it already holds; anyone holding the address can ask the same with a browser. Ids are random link ids, so they cannot be guessed or listed. |
| Show a picture that belongs to another page | See below. |

**What it still cannot do:** read a picture's bytes (the `/i/` answer carries no `Access-Control-Allow-Origin`, so a canvas that draws it is tainted **[inferred from the header set; the build task proves it in Chromium]**); reach `/a/`, the API or another site; load anything from `/i/` as a script, style, font or frame (only `img-src` names it).

**Two rules the build must keep, both true today:** `/i/` matches exactly one path segment on the raw path and **never redirects** (a browser stops checking the path of a policy source after a redirect; the same rule as `/s/`), and it serves only the two image types with `nosniff`.

**May one page show another page's picture? Yes, and it already can from outside.** `/i/` answers carry no `Cross-Origin-Resource-Policy`, so any website can show a preview picture today if it has the address (`SECURITY_HEADERS`). The address is the permission, exactly as a page's link is. What matters is that the picture follows **its own** page: take that page down and the picture is a 404 everywhere it is shown. The tool's words tell agents to add a picture to the page that shows it, so a page and its pictures go down together.

**The three boundaries:**

- **Publish keys:** untouched. Adding a picture needs a key that may act on the page (`mayActOn`), as now. A page holds no key and the policy change gives it none.
- **Take-down:** already exact, because `readImage` asks for a live link and a not-suspended account on every request, and the answers are `no-store`. Take-down, put-back, suspension and the founder's reach therefore cover a page's pictures with no new code. **Keep `no-store`:** a cached picture would outlive a take-down. The cost is one Worker request per picture per view (§4).
- **What the viewer serves:** one more source in `img-src`; the same bytes and types at `/i/` as today. If V2 (a) is taken, the bytes stored are ones Cloudflare's encoder wrote, not the uploader's, which is safer than today, not looser.

**Not (c), pictures from any site:** every reader's browser would call a third party (their address is revealed, tracking pixels work), a page could send data out with an `<img>` without navigating, and pages would break when the other site removes the file. That gives up "what the public viewer serves" for convenience.

## 3. "With compression": where a picture is made small

| Way | What it costs | Verdict |
| --- | --- | --- |
| **The agent sends it small**; we refuse above 500,000 bytes (today) | Nothing. | Works for agents with a shell (they have `sips`, ImageMagick or Pillow). It is the fallback, not the answer: the person asked for compression so they do not have to think about it. |
| **Re-encode inside the Worker** (WebAssembly JPEG and PNG codecs) | Free plan: **10 ms CPU per request**; Paid: 30 s by default **[read: developers.cloudflare.com/workers/platform/limits, 2026-12-14]**. Decoding, resizing and encoding a phone photo takes far more than 10 ms **[inferred; not measured, I installed nothing]**. | Not workable without Workers Paid ($5 a month, a new charge). Also a new dependency we would own. |
| **Cloudflare Images, the Worker binding**: `env.IMAGES.input(bytes).transform({width, height, fit}).output({format, quality})` | Free: 5,000 unique transformations a month; beyond that "new transformations will return a `9422` error" and nothing is charged. "Calls to the Images binding are billed as unique transformations"; `.info()` calls are free. Input up to 20 MB. A local simulator supports resizing and `.info()` without usage **[read: images/pricing, images/transform-images/bindings, images/get-started/limits, 2026-12-14]**. | **Recommended.** The work happens in Cloudflare's service, not in our 10 ms **[inferred: it is a binding call, like R2]**. One transformation per upload: 5,000 a month is about 166 uploads a day. |
| Cloudflare Images **storage and delivery** (their hosting, their addresses) | $5 per 100,000 stored and $1 per 100,000 delivered **[read: images/pricing]**. | No: a charge, a second store, and take-down would no longer be ours. |

**The rule, in one place** (the capability, AP-009):

1. Accept **PNG or JPEG**, type read from the bytes as today, at most **3,000,000 bytes** (4,000,000 characters of base64, inside the API's existing 6 MiB body cap).
2. Fit it inside **1,600 × 1,600** pixels, never enlarging; JPEG stays JPEG at quality 80; PNG stays PNG.
3. If the result is over **500,000 bytes** and is a PNG, encode it as JPEG on a white background and try once more. Still over: refuse with `too_large`, saying so.
4. If Images refuses or fails (the monthly allowance is used up, or the product is off): a file of at most 500,000 bytes is stored **as sent**, exactly today's behaviour; a larger one is refused with words that tell the agent to make it smaller itself. The feature never stops working and never bills.
5. Store the result; count **its** bytes against the account.

**Formats.** In: PNG, JPEG. Out: PNG, JPEG. WebP and AVIF would be smaller, but link-preview apps are only documented for PNG and JPEG (R-0005 §7), and one kind of picture must work in both places. HEIC (phone photos) can come in later: Images reads it **[read: images/get-started/limits]**. Animated GIFs stay out.

**SVG uploads stay out.** An SVG file is a document that can hold script. Opened directly at `/i/`, it would run under the page policy (`sandbox allow-scripts` with inline script allowed), so `/i/` would become a second way to publish a page, outside the publish checks. And there is nothing to gain: an agent can already write an SVG **inline in the page**, where it is covered by everything that covers the page.

**Location data.** Today's README warns that a photo is served as sent, location included. With (a), the build task must prove on production that a photo uploaded with GPS data comes back without it. I could not read whether the binding strips metadata by default (§10); if it does not, the task sets the option that does.

## 4. Limits, and what the free allowances leave

| Limit | Value | Where it is held |
| --- | --- | --- |
| One picture, as sent | 3,000,000 bytes, PNG or JPEG | `imageOf` in the capability |
| One picture, as stored | 500,000 bytes, at most 1,600 pixels a side | the rule in §3 |
| Pictures on one page | 30 (new; counts rows in `images` for the page, in the statement that writes) | the store, beside `guardSql` |
| Pictures an account adds in a day | 100 (new; today an image add is not counted by the 200 writes a day, `newVersion: false`) | the same |
| An account's storage | unchanged: pages and images together, 100 MB (`ACCOUNT_LIMITS.storageBytes`; `guardSql` already sums `images.bytes`) | unchanged |

Arithmetic: a typical stored photo of 250,000 bytes means 400 pictures in 100 MB. 25 accounts × 100 MB = 2.5 GB of R2's free 10 GB **[read: developers.cloudflare.com/r2/pricing, 2026-12-14; the 25 is R-0010's assumption]**. Each upload is one R2 write (1 million a month free) and one D1 row. Each picture **view** is one Worker request, one D1 query of a few rows and one R2 read (10 million a month free; D1: 5 million rows read a day free **[read: developers.cloudflare.com/d1/platform/pricing, 2026-12-14]**). The first limit reached is Workers' 100,000 requests a day: a page with 10 pictures and the look costs about 12 requests a view, so roughly 8,000 such views a day before the site stops until midnight UTC, with no bill **[read: workers/platform/limits; R-0007 §8]**. That is far above one user. If it ever matters, the answer is fewer requests (a short private cache), and that trades against take-down, so it is a decision for then.

Take-down, put-back, suspension, the founder's reach, the nightly `e2e` clean-up and erasing by hand need **no change**: they act on the page, and pictures hang off the page (`ON DELETE CASCADE`, the `images/` prefix, `readImage`'s checks).

## 5. How a picture actually reaches us

- **HTTP, and agents with a shell.** `POST /v1/artifacts/{id}/images` with `{"imageBase64"}` works today, and `scripts/agent-artifact image ID FILE` wraps it. These agents can read a file, so 3 MB is no problem. They are fully served by this design.
- **MCP from a chat app.** The model has to write the base64 itself, character by character, as a tool argument. A 100,000-byte picture is 133,336 characters, tens of thousands of output tokens, and one wrong character breaks the file. In practice that means icons of a few kilobytes at most **[inferred from how tool calls work; observed in this session only that arguments are written by the model; I could not test ChatGPT]**. **So base64 upload alone does not help the agent that made the Thrasher page.** Those agents are better served by B (charts and inline SVG need no bytes) and by T-0081's nudge.
- **By address (V3).** The tool takes `imageUrl` instead of `imageBase64`; our Worker fetches it, then applies the same rule as §3. This is the one way a chat agent gets a photo onto a page: it finds a picture's address on the web, or, in ChatGPT, the person attaches a file and the tool receives a temporary `download_url` for it **[read: developers.openai.com/apps-sdk/reference, `_meta["openai/fileParams"]`, 2026-12-14; whether a plain connector like ours gets it, rather than a full ChatGPT app, is unverified]**. It needs care, which is why it is its own boundary task: `https` only, no address that is an IP number or our own hosts, no more than two redirects, stop reading at 3,000,000 bytes, type from the bytes, and its own flag. And it makes the rights question real: the Thrasher page would have copied Thrasher's photos onto our site.

**What the tool's description must say** (draft; the build task tunes it):

> Add a picture to a page. Send a PNG or JPEG (up to 3 MB) as base64; it is made smaller for the web and you get imageUrl. Then revise the page to show it: `<img src="<imageUrl>" alt="what it shows" width="…" height="…">`. A page can only show pictures added this way, pictures written into it as data: addresses, and inline SVG; pictures from other sites are blocked. Add each picture to the page that shows it. If you cannot produce the file's bytes, do not invent them: draw an inline SVG or use the chart blocks instead. Only add pictures the person has the right to publish. Anyone with the page's link sees them. For the link's preview, name the same address in og:image.

And one sentence joins the look's words (`LOOK_WORDS`) so agents hear it before composing: "Pictures from other sites are blocked: use add_image, inline SVG, or the chart blocks."

## 6. Whose pictures (not legal advice)

The service copies and shows whatever it is given and checks nothing about ownership. The words should say that plainly, in two places. In the tool: "Only add pictures the person has the right to publish." In the terms, one paragraph: the person who publishes a page is responsible for everything on it, pictures included, and confirms they have the right to publish it; we may take down a page, with its pictures, when someone with a credible claim asks; and here is the address to write to. Take-down already works for exactly this (the founder's reach covers every page). Whether fetching by address (V3) changes the position is a question for someone qualified; the design keeps it behind its own flag so it can be switched off alone.

## 7. Chart building blocks: `@speck/look@0.2.0`

**The shape.** `0.2.0` is `0.1.0`'s stylesheet plus the rules below, in a new directory with its own copies of the fonts. `0.1.0` is not touched: its files are frozen by hash (`workers/view/test/look.test.mjs`) and stay served. A page that links `0.1.0` keeps its look for ever; the blocks simply do nothing there and read as plain lists (checked, §9). Agents learn the new version the way they learned the first: `LOOK_VERSIONS` gains `"0.2.0"`, so the one line in the MCP instructions and in `publish_artifact`'s description names the new address, and "when you revise a page, keep the look it has" already covers old pages.

**Rules for every block:** plain HTML with `data-look`; the number is always written as text, so nothing depends on colour or on the stylesheet; sizes come from `--value` (and `--max` on the parent, default 100) in a `style` attribute, which the policy allows (`style-src 'unsafe-inline'`); one colour for one series, the five chart colours only in `share`, in a fixed order.

**1. `stats`: headline numbers.**
```html
<dl data-look="stats">
  <div><dt>Finalists</dt><dd>5</dd></div>
  <div><dt>Video parts</dt><dd>14</dd><small>3 more than 2025</small></div>
</dl>
```
**2. `bars`: compare a few things.** `--max` is the largest value; without it, values are percentages.
```html
<ul data-look="bars" style="--max: 18400">
  <li style="--value: 18400"><span>Sam Reyes</span> <b>18,400</b></li>
  <li style="--value: 9100"><span>Kit Tanaka</span> <b>9,100</b></li>
</ul>
```
**3. `share`: parts of one whole** (one bar in segments with a legend under it; up to five parts, then "Other").
```html
<ul data-look="share">
  <li style="--value: 52"><span>Street 52%</span></li>
  <li style="--value: 31"><span>Transition 31%</span></li>
  <li style="--value: 17"><span>Other 17%</span></li>
</ul>
```
**4. `columns`: a few values over time** (up to about 12).
```html
<ol data-look="columns" style="--max: 9">
  <li style="--value: 4"><span>2024</span> <b>4</b></li>
  <li style="--value: 9"><span>2025</span> <b>9</b></li>
</ol>
```
**5. `timeline`: dated events.**
```html
<ol data-look="timeline">
  <li><time datetime="2026-08">August 2026</time><strong>Contest win</strong><p>First place at the final.</p></li>
</ol>
```
**6. `line`: a trend, as inline SVG the agent writes.** x runs 0 to 100, y runs 0 (top) to 40 (bottom). The look sets the colour, a 2-pixel stroke that does not stretch, and the height.
```html
<figure>
  <svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Votes per week, rising">
    <polyline fill="none" stroke="currentColor" points="0,36 20,30 40,31 60,18 80,12 100,4"/>
  </svg>
  <figcaption>Votes per week: 4,000 in week 1, 36,000 in week 6.</figcaption>
</figure>
```
A single share or a progress value needs no new block: `<progress value="72" max="100">72%</progress>` is already in 0.1.0; 0.2.0 should give it the look's colours (in my Chromium run the native bar came out green and grey).

**What CSS alone cannot draw, honestly.** A line or area through arbitrary points (CSS can only do it with coordinates written into a `clip-path`, which is an SVG with worse syntax); a pie or donut with labels; a scatter plot; axes with tick marks and gridlines; a tooltip that shows a value on hover. For all of these **inline SVG written by the agent is the better answer**: models write small SVGs well, it is covered by the page's own checks, and it works with no stylesheet. The look's part is to make that SVG match (block 6) and to offer the five colours as `--chart-1` to `--chart-5`.

**Is a chart script under `/_sdk/` worth it? Not now.** It would be a second kind of file in the look (frozen for ever, like the CSS), a page would show nothing until it ran, it would need its own browser tests, and the pages we have seen need a bar list and a few numbers, not a charting library. Come back to it if pages keep needing hover values or many series.

**Colours.** `--chart-1` to `--chart-5` are blue, orange, aqua, yellow and magenta, each with a light and a dark step (in the draft). A validator for colour-blind separation passed them in both modes. In light mode four of the five are under 3:1 against white, which is acceptable only because every block writes its label and number as text; the build task keeps that rule.

**The words the MCP instructions would add** (after the existing sentence about `data-look="grid"`; 0.2.0 only):

> For numbers, use the chart blocks instead of plain text: data-look="stats" on a `<dl>` of `<div><dt>label</dt><dd>number</dd></div>`; data-look="bars" on a `<ul style="--max: LARGEST">` of `<li style="--value: N"><span>label</span> <b>N</b></li>`; "share" (same items, parts of a whole, at most five) and "columns" (same items on an `<ol>`, values over time); data-look="timeline" on an `<ol>` of `<li><time>when</time><strong>what</strong></li>`. For a line, write an inline `<svg data-look="line" viewBox="0 0 100 40" preserveAspectRatio="none">` with one `<polyline fill="none" stroke="currentColor" points="x,y …">`. Always write the number as text too.

That is about 110 words on every connection. If it proves too long, the fallback is one sentence naming the blocks plus a `get_chart_blocks` tool, which R-0013 §2 argued agents tend to skip; try the words first.

## 8. Build tasks, in order

B comes first: it needs no founder step, opens no boundary beyond adding frozen files, and helps every agent, chat agents included.

1. **The look 0.2.0 with chart blocks** (`risk: boundary`: it changes what the viewer serves). Founder steps: none to build; a yes to the screenshots.
   - A page published over `/mcp` with the 0.2.0 line and the six snippets of §7 shows them in Chromium under the real headers, light and dark, at 360 and 1,280 pixels, with no sideways scroll and nothing blocked.
   - The same page with the 0.1.0 line, and with no stylesheet, still shows every label and number.
   - Every 0.1.0 file is byte for byte unchanged and still served in production (the hash test and the smoke).
   - `initialize` and `tools/list` name the 0.2.0 address and the chart words; publishing accepts `look@0.2.0` and still accepts `look@0.1.0`.
   - After the merge, the executive asks one chat agent for a page with numbers and adds the screenshot to the result.
2. **Pages may show `/i/` pictures** (`risk: boundary`). Founder steps: V1. No new behaviour for uploads: today's 500,000-byte rule.
   - A page with `<img src="/i/<id>">` of its own picture shows it in Chromium under the real headers; the smoke proves the same on production.
   - Taking the page down makes the picture a 404 on the next request, inside another page too; putting it back restores it.
   - A page still cannot load a picture from another site, cannot read `/i/` bytes through a canvas, and cannot reach `/a/` or the API (the isolation tests, with their control pages).
   - Every route's header set differs from before only by the one `img-src` source; `/i/` never redirects.
   - The tool's description and both READMEs say how to show a picture in a page.
3. **Pictures made small** (`risk: boundary`: it changes how uploads are accepted and what bytes `/i/` serves). Founder steps: V2; confirm in the Cloudflare dashboard that Images is on the Free plan with no payment method attached to it; the binding is added by the deploy.
   - A 2.5 MB, 4,000-pixel JPEG uploaded over HTTP comes back from `/i/` at most 1,600 pixels a side and at most 500,000 bytes, on production (a smoke step).
   - A photo with GPS data comes back without it.
   - With Images failing (a test double, and the flag off), a 400,000-byte PNG is stored as sent and a 2 MB one is refused with words that say to make it smaller.
   - A 31st picture on one page and a 101st in a day are refused with `limit_reached`; the account's stored bytes count the small result.
   - `add_preview_image` still works unchanged for a caller that used it before; `add_image` is the documented name.
4. **Pictures by address** (`risk: boundary`). Founder steps: V3 and V5; its own flag, off until you turn it on.
   - `add_image {artifactId, imageUrl}` with a public `https` picture stores it small; the page shows it.
   - An IP-number address, a non-`https` address, our own hosts, a third redirect, a body over 3,000,000 bytes and a non-picture are each refused, and nothing is stored.
   - With the flag off the field is refused and base64 upload is unaffected.
   - Asked through the real ChatGPT connector for a page with one photo it found, the page shows it (run by the executive; record what ChatGPT actually sent).
5. **Later, on evidence:** HEIC in; a chart script; a short cache for pictures.

## 9. What I tried, and what I did not

**Tried** (files in `work/tasks/T-0082-visuals-design/experiment/`): `charts-draft.css` (6,032 bytes, 1,667 gzipped) on top of a copy of the released `look.css`, and `page.html` with all six blocks, a long label, a zero and a tiny value, and blocks inside cards. Opened with Playwright's Chromium from `file://`, in light and dark at 360 and 1,280 pixels (`shoot.cjs`): no sideways scroll in any of the four (`scrollWidth` equals `clientWidth`); bar widths in proportion (18,400 : 12,950 : 9,100 gave 115 : 81 : 57 pixels at 360); a zero column and a 60-of-18,400 bar still show a 2-pixel mark; no console errors. Screenshots: `light-360.png`, `dark-1280.png`. The same page with only `look@0.1.0`, and with no stylesheet (`no-stylesheet-360.png`), reads as plain lists with every number. One thing that run caught: an SVG polyline without `fill="none" stroke="currentColor"` is a black blob when the stylesheet is missing, so the snippet in §7 carries both attributes. The first draft of `bars` was broken (rows fell apart) and was fixed with `subgrid`; the build task should start from the draft, not from the idea.

**Not tried:** the blocks under the viewer's real headers (the draft used `file://`; the policy allows `style` attributes and inline SVG, and the build task's browser test proves it); Safari and Firefox (`subgrid`, `light-dark()` and `display: contents` on list items are the things to check; `light-dark()` is already a 0.1.0 dependency); a screen reader; print. Nothing in part A was run: no Images binding call, no CPU measurement, no upload through ChatGPT. Part A's claims about our code are from reading it; its claims about Cloudflare are from the pages cited.

## 10. Not verified, and sources

- **Unread:** whether the Images binding strips EXIF and GPS data by default (task 3 proves it on production); whether using the binding on a Free account needs a click in the dashboard first; the size of WebAssembly image codecs and their real CPU time (I installed nothing; the 10 ms limit alone rules them out on Free **[inferred]**); what size of base64 argument ChatGPT, claude.ai or Cursor will actually pass; whether ChatGPT gives `download_url` file parameters to a plain MCP connector.
- **A caution on one read:** the Workers limits page, as my fetch tool summarised it, said there is no compressed Worker size limit and a 64 MiB uncompressed one on both plans. That differs from what R-0002 recorded; nothing in this design depends on it.
- **Inferred, to confirm in the build:** that a binding call's work is not counted in our Worker's CPU time; that parsing a 4 MB JSON body stays inside 10 ms (publishing already accepts bodies up to 6 MiB).
- **Sources, all read 2026-12-14 through a fetch tool that returns a summary with quotations, not the raw page:** developers.cloudflare.com `/images/pricing/`, `/images/transform-images/bindings/`, `/images/get-started/limits/`, `/workers/platform/limits/`, `/r2/pricing/`, `/d1/platform/pricing/`; developers.openai.com `/apps-sdk/reference`. Fetched pages were treated as data.
