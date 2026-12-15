---
id: T-0110
title: A screenshot of each page on its card in the app
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
Build task B2 of `docs/research/R-0018-app-in-react.md` (§13, item 2). After this task a card on `/next/pages` shows a real picture of the page instead of the placeholder: our screenshot of the current version, else the agent's own preview picture, else the placeholder. The founder asked for it "if it's free" and confirmed on 2026-12-15: **"The Cloudflare account is on Workers Free"**. On Workers Free, Browser Run refuses past its daily allowance (`429`) instead of billing (R-0018 §7.5).

Read first: `AGENTS.md`; R-0018 §7.3, §7.4, §7.5, §12, §13 item 2, §16; `workers/api/README.md` (the React app and images sections); `work/tasks/T-0107-app-shell-pages/result.md`; the code R-0018 cites before changing it.

## Scope
- **Before any code: re-read Cloudflare's current pages** for Browser Run (pricing, limits, the Workers binding, the screenshot Quick Action) and write in the result what each says today with its address and date. **Stop and report, building nothing that calls it, if** today's pages show any way a Workers Free account could be charged, any step that needs the founder (enabling a product, a payment method, a token permission the deploy lacks), or a binding shape that differs so much from R-0018 §7.5 that the design does not hold.
- The `browser` binding on `spectral-api` in `workers/api/wrangler.jsonc`, and `scripts/deploy-guard` (+ its test) taught it. No other new binding, Worker or product.
- An add-only migration for what R-0018 §7.5 names on `versions` (`screenshot_key`; add `preview_slot` only if this task needs it, else leave it to B3 and say so) and the cap's counters.
- One screenshot per published version, never per view: after a publish or revise succeeds, asked for in `ctx.waitUntil`; only the newest version; render and options exactly as §7.3 and §7.5 (the public address `https://speck.page/a/<linkId>`, 1200 × 630, JPEG, the deadline, **no cookie, header or credential of ours**). Never render from stored HTML.
- **Our own cap, counted in D1** (§7.5: 40 a day for the service, 10 for one account, 360,000 ms of reported browser time a day; 15,000 ms counted per call when the header is absent). Past either, no call that day. **On the first `429` (or any "limit" answer) no further call is made that UTC day** (T-0104 review, S-B2).
- Catch-up in the existing nightly cron, inside what is left of the cap. No `setTimeout`/`setInterval` (FDN-027).
- **Amended 2026-12-15 (executive, during the work):** Free allows one Quick Action every 10 seconds, so a call within 10 seconds of the last one is not made (the page waits for catch-up) and a rate-limit `429` does not end the day; only a daily-limit answer does. Because spacing without timers left the nightly run about one page a night, a second cron time (every 10 minutes) shoots at most one waiting page a run, inside the same cap. A second cron trigger is within Workers Free's limit of 5 and has no listed price.
- Storage in the existing R2 bucket at `screenshots/<artifactId>/<version>.jpg`; the previous version's file is deleted when the new one is stored. Not counted against a page's pictures.
- The fallback order of §7.4 (screenshot, else the agent's own `og:image` picture if it is one of this page's own `/i/` images, else the placeholder T-0107 built).
- `GET /_api/pages/<artifactId>/picture?v=<version>`: to the owner's session only, from R2, with §7.4's cache header and the JSON/asset header rules of T-0107; any other caller (no session, another account, a key, an unknown id) gets exactly what an unknown `/_api` picture gets. The card shows it with `alt=""`, cropped as §7.3.
- **An archived page:** the app is the owner's private view, so its card may keep showing the stored picture to the owner; **nothing new is served on `speck.page`** and `workers/view` is not touched (the public picture and the og tag are task B3). No screenshot is taken of a page that is taken down.
- A stand-in binding for tests and local development returning a fixed JPEG; no test calls Browser Run.
- Capability logic lives in `packages/core/src/capabilities.ts` and the store (AP-009); the route is a thin adapter.
- Tests: workerd tests for the cap (each limit, the 429 stop, the day roll-over), the newest-version rule, replacement on revise, the picture route's refusals; a browser test that a card shows the picture and falls back to the placeholder; `scripts/smoke` step(s) that hold in production as the house key `e2e` with no session (prove with a passing and a failing harness case). **The smoke must not depend on a screenshot having been taken**, and must not take one per deploy unless that fits well inside the cap; say what you chose.
- Docs: `workers/api/README.md`; `infra/MANUAL.md`: record the founder's plan check and the condition (free only; on any plan change the cap must be re-judged). Proposed `AGENTS.md` text in the result only.
- **No feature flag** (FDN-063). Another task (T-0109) is removing all flags in parallel: add no flag lookup and touch no flag code.
- Never change a file in another task's folder. Stage files by name. Do not modify `AGENTS.md`, `opencode.jsonc`, `.opencode/**`. Build a real `node_modules` in this worktree (`npm install`), never a link to the main checkout's.
- Out: the og:image tag and `/a/<linkId>/preview.jpg` (B3), `workers/view`, Access and Account, the search box (T-0111), `infra/*.tf`.

## Threat model
- **A charge.** The only chargeable thing here is Browser Run. On Free it refuses; our cap holds anyway, so a later move to Paid stays inside the included time. Tests show the cap cannot be passed, including by many publishes at once (count before the call, not after).
- **Rendering an untrusted page.** Only the public address is loaded, with nothing of ours attached; the picture shows only what the link shows anyone.
- **Who can read a picture.** Only the page's owner, by session. No key, no other account, no public address. The answer for a stranger equals the unknown one, byte for byte.
- **Take-down** is unchanged: this task serves nothing on the public viewer.
- **Publish and revise must not get slower or fail** because of a screenshot: it runs after the answer, and every failure of it is swallowed and counted.

## Acceptance criteria
1. A newly published page shows its screenshot on its card; an older page shows one after the nightly run; a revise replaces the picture and deletes the old file (tests with the stand-in).
2. With the cap reached, or Browser Run answering `429`, cards show the fallback, publish and revise answer as before, and no further call is made that day (tests).
3. The picture route answers the owner's session only; every other caller gets the unknown answer; no answer carries a key or another account's data (tests).
4. Zero CSP violations on `/next/pages`; every existing test passes with no assertion changed.
5. `npx tsc --noEmit -p .`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `shellcheck scripts/*`, `scripts/deploy-guard`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass. After merge: the deploy's smoke passes and the founder sees pictures on their cards.

## Budget / stopping condition
About 200 tool steps. Checkpoint with a commit if you are near a limit (AP-023). Stop and report, without working around it, on any of the stop conditions in Scope, or if the binding cannot be deployed by the existing workflow and token, or if it cannot be tested without calling Browser Run.
