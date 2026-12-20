---
id: T-0201
title: Publish check: an inline SVG ends at its closing tag, so notes after a chart are not checked as code
status: cancelled
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
The follow-up left by T-0162 and T-0172: the publish check that refuses a page loading the SDK from the wrong place still treats the text after an inline `<svg>…</svg>` as if it were inside the drawing, so ordinary notes after a chart that mention the SDK path or package name can be refused. Find the check in `packages/core/src/capabilities.ts` (and its helpers), read `work/tasks/T-0162-*/` and `work/tasks/T-0172-*/` for what was decided and how it was checked against Chromium.

## Scope
1. End an inline SVG (and MathML, if the check treats it the same) where a browser's HTML parser ends it, so text after the closing tag is checked as ordinary HTML text. The check may only become more exact: it must never accept a document in which a browser would load or run something the check exists to refuse.
2. One line in `workers/view/README.md` naming how empty comments are ended (the other half of the card).
3. Tests in `workers/api/test/` beside the existing ones for this check: notes after a chart publish; a script or SDK load placed after, inside, or split around an SVG is still refused; unclosed and nested SVG, `foreignObject`, and the HTML-integration cases you find.
- No change to what the viewer serves or to its headers. No new dependency.

## Threat model
- Asset: what a published page may load (the viewer's policy is the real guard; this check is the early, clear refusal and the SDK version pin).
- Attacker: a publisher, or an agent fed hostile text, who shapes markup so the check sees prose where a browser sees a script, link or import.
- Must hold: for every input, anything a browser would treat as a loading or executing place is still seen by the check. Where the parser's behaviour is unsure, treat the text as inside the drawing (today's answer).
- Evidence wanted: a differential run against Chromium (the pre-installed Playwright browser; never `playwright install`) on generated short documents around `<svg>`, as T-0172 did, with the count and any disagreement in the result. A disagreement in the unsafe direction is a blocker.

## Acceptance criteria
1. A page with an inline SVG chart followed by a paragraph that mentions the SDK folder path and package name publishes.
2. Every existing test of the check passes unchanged, and the new refused cases are refused.
3. The differential run finds no document where Chromium sees a load the check misses.
4. `npm run check`, `npx vitest run --project workers` pass.

## Budget / stopping condition
About 80 tool steps. If the browser's rule cannot be matched safely with a small change, stop and report; do not loosen the check.
Review rounds: 1
