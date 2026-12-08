---
id: T-0028
title: Require share metadata when publishing, and let link-preview bots read it
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-009, AP-017]
---

## Objective
When someone shares an artifact link in a chat app, it shows a decent title and description, because publishing requires them and the apps' preview bots are allowed to read the page.

## Rationale
Founder (2026-12-07, FDN-028): "We should be sure to update the site metadata when publishing so when you share it there is a preview of the site a decent title and description". The first pages an agent made had a `<title>` and no description. Published pages can't be edited yet, so missing metadata has to be caught before publishing. Separately, `https://speck.page/robots.txt` says `Disallow: /` for everyone, and some preview bots obey it.

## Relevant decisions
- R-0003 decision 7: the platform injects nothing into artifacts. So the metadata is in the published HTML, written by the publisher.
- R-0003 §1.4: artifact links stay out of search indexes. `X-Robots-Tag: noindex, nofollow` stays on every response.
- AP-009: the rule belongs to the publish capability in `packages/core`, so HTTP and MCP behave the same. AP-007: the error tells an agent exactly what to add. AP-003: follow the existing SDK check's style.

## Scope
1. **Publish rule:** refuse HTML whose head lacks any of these, each non-empty after trimming: `<title>`, `<meta name="description">`, `<meta property="og:title">` and `<meta property="og:description">`. One error lists everything that is missing and shows the tags to add. Choose sensible maximum lengths, or none, and say why. Parse the HTML the way a browser or preview bot would read it: tags inside comments, scripts or the body don't count. Prefer what the Workers runtime offers over a new dependency.
2. **Tell agents first:** the `publish_artifact` tool description, `workers/api/README.md` and `scripts/agent-publish`'s help say what is required, with a short example.
3. **robots.txt:** let the common link-preview bots fetch `/a/`, and keep everyone else disallowed. Cite each bot's own documentation for its user-agent token and for whether it obeys robots.txt. Where you can't verify one, say so.
4. Update the smoke's test pages and everything else that publishes, so that they pass the rule. The smoke checks the new robots.txt.
5. R-0003: record the rule and the robots.txt change.

## Non-goals
- **No preview image.** `og:image` needs an absolute URL, and the platform can't host an image for an artifact yet. The executive will include that in the increment 2 design.
- No `og:url` (the link isn't known before publishing), no injection, no change to artifacts that are already published, and no change to the CSP.

## Acceptance criteria
1. Tests over HTTP and MCP: each tag missing, empty, only in a comment, only in a script and only in the body is refused, with an error that names it. Attribute order, quoting, letter case and character references don't cause false refusals.
2. A page built from the documented example publishes.
3. Planting a defect in each rule makes a test fail.
4. robots.txt allows the listed bots to fetch `/a/` and disallows others, checked by a test that applies the robots.txt matching rules.
5. `scripts/ci-local` passes, and CI is green.
6. **After merge:** the deploy's smoke passes, and a live robots.txt fetch shows the change.

## Dependencies
None. T-0027 is in progress and has its own page; don't edit it.

## Reviewer definition of done
Try to get a page without usable metadata published, and try to get valid pages refused. Plant defects. Check that robots.txt doesn't open anything beyond `/a/` for the listed bots. Blocking: a false refusal of ordinary valid HTML, a bypass by ordinary mistakes, a weaker `noindex`, or tests that don't fail on the defect.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Deliberate evasion by a publisher is out of scope: this rule helps publishers and is not a security control. Merge only after the executive relays a passing verdict.

## Changes
- 2026-12-08 (executive, after review round 1): the rule no longer depends on where the head ends. Deciding that without a document tree caused false refusals and slow checks, and the rule only helps publishers avoid mistakes. This replaces the head and body parts of scope item 1 and criterion 1:
  - Each of the four tags must appear at least once with non-blank content, anywhere in the document except inside a comment, a raw-text element such as a script or style, or (for `<title>`) an SVG. A tag in the body or in a template counts. If a tag appears more than once, one non-blank copy is enough.
  - Blank means empty or only whitespace, including numeric references and `&nbsp;`. Other named whitespace references are out of scope.
- 2026-12-08 (executive, after review round 2): a page is refused only when the parser read all of it and a tag is missing or blank. If the runtime's parser gives up partway, the page is accepted, because this rule helps publishers and isn't a control. Checking stops as soon as all four tags are found. A page that hides its tags behind, or is missing them among, tens of thousands of labelled SVG elements may take longer to check; that is accepted.
- 2026-12-08 (executive): accepted risk. If an old viewer version answers the smoke's single robots.txt request during the first deploy, the smoke fails and both Workers roll back. The executive would then have the deploy run again. No new wait is added for this one-time change.
