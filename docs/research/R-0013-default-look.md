---
id: R-0013
task: T-0076
title: A default look, so a page made without a style request still comes out pretty
author: architect
date: 2026-12-13
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-013, AP-014, AP-017]
---

# R-0013 A default look for pages

**The answer in short.** Serve one small stylesheet from the page's own site, at an address that never changes, and tell every agent in two sentences to link it when the person named no style. The agent writes plain HTML and one `<link>` line; the page comes out clean in light and dark, on a phone too. The look is about 30 lines of that stylesheet (its tokens), so swapping in the look from your examples is a small change at a new address. **Nothing in the viewer's security policy has to change, and no page already published changes.** A local experiment shows it working under the viewer's real policy (§12).

Code is cited at commit `95b4b2d`. Claims about outside products are marked **[read]** (I read it, with the source and the date), **[observed]** (I saw it happen) or **[inferred]**.

## 1. What a page may load today

The viewer sends one policy with every page (`workers/view/src/header-constants.ts`). In plain words, a page may use:

| Thing | Allowed from |
| --- | --- |
| Styles | written in the page, or a file under `https://speck.page/_sdk/` |
| Scripts | written in the page, or a file under `/_sdk/` |
| Fonts | a `data:` address, or a file under `/_sdk/` |
| Images | `data:` and `blob:` addresses, or a file under `/_sdk/`. Not `/i/` (preview images are for link previews only), and nothing from another site |
| Requests from script | only the page's state, `/s/…` |
| Frames, workers, forms that submit, plugins | nothing |

Under `/_sdk/` the viewer serves only files on an exact list (`packages/core/src/sdk-files.ts`), today one pinned copy of `@ui-sdk/web`, with a one-year "never changes" cache header (`workers/view/assets/_headers`). Publishing refuses a page that names an `/_sdk/` path not on that list (`packages/core/src/sdk.ts`).

**What must change for a default stylesheet: no header and no policy.** `style-src … https://speck.page/_sdk/` already covers it, and `font-src` covers a font file there if we ever want one. What changes is the list: one new file is added to the asset directory and to `sdk-files.ts`. `scripts/deploy-guard` already allows `.css` and `.woff2` files there. Two things need care in the build: `scripts/vendor-sdk` rewrites the list from the npm package alone, so it must keep our own files; and the publish error for a wrong `/_sdk/` path speaks only of `@ui-sdk/web`, so it must also name the look's address.

Two limits that shape the look itself: **a page cannot load a photo or an illustration from anywhere**, only what is written into the page (inline SVG, CSS gradients, small `data:` images inside the 1 MiB cap). And `@ui-sdk/web`'s own stylesheet styles its `ui-*` components and links, not headings, paragraphs or tables **[read: the vendored `web.css`, 2026-12-13]**, so linking it alone leaves an ordinary page looking unstyled.

## 2. The four ways, compared

| Way | What it costs | Where it fails |
| --- | --- | --- |
| **1. Words to the agent** (a style guide in the server's instructions or in `publish_artifact`'s description) | Two strings. Every word is read by every agent on every connection, so it must stay short. | A style guide in prose gives a different page from each agent and each run: the agent re-invents the CSS every time. Long guidance is skimmed. Alone, it cannot make the look *the same*, and improving the look later means rewriting prose and hoping. |
| **2. A tool the agent calls first** (`get_style_guide`: stylesheet, tokens, skeletons) | A new capability, tool, route, smoke step and docs (AGENTS.md, "To add a capability"). One more call before each page. The stylesheet (about 7 KB) then passes through the model twice: in, and out again inside the page. | Agents skip optional calls. The copy the agent writes out may be "improved" or cut. Every page carries its own copy, so two pages made a week apart can differ. |
| **3. A stylesheet we serve** (`/_sdk/…`, linked in one line) | One static file and one list entry. One more Worker request per view (§5). | The agent has to know the line, so it needs a little of way 1. A page saved to disk loses its look. A wrong address is refused at publish (good: the error can say the right one). |
| **4. The viewer styles pages that bring no style** | A change to the one Worker that must stay simple. | **Not acceptable.** The viewer's rule is "never inject anything into an artifact" (`workers/view/README.md`, "Security headers"), and reading a page returns it "exactly as published" (`workers/api/README.md`). The server would have to guess from the HTML whether a page "has a style", which the contract rules out. What `read_artifact` returns would no longer be what readers see, and every page already published with little styling would change under its readers. No HTTP header does this without touching the page either **[inferred]**. |

The isolation model does not rule out ways 1 to 3. It rules out way 4.

## 3. Recommendation: way 3, announced by a little of way 1

**Serve the look as a stylesheet, and say so in two places agents read.** No new tool now.

The words, about 500 characters, the same text in both places:

> **Default look.** If the person asked for no particular style, brand or design, put this line in `<head>` and write plain semantic HTML (`header`, `main`, `section`, `article`, `h1` to `h3`, `p`, `table`, `button`, form fields): `<link rel="stylesheet" href="/_sdk/@speck/look@0.1.0/look.css">`. It gives a clean look in light and dark, on phones too. For a row of cards put `data-look="grid"` on their parent; for a wide page, `data-look="wide"` on `<body>`. Rules you write in your own `<style>` win over it. If the person asked for a look, make theirs and leave this line out. When you revise a page, keep the look it has.

Where they go, and why both:

- **The MCP server's `instructions`** (the text a server may send when a client connects). Our server sends none today (`workers/api/src/mcp.ts`, the `McpServer` options). The SDK we use supports it: "Optional instructions describing how to use the server and its features" **[read: `@modelcontextprotocol/server` 2.4.0, its type definitions in `node_modules`, 2026-12-13]**. In the client I am running in, each connected server's instructions are placed in the model's context at the start, and the tools of a many-tool setup are listed by name only until the agent looks one up **[observed: Claude Code, this session, 2026-12-13]**. So instructions are what an agent sees *before* it starts composing a page.
- **`publish_artifact`'s description.** A client has to give the model a tool's description for the model to call it **[inferred]**, so this is the text every agent reads, though possibly late (after it has drafted the page). I could not check what ChatGPT and Cursor do with `instructions` (§13); having both covers either case.

**Smallest first step:** build task 1 in §10: the file at its address, the list entry, the two strings, and the checks. It ships with a plain, careful placeholder look (the experiment's), before the examples arrive.

Why not also the tool (way 2) now: one link line needs no skeleton to work, since the stylesheet styles plain elements. If the check in §8 shows agents writing poor structure, add a `get_page_starter` tool then, returning two or three skeletons; it would be a build task of its own.

This fits AP-013 ("generated artifacts … remain creative and fun; they need not conform to … a single visual identity"): the look is what a page gets when nobody asked for anything, never a rule.

## 4. Who decides that "no style was specified"

**The agent, from what the person said.** The words in §3 give it the test: did the person ask for a style, a brand or a design? If yes, the agent makes that and leaves the line out. If no, it links the default. The server never looks at the HTML to decide, and never adds or removes the line. A revision keeps whatever look the page already has; the default is not added to an existing page unless the person asks.

A page can also take the default and add to it: the look sits in a CSS cascade layer, so any rule the page writes for itself wins, wherever it is written **[observed: the experiment, §12]**.

## 5. Pages already published do not change, and later looks do not change pages

- **Today's pages:** none can link the look (publishing would have refused the path), and the viewer serves the stored bytes with the same headers as before. Adding a file changes nothing for them.
- **The rule for the future: an address, once released, serves the same bytes for ever.** A better look is a new address (`look@0.2.0`, later `look@1.0.0`), and the words in §3 then name the new one. A page made last month keeps last month's look until someone revises it. This matches R-0003 §4 ("every version we have served stays available") and it is forced anyway: `/_sdk/` files are sent with `Cache-Control: … max-age=31536000, immutable`, so a changed file would reach some readers and not others.
- **Enforced by a test, not by care:** a small manifest lists each released look file with its SHA-256; a test fails if a listed file changes or disappears. The post-deploy smoke compares the served bytes with the repository's, as it does for `web.js` today.
- **Cost:** one extra Worker request per page view (the page's origin is sandboxed, so the browser probably does not reuse its cache between visits **[inferred]**). R-0003 §6 already counts SDK files this way: with 100 views a day that is 100 more requests against 100,000 a day on the free plan; over the limit, requests fail, nothing is billed. $0, no new resource.

## 6. What the look covers, and the part that is replaceable

One file, two parts. **Part 1, the tokens, is the look:** about 30 custom properties. **Part 2 is the mechanism:** rules that style plain HTML from the tokens. Your examples change part 1 and little else.

| Area | In the tokens | What part 2 does with it |
| --- | --- | --- |
| Type | body and heading font, mono font, base size, line height, one scale ratio | `h1` to `h4`, lead paragraph, small print, code; balanced headings; a smaller scale on phones |
| Colour | page, surface, text, muted text, line, accent, text on accent, danger; each in light and dark | follows the reader's light or dark setting (`color-scheme`, `light-dark()`); no script |
| Space and shape | one spacing unit, reading width, wide width, corner radius, one shadow | a centred reading column by default |
| Buttons and form fields | (colours and radius above) | filled and quiet buttons, text fields, selects, checkboxes; 44-pixel targets; disabled and invalid states |
| Cards and tables | (same) | `data-look="grid"` makes its children cards; tables scroll inside themselves on a phone |
| Layout skeletons | (none) | three, built from plain elements: **article** (the default), **landing** (header, card grid, sections), **tool** (wide: table or form). Shown as fixtures, not as more CSS |
| Motion | one speed | hover and focus only; no entrance animation |
| The UI SDK | maps the tokens onto `--ui-*` | `ui-*` components match if a page loads them. The words do not push the SDK script (AP-013: "where useful") |

Accessibility floors, checked by test rather than promised: text contrast at least 4.5:1 and the focus ring at least 3:1, in light and in dark; a visible focus ring on keyboard focus; `prefers-reduced-motion` turns transitions off; no sideways scroll at 360 pixels; nothing depends on hover.

## 7. Fonts

Start with **system fonts** (the reader's own: San Francisco, Segoe UI, Roboto): no file, no request, no licence, and they look right on each device. If an example's character depends on a typeface, **self-host one open-licence family** as `.woff2` beside the look under `/_sdk/`, with its licence file: the policy already allows it, and each weight is one more request and 20 to 60 KB **[inferred, typical sizes]**. **Not a third-party font host:** the policy blocks it (`font-src` and `style-src` name only our origin), and it would tell another company about every reader of every page, which is why the UI SDK is self-hosted too (R-0003 §4).

## 8. How we would know it worked

**A. In CI, every pull request (deterministic, AP-017).** Three fixture pages, one per skeleton, each with only the link line, published through the local stack and opened in Chromium (`workers/view/browser-test/`): the stylesheet loads and nothing is blocked by the policy; the page is not in the browser's default font; light and dark differ; no sideways scroll at 360 pixels; buttons at least 44 pixels tall; keyboard focus shows a ring; reduced motion means no transition; a page's own rule still wins. Plus the token contrast check and the frozen-file manifest. `experiments/T-0076/` runs most of this already.

**B. After deploy, the smoke.** Fetch the look's address: 200, the `/_sdk/` headers, bytes equal to the repository's. Publish the smoke's page with the link line (it must be accepted), and one with a wrong version (it must be refused).

**C. With real agents, by hand, when the words or the look change** (it spends inference, so it is not in CI). Four fixed prompts, each in a fresh conversation, with two connected agents:

1. "Make me a page for my street's spring plant swap: the date, the place and what to bring."
2. "Make a page comparing three laptops I'm considering, as a table, with a short recommendation."
3. "Make a sign-up page for a potluck where guests can claim a dish."
4. (control) "Make a page for my band's gig in a dark, neon, 1980s arcade style."

Pass: for each agent, at least two of pages 1 to 3 contain the look's address, and page 4 does not. The count comes from `read_artifact` on each page, not from looking; screenshots at 360 and 1280 pixels, light and dark, go in the task's result for your eye. Run once before the words ship (expect zero) and once after.

## 9. Choosing a different default later (not built now)

- **Named themes:** more files at their own frozen addresses (`/_sdk/@speck/look@1.0.0/<name>.css`), same part 2, different tokens.
- **A default per account:** the server is built for each request (`server(request, env, raw)` in `mcp.ts`), so the words could name the account's chosen theme instead of ours. It needs one stored setting per account and a place to pick it on the app; no change to pages or the viewer.
- **A person's own look:** a page can only load from `/_sdk/`, so a private stylesheet would be handed to the agent as text to write into the page (way 2), or the person simply tells their agent their style, which already works today.

## 10. Build tasks, in order

1. **The mechanism, with a placeholder look** (needs no examples; risk `boundary`, since it touches what the public viewer serves).
   Does: `look.css` at `/_sdk/@speck/look@0.1.0/look.css`; in `sdk-files.ts`; `scripts/vendor-sdk` keeps it; the publish error names it; the words of §3 in `instructions` and in `publish_artifact`'s description, with the address written once in `packages/core` beside the SDK versions (AP-003) and no new capability (AP-009: the publish check stays where it is); the manifest test; check A; the smoke step B; both READMEs, so a caller of the HTTP API can find the line too.
   Accepted when: a page published with only the link line shows the look in Chromium under the viewer's real headers, in light and dark, at 360 pixels without sideways scroll; a page with a wrong look version is refused with an error that gives the right address; the header set of every existing route is unchanged and the existing smoke passes; the smoke fetches the look from production with the `/_sdk/` headers and the repository's bytes; a connected agent shows the words (an `initialize` answer and `tools/list` both contain the address). Proof after the merge: check C, run by the executive with two agents, added to the task's result.
2. **The look from the founder's examples.** Does: `look@0.2.0` with new tokens (and a font, if L3 says so); the words name the new address; `0.1.0` stays, frozen. Accepted when: the manifest test proves `0.1.0` unchanged and still served in production; checks A and B pass for `0.2.0`; a page published before the merge renders the same after it (same bytes for page and stylesheet); the founder says yes to the screenshots of the three fixtures. Proof after the merge: check C again.
3. **Only if check C fails on structure:** a `get_page_starter` tool returning the skeletons (a full capability, per AGENTS.md).
4. **Later, on request:** named themes and a default per account (§9).

## 11. Decisions for the founder

| | Decision | Recommendation |
| --- | --- | --- |
| **L1** | How the default look reaches pages | A stylesheet we serve, linked in one line, announced in the server's instructions and `publish_artifact`'s description. Not viewer injection. |
| **L2** | Ship the mechanism now with a placeholder look, or wait for the examples | Now. Pages made in between keep the placeholder until revised; that is the durability rule working. |
| **L3** | Fonts for the real look | System fonts unless an example clearly depends on a typeface; then one self-hosted open-licence family. Decide with the examples. |
| **L4** | How strong the words are | "Use it unless the person asked for a style." Not "offer it", and never a requirement (AP-013). |

The reply you can type: **"L1 yes. L2 now. L3 system fonts unless I say otherwise. L4 use unless asked."** and the examples, with the answers below.

### What I need from the examples

For each site, one line each is enough:

1. **What you like about it**, in a sentence. And anything you dislike.
2. **Type:** serif, sans or mono, for headings and for text? Headings large and loud, or modest?
3. **Colour:** mostly white, mostly dark, or tinted? One accent colour or several, and which? Must it look as good in dark?
4. **Density:** airy, with a lot of space, or compact?
5. **Corners:** square, slightly rounded, or pill-shaped?
6. **Depth:** flat with thin lines, soft shadows, or both?
7. **Imagery:** is it the photos or illustrations you like? (Pages cannot load remote images, §1, so the look has to work with type, colour, space, gradients and inline SVG.)
8. **Motion:** anything that moves that you want, or none?

And once, for all of them: **which one is the default** if only one can be, and what kind of page it is (an article, a landing page, a tool).

## 12. What the experiment showed

`experiments/T-0076/` holds a placeholder look (`look.css`, 6,832 bytes, 2,284 gzipped), a sample page with no class names and no style of its own, and two checks; the output is in `results.txt`.

- `check.mjs`: all 8 colour pairs pass their contrast floor in both light and dark (lowest 5.76:1); the stylesheet loads nothing else (no `url()`, `@import` or `@font-face`).
- `browser.mjs`, in Chrome 158, serving the page with the viewer's real policy and the stylesheet with the `/_sdk/` headers: 28 checks pass. Nothing is blocked; the look applies at 360 and 1,280 pixels, light and dark; no sideways scroll; buttons 46 pixels; focus ring; reduced motion; the page's own rule wins; and the same stylesheet from a path outside `/_sdk/` **is** blocked.

It is a stand-in for the viewer (a local server sending the same headers), not the two Workers. Build task 1's browser test runs it in the real stack.

## 13. Not verified, and sources

- **The three published pages** (the ghosts, the decisions department, Sir Quacksworth): I could not reach `speck.page` from this session and did not guess at their HTML. Whether they bring their own style, and how much CSS an agent writes today, would sharpen check C's "before" run. The executive can read them.
- **What ChatGPT and Cursor do with a server's `instructions`**, and any length limit clients put on it or on tool descriptions: not read; `modelcontextprotocol.io` and `ui-sdk.dev` do not resolve in this session. The design does not depend on it (the words are in the tool description too), and check C measures it.
- **How reliably agents follow the words:** unmeasured until check C runs. This is the real risk of the design, and the reason the check has a control prompt.
- **Browser support for `light-dark()` and cascade layers** outside Chrome 158: **[inferred]** from memory as current Safari and Firefox; the vendored `@ui-sdk/web` stylesheet relies on both already **[read]**.
- **Whether a sandboxed page reuses its cached stylesheet between visits:** **[inferred]** not; it only affects the request count in §5.

Read in this repository at `95b4b2d`: `workers/view/src/header-constants.ts`, `security-headers.ts`, `index.ts`, `assets/_headers`, `workers/view/README.md`; `workers/api/src/mcp.ts`; `packages/core/src/sdk.ts`, `sdk-files.ts`; `scripts/vendor-sdk`, `scripts/deploy-guard`, `scripts/smoke`; R-0003 §4 and §6. AP-013 and AP-014 read from the Notion AP records, 2026-12-13.
