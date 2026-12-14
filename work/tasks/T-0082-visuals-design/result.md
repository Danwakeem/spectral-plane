---
task: T-0082
author: architect
---

## Summary
`docs/research/R-0014-visuals-in-pages.md` designs both parts.

- **A, pictures:** reuse the `images` table, R2 files and `/i/<imageId>`; add one source to `img-src` so a page may show them; make pictures small once at upload with the Cloudflare Images binding (free up to 5,000 a month, refuses rather than bills), falling back to today's 500,000-byte rule. Take-down already covers pictures. Base64 upload does not help chat agents (they cannot type a photo); fetching by address is the one thing that would, and is its own decision (V3).
- **B, chart blocks:** `@speck/look@0.2.0` = 0.1.0 plus five CSS-only blocks (`stats`, `bars`, `share`, `columns`, `timeline`) and a style for an inline-SVG `line`. No script. A draft was built and opened in Chromium.
- **New charge:** none. Confidence: high for B (tried) and for what the code does in A (read); medium for the Images binding (read from documentation, not run).

## Acceptance criteria
1. First screen states A, B, the charge and the decisions → the opening of R-0014: "The answer in short", "New charge: none" with its source, and the table V1 to V5 with a one-line reply.
2. The exact policy change and the three boundaries → R-0014 §2: the `img-src` line before and after, a table of what a sandboxed script gains, what it still cannot do, cross-page pictures, and a paragraph each for publish keys, take-down and what the viewer serves, citing `header-constants.ts`, `readImage` and `mayActOn`.
3. Each block has its HTML, and what was tried → §7 (six snippets, the MCP words) and §9; evidence in `experiment/`: `charts-draft.css`, `page.html`, `results.txt`, `light-360.png`, `dark-1280.png`, `no-stylesheet-360.png`.
4. Ordered build tasks; lint; nothing else changed → §8 (four tasks, each with criteria, founder steps and risk); `scripts/work-check lint` passes; `git diff --stat main...HEAD` shows only R-0014 and this directory.

## How to verify
```sh
scripts/work-check lint
git diff --stat 3007d3f HEAD
mkdir -p "$TMPDIR/spectral-plane/T-0082/out"
node work/tasks/T-0082-visuals-design/experiment/shoot.cjs "$TMPDIR/spectral-plane/T-0082/out"   # compare with experiment/results.txt
```

## Limitations and follow-ups
- Nothing in part A was run: no Images binding call, no CPU measurement, no upload through ChatGPT. Unread: whether the binding strips location data by default, whether Images needs a dashboard step on a Free account, what size of base64 real chat clients pass. Each is an acceptance criterion or founder step of a build task.
- The draft blocks were opened from `file://` in Chromium only: not under the viewer's headers, not in Safari or Firefox, not with a screen reader.
- `no-stylesheet-360.png` was taken before the line snippet gained `fill="none" stroke="currentColor"`; it shows the black shape that led to that change.
- Outside pages were read through a fetch tool that summarises with quotations, not as raw pages.

## Proposals
- Founder decisions V1 to V5 (R-0014, first screen). Recommended reply: "V1 a. V2 a. V3 a. V4 a. V5 a."
- Image adds are not counted by the 200 writes a day today; task 3 adds a per-page and a per-day count.
- In 0.1.0 a native `<progress>` came out green and grey in headless Chromium; 0.2.0 should style it.
- Product code may not use timers (FDN-027); task 4 needs a way to bound an outside fetch. Whether `AbortSignal.timeout` counts as a timer under that rule is a question for the founder or the executive before task 4 is written.
