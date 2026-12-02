---
task: T-0002
author: architect
revision: 2
---

## Summary

The report is in `docs/research/R-0001-cloud-economics.md` (revision 2). The deterministic cost model is in `experiments/T-0002/cost_model.py`.

- **Cost by tier (USD/month; AWS uses its cheapest published option per tier):**

  | Tier | Cloudflare | AWS |
  |---|---|---|
  | Idle | $5.00 | $0.50 |
  | Small | $5.15 | $1.38 |
  | Growing | $190.65 | $438.06 |

  Across all AWS options I modeled, the AWS Growing range is $438–663.
- **Growing is the only tier where cost differs materially:** AWS is 2.3x Cloudflare. The sensitivity range is 1.9x at 50 KB/view to 7.0x at 10x traffic with 1 MB/view.
- **Per-view static serving:**
  - Cloudflare: $1.96 per million views, independent of page size.
  - AWS pay-as-you-go: $10–91 per million views, depending on page size.
  - AWS flat-rate: $8–10 per million views, at full allowance only.
- **Recommendation (unchanged, not a decision):** Cloudflare as the primary platform for W1–W5 and W7:
  - Workers for the control plane and the artifact router
  - R2 for objects
  - D1 for metadata
  - Durable Objects for per-artifact living state
  - Queues, Cron and Workflows for jobs
  - OpenTelemetry export for observability

  Defer W6. The reasoning now puts less weight on cost and more on operational surface, on Durable Objects' fit for living state, and on the fact that AWS's cheapest compute path at scale (Web Functions) forces Node.js.
- **Strongest counter-argument:**
  - AWS is cheaper at Idle and Small, and only about $250/month more at Growing.
  - Flat-rate plans cap AWS's CDN bill.
  - Firecracker isolation for W6, Postgres-class databases, and the founder's familiarity.
- **Confidence:**
  - High on list prices.
  - Medium on Growing totals and the per-view gap.
  - Low on preview or new items.

## Acceptance criteria

1. **Prices cited with URL and date; unverified items labeled.** R-0001 §3.1 cites [S1]–[S17], all retrieved 2026-12-02. §3.2 lists A1–A18. The `cost_model.py` price book tags each meter V or A.
2. **Cost tables cover all tiers, workloads and providers, and can be recomputed.**
   - §4.1: per-workload table.
   - §4.2: AWS totals for each compute and CDN option.
   - §4.3 and §4.4: every meter, with spot checks.
   - §4.5: sensitivity.
   - Every table row in the report appears verbatim in the script output (checked with a line-by-line `grep -qxF` loop).
3. **Placement per workload per provider, with risks.** R-0001 §5, plus the auth paragraph.
4. **Isolation assessed per provider.** R-0001 §6.
5. **Facts, assumptions and recommendations separated; open questions listed.** §3.1 is facts; §3.2 assumptions; §1, §5 and §7 recommendations; §9 lists eight founder questions.
6. **Word count.** 1,479 words outside tables.

## How to verify

```sh
python3 -I experiments/T-0002/cost_model.py   # offline; reproduces §4 tables
grep -v '^|' docs/research/R-0001-cloud-economics.md | wc -w
```

## Revision 2 (2026-12-02, after verification verdict "fail")

I checked each blocking issue against the source myself.

- **B1. Dynamic Workers. Agree; fixed.** I fetched [S6] in full. It says: "Starting May 26, 2026, Dynamic Workers created daily are billed". It also says startup CPU is billed, and that a new ID or a new code version counts as a new Worker. Corrected in §3.1, §5, §6 and §8. No cost impact, because W6 is deferred.
- **B2. CloudFront flat-rate. Agree; fixed, with one nuance.** I fetched [S14] in full. Flat-rate plans support CloudFront Functions on every tier, so the W2 design is eligible:
  - It uses one standard distribution under one apex. Treating a wildcard under that apex as "one apex" is my reading, recorded as assumption A18.
  - Only customer custom domains (multi-tenant distributions) still need pay-as-you-go.

  The model now picks the cheapest flat-rate plan whose allowance covers W2's usage. It counts the plan's S3 credit and Route 53 zone, and compares against pay-as-you-go. The results:
  - Idle and Small: the Free plan ($0).
  - Growing: **pay-as-you-go stays cheaper.** The CDN meters cost $127.76, against Business at $200 − $11.50 S3 credit − $0.50 Route 53 = $188.
  - 10x traffic: Premium caps the CDN at $1,000. This replaces revision 1's open-ended "+$2,061".

  The nuance: the reviewer's "$8–10 per million views" holds only at full plan utilization, and I state it that way in the report.
- **B3. Wall-clock billing. Agree; fixed.** [S9] prices Web Functions on active CPU, and [S15] confirms the launch and its limits (2026-10-12; Node.js 24 on arm64 only; 5 regions).
  - The model now prices three AWS compute options for W1+W5: API Gateway + Event Functions, direct Function URLs + Event Functions, and Web Functions.
  - Web Functions win at Growing, giving **AWS $438.06** (the reviewer estimated about $483). They lose at Small, because one environment kept alive all month costs $4.75 in memory.
  - Corrected claim: Function URLs *behind CloudFront* save nothing, because W2 already uses the 10M free CloudFront requests and further CloudFront requests cost $1.00/M, the same as API Gateway. Only direct Function URLs or Web Functions avoid the cost.
  - "Wall-clock billing" is now attributed to Event Functions only.
  - Web Functions being Node.js-only is added as a risk and as founder question 8.
- **Non-blocking suggestions, all addressed:**
  - CloudWatch Logs now modeled on the Infrequent Access class at $0.25/GB with the 5 GB free tier, verified in [S16]. "No included allowance" removed.
  - SQS and CloudWatch storage promoted to verified.
  - The S3 PUT caveat dropped; the reviewer confirmed `Requests-Tier1`.
  - A2 (bytes per view) flagged as the most decision-relevant assumption, with 50 KB and 1 MB sensitivities in §4.5.
  - Auth: Cognito works from either platform, and its 10k MAU free tier is verified [S17], so auth cost does not differ by platform. The Growing per-MAU rate was not verified.
  - Confidence on the per-view gap lowered to Medium.
  - Spotted myself: fixed CloudFront data-transfer tiering ($0.080 after 10 TB) and the 10%-log-sampling figures.
- **Effect on the recommendation:** the direction is unchanged, but the reasoning has changed. Cost is now a moderate argument (2.3x at Growing; AWS cheaper at Idle and Small), not the main one. §1 and §7 were rewritten to match.

## Limitations and follow-ups

- **No third provider costed** (R-0001 §2).
- **Not verified:**
  - D1 size cap
  - ACM wildcard certificates being free
  - AWS internet egress ($0.09/GB, 100 GB free)
  - Route 53 and EventBridge Scheduler prices
  - Function URLs having no extra charge
  - Web Functions scale-to-zero behavior and free tier
  - whether a wildcard counts as "one apex" for flat-rate plans
  - MicroVMs and tenant isolation GA status
  - Cognito's per-MAU price above the free tier
  - whether CloudWatch Logs IA features are sufficient
- **[S15] is a third-party verbatim mirror** of the AWS News Blog post. Its prices also appear on the first-party [S9].
- **Not modeled:**
  - real-time fan-out on AWS
  - WAF on pay-as-you-go
  - support plans
  - engineering time (AP-004)
- **Possible follow-up:** a local-only `wrangler dev` spike to validate the Durable Objects duplicate-safe list pattern and the hostname-based artifact router.
- **Process:** I could not set the contract status to `in-review` (edit permission denied). The executive should update it.

## Proposals

Decisions the founder may need to make (R-0001 §9):

1. Provider.
2. Durable Objects lock-in.
3. D1 vs Postgres.
4. Customer custom domains in the MVP.
5. IdP.
6. W6 roadmap.
7. Hard spending cap.
8. If AWS: whether Node.js-only Web Functions are acceptable before the AP-012 benchmark.

No AP or governance changes are proposed. Python is used only in a throwaway experiment, so it is not a language choice.
