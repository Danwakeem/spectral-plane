---
id: T-0040
title: Let an agent add a preview picture to a published page, served at speck.page/i/
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-002, AP-009, AP-014, AP-017, AP-025]
---

## Objective
When someone shares a page's link in a chat app, the preview shows a picture the publishing agent chose, as well as the title and description. An agent with a publish key adds a PNG or JPEG to its page, gets back an address at `https://speck.page/i/<imageId>`, and names it in the page's `og:image`. This is Task E of `docs/research/R-0005-init003-increment2-design.md` (§10), option A (FDN-031), designed in §7.

## Rationale
T-0028 added share metadata, and pages can now be updated at the same link (T-0033), which is what makes option A work: publish, add the image, then update the page to name it (§7.2). The founder's test in Apple Messages showed the title and a generic icon, but no description and no picture. Previews are how pages get read when shared.

## Relevant decisions
- R-0005 §7 (7.1 to 7.6) and §10 "For every task" and "Task E" are the design. Where this contract is silent, R-0005 decides. If they conflict, stop and report it.
- FDN-031: option A, publisher-supplied images. Any of our publish keys may act on any page whose ID its holder has. The `e2e` rule (R-0005 §4) applies.
- **Rollback floor (§7.6).** Once images are switched on for any key other than `e2e`, neither Worker may go back to a version without the image reader (`/i/` in the viewer, `resolveImage` in the API). Document this in `workers/api/README.md` beside the manual rollback steps.
- The flag `spectral-preview-images` gates adding only. The reader has no flag. Flags fail closed (R-0003 §3.5).
- Accepted bytes: 1 to 500,000 bytes beginning with the PNG or JPEG signature. The type comes from the bytes, never from the caller. No SVG.
- The CSP doesn't change. A page can't load `/i/` itself.
- AP-009: one capability in `packages/core`, with HTTP and MCP as thin adapters. AP-014: files in R2, rows in D1. AP-017: tests exercise meaningful behaviour. R-0003 §3.5: migrations only add, and run before the code.
- FDN-031 decision 2: only the executive runs `scripts/agent-artifact` against production. FDN-027: no timers in product code.
- Lessons from T-0035 and T-0036 for `agent-artifact`: strict reply-shape checks, no response bodies printed, safe file handling. The MCP adapter must parse each body once, because the CPU limit is tight for large bodies (T-0036 review).

## Scope
- Migration `0004` (`images`, §7.3).
- `addPreviewImage` with `POST /v1/artifacts/{id}/images` and MCP `add_preview_image`, behind `spectral-preview-images`.
- `resolveImage` RPC and the viewer's `/i/<imageId>` route (no flag), with the full security header set, for `GET` and `HEAD`.
- `robots.txt`: preview bots may read `/a/` and `/i/`, everyone else nothing.
- The nightly clean-up also deletes `e2e` images' rows and files.
- `scripts/agent-artifact image ID FILE`.
- Docs: §7.4 (what the agent adds, including `og:url`, and advice to strip location data), the rollback floor, `workers/api/README.md`, `workers/view/README.md` and the affected R-0003 sections.
- The smoke's image checks (criterion 8).
- A "real preview check" doc in `workers/view/README.md` covering WhatsApp and Apple Messages: what the founder pastes, and what counts as a pass.

## Non-goals
No screenshots or generated images (option C), no shared card (option B), no image resizing or validation of dimensions, no change to the CSP, and no listing of a page's images. Don't remove `spectral-revise` (Task F).

## Threat model
In scope:
- Content served from `/i/` that a browser could run: SVG, HTML disguised as an image, a polyglot PNG, a caller-supplied type.
- Images outliving their page's take-down.
- An image readable through another page, or across the `e2e` boundary.
- The flag being off or unreachable while pages that name images must keep working.
- A rollback of the first deploy.
- The clean-up deleting a non-`e2e` image.
- A deploy whose smoke silently skipped the image checks but still ended green. Stale runs end green, so a green colour alone proves nothing.
- Oversized or malformed input, and the CPU cost of a 500 KB base64 body over MCP.

Out of scope:
- A misleading but valid picture. Only key holders can add one, and a page could mislead just as well.
- Location metadata in an uploaded photo. This is a docs warning only.

## Acceptance criteria
1. An added PNG and JPEG are served with exactly their bytes and type and the full header set, for `GET` and `HEAD`.
2. Refused: SVG, HTML, GIF, an empty file, bad base64, and 500,001 bytes. 500,000 bytes is accepted.
3. A PNG with HTML after its header, opened directly in Chromium, runs nothing.
4. Taking the page down turns its images into the usual 404, and putting it back restores them.
5. The CSP is unchanged, and a page still can't load `/i/` (browser test).
6. `robots.txt` allows the preview bots `/a/` and `/i/` and nothing else, and everyone else nothing.
7. The clean-up deletes the rows and the R2 files of `e2e` images, and none of a page not created by `e2e`. Increment 1's clean-up and the one now in production, copied into a test, still work with images present.
8. **The viewer's first deploy.** Before checking images, the smoke waits, for at most 60 seconds, for 3 new `robots.txt` answers in a row. It then adds an image to its own page (confirmed by the run's nonce, as in T-0036), requests the `/i/` address, and checks the status, bytes, type and headers. The only answer it may pass without checking is "switched off" to adding the image, which prints `smoke: image: OFF, not checked`.
9. **Real previews, after the rollout.** The founder pastes a made-up page's link into WhatsApp and into Apple Messages without sending it. The preview shows the title and the picture. Record the result in `result.md` or a follow-up note. LinkedIn stays unverified, and the docs say so.
10. **The first deploy can be rolled back.** With the flag on for `e2e` only, every other key is refused an image and nothing is stored. With migration `0004` applied and an `e2e` page that names an `/i/` address, the viewer and API code from before this task, kept as a test fixture, still serves the page's exact bytes and answers `/i/` with the usual 404.
11. **Images can be stopped without breaking pages.** A non-`e2e` page names its image. With the flag off, and again with PostHog unreachable:
    - adding an image is refused and nothing is stored;
    - the page and its image are still served with exactly their bytes, for `GET` and `HEAD`;
    - taking the page down makes both a 404, and putting it back restores both.
12. MCP `add_preview_image` with a 500,000-byte image parses its body once. Record its CPU time in Node in `result.md`, next to a plain `JSON.parse` of the same body.
13. `scripts/ci-local` passes, CI is green, and the work-check job stays under 9 minutes. After the merge, the deploy log shows that the image checks really ran, and isn't just green.

## Dependencies
None. Before the merge, the executive creates `spectral-preview-images` (off) and targets `e2e`. The executive rolls it out to everyone only after criterion 13's deploy log is confirmed. From then on the rollback floor applies.

## Reviewer definition of done
Work through the threat model as correctness testing:
- Can anything served from `/i/` run in a browser?
- Does an image outlive its page's take-down?
- Can an `e2e` key read or add across the boundary?
- Does the clean-up delete anything it shouldn't?
- Can turning the flag off or a rollback break a page that names an image?
- Could the smoke pass without checking an image?

Blocking: any of these, a break in an existing link, or an unmet criterion other than 9, which comes after the rollout.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if it needs a new Cloudflare resource, permission or credential: the existing R2 bucket and D1 database are expected to suffice.

## Changes
none
