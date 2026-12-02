---
task: T-0002
reviewer: reviewer
verdict: fail
---

Reviewed revision 2 on 2026-12-02 at `5334481` on `t-0002-cloud-economics`. `git status --short --branch` showed a clean worktree ahead of `origin/main` by one commit before this review. `git diff --check origin/main...HEAD` produced no output; the diff adds the report, offline model, result and revision 1 verification, and changes only the contract status. Public sources only; no account access or provisioning.

## Criteria

File references below use **R-0001** for `docs/research/R-0001-cloud-economics.md` and **model** for `experiments/T-0002/cost_model.py`.

| # | Verdict | Evidence |
|---|---|---|
| 1. Price sources, dates and assumptions | Pass for prices spot-checked | R-0001:40–93,284–302 identifies dated sources and separates assumptions. The Dynamic Workers, CDN, Web Functions and CloudWatch price checks below match the quoted rates. The current runtime claim is a separate factual failure under criteria 3 and 5. |
| 2. Tier/workload coverage and arithmetic | Pass for the stated model | `python3 -I experiments/T-0002/cost_model.py` reproduced all 66 Markdown table rows of §4 exactly (ordered list comparison). Cloudflare/AWS: Idle **$5.00/$0.50**, Small **$5.15/$1.38**, Growing **$190.65/$438.06**. Independent arithmetic below reproduced both Growing totals. W6 is $0 by explicit deferral (R-0001:116,212; contract:34). These are modeled costs, not AWS bill predictions. |
| 3. Placements and risks | Fail on a decision-relevant caveat | R-0001:203–215 covers W1–W7 on both providers and uses a common OIDC option. W1's runtime constraint is stale (R-0001:207; see blocker). |
| 4. Untrusted code isolation | Pass for research scope | R-0001:217–236 assesses separate browser origins and scoped credentials for both providers, then compares server-side trust boundaries, secret handling and maturity. It explicitly defers implementation; this is not an isolation test. |
| 5. Facts, assumptions, recommendation and open questions | Fail on evidence behind the recommendation | R-0001:38–93 and :250–282 separate these sections and list eight founder questions. The cost comparison is appropriately secondary at the two lower modeled tiers, but the categorical runtime argument and question 8 use contradicted facts (see blocker). |
| 6. Length | Pass | `grep -v '^|' docs/research/R-0001-cloud-economics.md \| wc -w` returned `1479`. |

### Revision 1 blockers rechecked

- **B1 resolved — Dynamic Workers.** [Cloudflare pricing (S6)](https://developers.cloudflare.com/dynamic-workers/pricing/) says daily creations have been billed since **May 26, 2026**; 1,000 included per month, then $0.002 per Dynamic Worker per day, keyed by ID and code. CPU includes startup and execution. R-0001:54,212,233–234 now reflects that; no impact on totals with W6 deferred.
- **B2 resolved for the modeled W2 design — CloudFront choice.** [AWS flat-rate prices (S13)](https://aws.amazon.com/cloudfront/pricing/) and the [developer guide (S14)](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html) confirm Free $0 at 1M requests/100 GB, Business $200 at 125M/50 TB, Premium $1,000 at 500M/50 TB, included CloudFront Functions and S3 credits, and no overage charge (not a throughput guarantee). One attached Route 53 zone may be covered; multi-tenant distributions aren't eligible. Under A18 (one eligible standard wildcard distribution; separate PAYG distribution for customer domains), Idle's 500 requests/0.02 GB and Small's 500k/20 GB fit Free. PAYG CDN meters are also $0 there; Free wins on DNS/storage credits. Growing's 50M/2,000 GB is cheaper on PAYG than Business ($127.76 vs $188 net). At 100M views/200 KB, 500M requests/20 TB fit Premium and the AWS total is $1,336.55. At 100M views/1 MB, the published 1.25B/125 TB Premium option covers the model and totals $2,586.55. R-0001:21–25,93,111–127,191–201 now reflects the plan trade-off. Wildcard eligibility was not tested on an account.
- **B3 billing resolved; runtime caveat remains blocking.** [AWS Lambda pricing (S9), Web Functions Examples 1–2](https://aws.amazon.com/lambda/pricing/) confirms active CPU, not wall-clock duration, at $0.0000276944/vCPU-s, consumed memory over environment lifetime at $0.0000036667/GB-s, $0.30/M requests, plus data transfer. The [first-party October 12 launch](https://aws.amazon.com/blogs/aws/announcing-aws-lambda-web-functions-for-fast-consistent-web-app-performance-anywhere/) agrees with the cited [S15 mirror](https://luciansystems.com/announcing-aws-lambda-web-functions/) on 128 concurrency, five launch regions, and Node.js 24/arm64 **at launch**. Current runtime support differs. R-0001:118–130 now compares the three compute choices and correctly assigns equal marginal *request* prices to Growing PAYG CloudFront HTTPS and API Gateway ($1/M with W2 using the free requests; [S12](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/), [S10](https://aws.amazon.com/api-gateway/pricing/)).

### Independent arithmetic (USD/month)

| Revised figure | Recalculation |
|---|---|
| Growing CloudFront PAYG $127.76 | With the model's 1,024 GB allowance: `(2,000 − 1,024) × .085 + 40M × $1/M + 48M × $.10/M`. |
| Growing Business $188.00 net | `$200 − 500 GB × $.023 − $.50` for S3 credit and attached DNS zone. Replacing PAYG gives `$498.30` on Web Functions. |
| Web Functions CPU $10.80 | `(30M × .005 + 120M × .002) × .0000276944`. |
| Web Functions memory $19.01 | `4 × .5 × 2,592,000 × .0000036667`. The 0.5 GB is assumed consumption, not a configured memory size. |
| Web Functions requests $45.00 | `150M × $.30/M`, with no free tier assumed. |
| CloudWatch IA ingest $38.05 | `(157.2 − 5) × .25` ([S16](https://aws.amazon.com/cloudwatch/pricing/), Example 2). The report displays 157 GB rounded. |
| Growing AWS $438.06 | Sum of Web compute/requests, CDN, IA ingest and storage, DynamoDB, API egress, Event Functions jobs, S3, customer domains, SQS and DNS, using unrounded meter costs. |
| Growing Cloudflare $190.65 | `59.16 + 11.08 + 7.35 + 17.85 + 12.50 + 8.24 + 26.80 + 2.668 + 40 + 5`. |

## Adversarial checks

- **Compute choice can flip without a language change.** In a read-only `python3 -I` / `runpy.run_path` check of `best(aws_variants(dict(TIERS["Growing"], E=e)))`, 4 always-present environments gave Web Functions/PAYG **$438.06**, 7 gave Web Functions/PAYG **$452.31**, and 8 switched the winner to direct Function URLs/PAYG **$453.25**. The base decision depends on measured memory consumption and environment lifetime (R-0001:91,270; model:143–152), not just request count.
- **Free-plan request boundary.** In the same check, holding other Small-tier inputs fixed and changing `V` from 200,000 to 200,001 switched from flat Free (**$1.42**) to PAYG (**$2.03**): 1,000,000 versus 1,000,005 requests. This is the model's sustained-usage cutoff, not an AWS hard traffic limit. If the account is ineligible for flat rate, §4.2's direct-URL/PAYG fallback still beats Cloudflare at Idle and Small ($1.00 and $1.99).
- **Both edge events priced separately.** R-0001:208 describes CloudFront Functions rewriting the request and setting CSP on the response. The [event structure docs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/functions-event-structure.html) separate those events and S12 counts each invocation; model:156 budgets one invocation per HTTPS request. A second invocation on every Growing request costs another $5 on PAYG. PAYG still wins against Business.

## Alignment

AP-010/AP-004: AWS is cheaper at **Idle and Small**, not proven cheaper at every point below Growing. The Growing base difference is about $247/month; R-0001:16–28,250–265 and `result.md:25–37` weigh operational surface and Durable Objects fit alongside that secondary cost argument. These are qualitative judgments, not measured ops savings. The recommendation can still stand, but only with an accurate account of runtime options. AP-001/AP-014: OpenTelemetry, S3 compatibility and Durable Objects lock-in are identified. AP-002/AP-008: the report separates artifact origins and defers server-side execution. AP-005: the same external IdP can be used on either platform; the Growing auth bill is outside the estimates (R-0001:215). AP-025: the report is research, not a selection or authorization.

## Blocking issues

1. **The founder-facing AWS runtime constraint is out of date.** R-0001:59,207,247,263,282, `result.md:33,79,129` and model:110 present Node.js-only as current, and the verified-prices table specifies Node.js 24 only. The [current AWS runtime table](https://docs.aws.amazon.com/lambda/latest/dg/web-functions-runtimes.html) lists **Node.js 24 and 26 supported, Python 3.15 in public preview**. AWS [announced Python preview](https://aws.amazon.com/about-aws/whats-new/2026/11/aws-lambda-python-315/) and [Node.js 26 support](https://aws.amazon.com/about-aws/whats-new/2026/11/aws-lambda-nodejs-26/) on November 20, before this report's retrieval date. Keep the narrower production finding (Node.js is the only non-preview language today; AWS advises against production use of preview runtimes), distinguish it from launch history, and update the recommendation and founder question accordingly. This does not invalidate the arithmetic; it changes what the founder can consider for the language benchmark and the MVP.

## Suggestions

- Clarify how the AWS placement delivers CSP, then price either the two edge events or a response headers policy where available. In §6 call `sandbox` a CSP directive, not a separate header. At Free, don't assume a live DynamoDB lookup in the viewer function: [S14](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html#pricing-plan-features) shows neither network calls nor KeyValueStore on Free; a deterministic host-to-prefix rewrite does not need those features.
- `model:174–178` stops charging PAYG transfer past 50 TB. For the report's 100,000 GB edge case, `meter_cost(AWS, "cf_gb", 100000)` returned **$4,060.16** instead of **$6,988.16** with S12's next $0.060/GB tier under the model's unit convention. This does not change the selected flat Premium variant or reported best total; complete the rate or explicitly limit the PAYG comparison. Also make the GB/TB conversion explicit; S12's examples use 1,000 GB for the first TB.
- Distinguish AWS's documented scale-to-zero capability ([Web Functions overview](https://docs.aws.amazon.com/lambda/latest/dg/web-functions.html)) from assumed environment lifetimes at nonzero load (A16). If latency or memory affects the choice, validate with later measurement; no live behavior was tested here.
