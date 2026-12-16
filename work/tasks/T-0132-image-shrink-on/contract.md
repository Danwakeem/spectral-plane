---
id: T-0132
title: Turn on making pictures small
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: standard
---

## Objective
Making pictures small (T-0085, R-0014 §3) was built and left off (`IMAGE_SHRINK = { on: false }` in `workers/api/src/images.ts`) until the founder's check of Cloudflare Images. The founder said on 2026-12-15 "Yes, use Cloudflare Images", and on 2026-12-16 did the check: "I never bought images paid a plan", with a picture of the dashboard's "Activate Cloudflare Images & Stream" checkout, which the account has never completed. That checkout is the paid plan ($0.50 per 1,000 unique transformations past the allowance, charged to the account's card): it stays un-activated. Cloudflare's pricing page (read 2026-12-16, last updated 2026-10-19) says every account is on Images Free by default, 5,000 unique transformations a month, and that past the allowance new transformations return error `9422` and "You will not be charged for exceeding the limits in the Free plan."

Turn the switch on. If Images does not answer for an account that has not activated the product, the existing fallback stores the picture as sent, so nothing breaks; the post-deploy smoke line says which happened.

Read first: `AGENTS.md`; the "Images" section of `workers/api/README.md`; `infra/MANUAL.md`, "Cloudflare Images"; `workers/api/src/images.ts`; the tests that name `IMAGE_SHRINK`; the photo step of `scripts/smoke`.

## Scope
- `IMAGE_SHRINK` becomes `{ on: true }`. Nothing else in the product changes: the rule with it on, and the fallback whenever Images does not answer, are as T-0085 built and documented them.
- Tests: those that relied on the switch being off by default set it themselves or change to the new default; no test, local run or smoke run from a test calls the real Images service (the tests' stand-in only).
- `scripts/smoke`: no change to what it requires. Do NOT make the deploy smoke require a small picture (`SMOKE_EXPECT_IMAGE_SHRINK` stays unset in `deploy.yml`): whether Images answers without activation is not known until the first deploy, and a refusal must not roll the deploy back. Only correct comments that say the switch is off.
- Docs: `workers/api/README.md` (the Images section and the "deliberately off" note), `infra/MANUAL.md` "Cloudflare Images" (the switch is the code constant, not a PostHog flag, which no longer exists; record the founder's check and its date; state plainly: never press "Activate Cloudflare Images & Stream", which is the paid plan with overage rates, without a founder decision; how to turn it off is a one-line PR), the comment in `workers/api/src/env.ts`, and the MCP/tool descriptions only if they tell agents a picture must already be under 500,000 bytes (then say up to 3,000,000 bytes is accepted and made small; keep the advice that a small file is best).
- Out of scope: any change to limits, the binding, `wrangler.jsonc`, `scripts/deploy-guard`, governance files.

## Acceptance criteria
1. With the default configuration and the Images stand-in, adding a 2.5 MB photo stores a picture of at most 500,000 bytes and 1,600 pixels a side with no location data; with Images absent or failing, the behaviour is exactly today's (stored as sent up to 500,000 bytes, larger refused with the same words). Tested in workerd.
2. No test or local run reaches the real Images service; the deploy smoke's requirements are unchanged.
3. `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke` (use `--testTimeout=400000` if the machine is loaded), `scripts/deploy-guard .`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
4. `result.md`: what changed, which tests changed and why, what to read in the deploy's smoke output to know whether Images answered, and the founder's step.

## Budget / stopping condition
About 80 tool steps. Stop and report if turning it on needs anything created or enabled in Cloudflare, a token permission, or a change that could bill.
Review rounds: 1
