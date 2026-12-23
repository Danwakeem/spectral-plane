---
id: T-0239
title: "Tell the founder when something is being abused"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
The founder (2026-12-23): "Write the rate limit and abuse alert tasks". Cloudflare's article describes a stolen token used for ten hours with nobody told. Today, if a publish key were stolen or someone hammered sign-in, nothing would tell the founder. This task makes a small daily record of the signs and puts it where the founder looks. It follows T-0238 (the rate limit), whose refusals are one of the signs.

## Scope
1. **What is counted**, per day (UTC), as numbers only, never a secret, a request body or a client address in full: requests refused by the rate limit, per credential id and for unauthenticated clients in total; failed credential checks (`401`) in total; failed sign-in callbacks; a credential's requests far above its own recent days. Counted cheaply (say the D1 writes a day at our real traffic and at an attack; a counter that an attacker can make expensive is itself a problem: bound it).
2. **Where the founder sees it.** Decide from what exists, and say why: the app (a notice on **Access** next to the key or agent it concerns: "Limited 412 times yesterday", visible to that credential's owner, which helps every person, not only the founder), and for service-wide signs a founder-only place. Do not add an email or push product (a new Cloudflare or outside product needs the founder: propose it in `result.md` if you think it is needed, do not build it).
3. **The daily check** in the existing nightly cron (`scheduled` in `workers/api/src/index.ts`): compares yesterday with thresholds written in one place in the core, and records what crossed. No timers.
4. **What the person can do about it**: the notice sits next to the existing Revoke action; no automatic revoke in this task (say in `result.md` whether one is advisable, and its risk of locking a person out).
5. **Docs:** `workers/api/README.md`; a proposed paragraph for `infra/MANUAL.md` ("what to do when a notice appears": revoke the key, rotate, check Access) in `result.md`.
6. **Tests** (workers project): the counts for each sign; the notice appears for the owner and not for anyone else; nothing secret is stored; the cron's comparison. One assertion in the existing React test of Access if the notice is in the app.

## Constraints
No new product, charge or resource. Add-only migration. No `useEffect`, no timers in product code. Counts are kept 30 days and then removed by the cron.

## Acceptance criteria
- Scope 1 to 4 hold, each shown by a test that fails without the change.
- `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, `npx vitest run --project workers`, alone `npx vitest run --project smoke`, and the touched browser test pass.

## Budget / stopping condition
Medium. Blocked until T-0238 is merged. Stop and report if a useful alert cannot be shown without a new product.

Review rounds: 0
