---
task: T-0002
reviewer: reviewer
verdict: fail
---

Reviewed 2026-12-02. Order: contract → R-0001 → result.md → `cost_model.py`. Only public pages and AWS's public price-list files (`pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/us-east-1/index.json`, no auth) were used. Scratch files live outside the repo. I did not modify the work under review.

**Summary.** The arithmetic is correct and reproducible, and most prices match their sources. The direction of the recommendation (Cloudflare is cheaper at Growing) survives my checks. Three things are wrong, though, and the founder would rely on all three:

- one price-table fact is wrong (the Dynamic Workers charge)
- the report's main scaling argument ignores a published AWS option that roughly halves AWS's cost at 10x traffic
- a stated AWS disadvantage (wall-clock billing) is contradicted by the report's own cited source

These are small text and sensitivity fixes, not a rewrite.

## Criteria

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| 1 | Every price cited with URL and date; unverified items labelled | **Fail (one error, two omissions)** | 26 of 27 spot-checked prices match (table below). The exception is Dynamic Workers: R-0001:42 and :181 say the $0.002/Worker/day charge is "not yet active", but [S6] says "Starting May 26, 2026, Dynamic Workers created daily are billed". Assumptions A1–A15 are clearly labelled, and V/A tags in `cost_model.py:43-82` match. |
| 2 | Cost tables for all tiers, workloads and providers, recomputable | Pass | `python3 -I experiments/T-0002/cost_model.py` reproduces R-0001 §4.1–4.3 exactly (every cell compared). My independent recompute of Growing (my own formulas, contract tiers plus A1–A15) gives **CF $190.65 and AWS $643.95**, matching. W6 = $0 because it is deferred, which the contract allows ("may be 'defer'"). |
| 3 | Placement per workload per provider with risks | Pass | R-0001 §5 table, all 7 workloads. |
| 4 | Isolation assessed per provider | Pass | §6: browser-side model (same on both) plus server-side boundary, secrets, maturity and unit cost per provider. Unverified items (Containers VM boundary, MicroVM GA) are labelled. |
| 5 | Facts, assumptions and recommendations separated; open questions listed | Pass with issues | Structure is correct (§3.1 / §3.2 / §5–7 / §9). However, two claims rated "High" confidence or used as the core argument are incomplete; see Blocking B2 and B3. |
| 6 | ~2,500 words or fewer plus tables | Pass | `grep -v '^\|' docs/research/R-0001-cloud-economics.md \| wc -w` → 1391. |

### Price spot-checks (retrieved 2026-12-02)

| Item | Report | Source says | Result |
|---|---|---|---|
| Workers Paid minimum | $5/mo, no egress | "$5 USD per month … no additional charges for data transfer (egress)" [S1] | Matches |
| Workers requests / CPU | 10M + $0.30/M; 30M ms + $0.02/M ms | Same [S1] | Matches |
| Workers cache hits billed per request | Yes | Footnote 4 [S1] | Matches |
| R2 storage / Class A / Class B / free tier / rounding | $0.015; $4.50/M; $0.36/M; 10 GB, 1M, 10M; round up | Same [S3] | Matches |
| D1 rows read / written / storage | 25B + $0.001/M; 50M + $1.00/M; 5 GB + $0.75 | Same [S1] | Matches |
| DO requests / duration | 1M + $0.15/M; 400k GB-s + $12.50/M GB-s, 128 MB, rounded up | Same [S1] | Matches |
| DO SQLite storage | 5 GB + $0.20/GB-mo, billing from Jan 2026 | Same [S1] | Matches |
| Queues | 1M + $0.40/M, about 3 ops/message | Same [S1] | Matches |
| CF Observability | 50 GB + $0.25/GB; 10 GB-mo + $0.10; effective 2026-12-01 | Same [S4] | Matches |
| Containers | Memory, CPU, egress rates | Same [S1] | Matches |
| CF for SaaS | 100 included, $0.10 each, 50k max, wildcard Enterprise-only | Same [S7] | Matches |
| **Dynamic Workers creation charge** | "this charge is not yet active" | "Starting May 26, 2026 … are billed"; startup CPU is also billed | **Differs** |
| Lambda arm GB-s | $0.0000133334 | Durable functions example: "31,600,000 × $0.0000133334" (Arm, 1 GB) [S9] | Matches |
| Lambda requests / free tier | $0.20/M; 1M + 400k GB-s | Same [S9] | Matches |
| Lambda tenant isolation | $0.000167 per environment per GB | "200K * $0.000167 … = $33.4" [S9] | Matches |
| Lambda MicroVMs | $0.0000276944/vCPU-s; $0.0000036667/GB-s | Same [S9] | Matches |
| API Gateway HTTP API | $1.00/M (first 300M) | `USE1-ApiGatewayHttpRequest` 0.0000010000, publication 2026-11-23 | Matches |
| CloudFront DTO US | 1 TB free, then $0.085 (next 9 TB) | Same; $0.080 after 10 TB [S12] | Matches |
| CloudFront HTTPS requests | $0.0100 / 10k; 10M free | Same [S12] | Matches |
| CloudFront Functions | $0.10/M; 2M free | Same [S12] | Matches |
| SaaS Manager | 10 free; $20 for 11–200; $0.10 above 200 | Same; AWS's own example 4 confirms A15's reading [S12] | Matches |
| CloudFront flat-rate prices | $0 / $15 / $200 / $1,000 | Same [S13]; multi-tenant distributions unsupported [S14] (I fetched the full page) | Matches (but see B2) |
| S3 Standard storage / PUT / GET | $0.023; $0.005/1k; $0.0004/1k | `TimedStorage-ByteHrs` 0.023, `Requests-Tier1` 0.000005, `Requests-Tier2` 0.0000004 (2026-11-29). The S3 Standard PUT rate is now confirmed directly, which closes the author's limitation note | Matches |
| DynamoDB on-demand | WRU $0.625/M; RRU $0.125/M; $0.25/GB after 25 GB | Same (2026-11-25) | Matches |
| SQS (A12) | $0.40/M | `Requests-RBP` 0.0000004 | Matches (can be promoted from assumption to fact) |
| CloudWatch Logs storage (A12) | $0.03/GB-mo | Same | Matches |
| CloudWatch Logs ingest | $0.50/GB, "no included allowance" (R-0001:162) | $0.50 matches. The CloudWatch pricing page examples show "log data ingestion (0 to 5 GB): = $0", which is a 5 GB free tier (seen through search excerpts only) | Rate matches; "no allowance" is probably wrong (impact about $2.50) |

Not checked: Workers for Platforms, Universal SSL depth, Aurora DSQL, A11 EC2 egress.

### Arithmetic

- **Headline per-view costs check out.** CF: 5 × $0.30 + 5 × $0.02 + 1 × $0.36 = **$1.96 per M views**. AWS PAYG: 5M requests × $0.01/10k = $5.00, plus $0.50 Functions, plus 200 GB × $0.085 = $17.00, plus $0.40 S3 GET = **$22.90 per M views**. The page size behind this is assumption A2 (200 KB per view), which is labelled. Bandwidth is 74% of the AWS figure, so the AWS number scales linearly with page size; the CF number does not depend on it.
- **Growing tier.** Independent recompute: CF = 59.16 + 11.08 + 7.35 + 17.85 + 12.50 + 8.24 + 26.80 + 2.67 + 40.00 + 5 = **$190.65**. AWS = 150.00 + 31.24 + 78.67 + 40.00 + 82.96 + 4.80 + 20.50 + 67.12 (DynamoDB) + 26.10 + 83.32 (CloudWatch) + 8.24 + 50.00 + 1 = **$643.95**.
- **10x sensitivity.** With tiered DTO ($0.080 after 10 TB), PAYG CloudFront for 100M views is about $2,150. The report's ≈ +$2,061 is consistent with that.

## Adversarial checks

1. **CloudFront flat-rate at scale (affects the headline).** From [S13] and [S14], fetched in full:
   - Plans have "no overage charges, regardless of how much you exceed your allowance"; allowances "are not hard limits".
   - Premium is $1,000 for 500M requests / 50 TB, configurable up to $10,000 for 6B / 600 TB.
   - The only blocker the report cites, multi-tenant distributions, does not apply to its own W2 design ("Single standard CloudFront distribution with wildcard alternate domain", R-0001:157). That is a standard distribution on one apex, and the plan quota is "Apex-level domains per plan: 1".
   - At 10x (100M views = 500M requests, 20 TB), Premium caps CDN cost at **$1,000**, against the report's ≈ $2,061 increment. Effective flat-rate cost is about **$8–10 per M views** (Business $200 / 25M views; Premium $1,000 / 100M views), not $22.90.
   - At the Growing tier, the report's conclusion is correct: PAYG $128 is cheaper than Business at $200.
   - Caveats: CSP via custom response-header policies needs Business or higher, and accounts still on the AWS Free Tier are ineligible.
2. **Lambda Web Functions (same page as [S9]).** They bill "active CPU time", not wall time ($0.30/M requests; $0.0000276944/vCPU-s; $0.0000036667/GB-s memory). AWS's own Example 2 is an "I/O-heavy API backend". This contradicts R-0001:156 ("wall-clock billing penalizes I/O-bound MCP calls") and A10 as a structural AWS disadvantage.
   - My estimate for W1+W5 at Growing, using the report's own CF CPU assumptions (5 ms per API call, 2 ms per state op) plus 4 always-on 0.5 GB environments: about **$75**, replacing about **$236** of API Gateway + Lambda.
   - That puts AWS Growing at about **$483**, close to the report's $494 lower bound but reached legitimately.
   - GA status and whether a separate endpoint charge exists were not verified.
3. **The "Function URLs behind CloudFront" sensitivity (R-0001:146) is mis-stated.** CloudFront HTTPS requests cost $0.0100/10k = $1.00/M, the same as the API Gateway HTTP API. The 10M free requests are already used by W2's 50M. Routing 150M API/state requests through CloudFront therefore adds about $150, and nothing is saved. $494 is reachable only with direct Function URLs (no CloudFront) or with Web Functions.
4. **Log pricing is asymmetric.** AWS is modelled on Standard logs at $0.50/GB with no free tier. The report itself lists Infrequent Access at $0.25/GB (R-0001:56), and the CloudWatch pricing page shows 5 GB free. Using IA would cut AWS W7 logs from about $83 to about $41.
5. **Durable Objects duration** (50 ms per op, no idle billing) is consistent with [S1]: "idle and eligible for hibernation are not billed for duration". This is reasonable for request/RPC objects and WebSocket Hibernation. It is not checked for objects that hold timers or non-hibernatable sockets.
6. **Net effect on the conclusion.** With fair AWS options (Web Functions plus the cheaper of PAYG or flat-rate CDN, plus IA logs), AWS Growing is about $440–480 against CF $191: about 2.3–2.5x, not 3.4x. At 10x traffic the CDN gap is about $1,000 against $176, not $2,061 against $176. Cloudflare stays cheaper, but the "number that grows with success" argument is about half as strong as stated.

## Alignment

- **AP-010.** Covered: idle cost, unit economics, scale, security, ops, agent operability; AWS familiarity is treated as non-binding. But the AWS-side optimizations that are published on the cited pages were not applied (B2, B3), so the comparison is not yet like-for-like.
- **AP-004.** Ops effort is compared qualitatively (§7). Engineering time is not costed, which is disclosed.
- **AP-001.** Hosting lock-in (Durable Objects) is accepted and flagged, OpenTelemetry export is recommended, and the S3-compatible layer is noted. OK.
- **AP-005 / scope item 1.** "Auth-provider integration cost if it differs materially" was not researched; it is listed as open question 5. Cognito (AWS-native) versus a mandatory third-party IdP on Cloudflare could be a material cost difference. This is a gap, but it is disclosed.
- **AP-025.** No resources created. The spend-cap question is raised (§9 Q7). OK.
- **Third provider.** Not costed; justified in one sentence as the contract allows.
- **No scope creep.** `experiments/T-0002/` is an offline throwaway model.

## Blocking issues

- **B1. Dynamic Workers billing status is wrong.** R-0001:42 and :181 say the per-day creation charge is "not yet active". [S6] says it has been billed since May 26, 2026, and that startup CPU is also billed. Correct both, and the "Low" confidence note in §8. The cost impact today is nil (W6 is deferred), but it is a wrong fact in the verified-prices table.
- **B2. CloudFront flat-rate is dismissed in the scaling argument.** It applies to the report's own W2 design. Required changes:
  - add it to the 10x sensitivity (Premium $1,000, no overage)
  - qualify the §1 headline ("$23 per million … the number that grows with success") with the flat-rate effective rate (about $8–10 per M views)
  - correct R-0001:147, which implies flat-rate is blocked for the main distribution; only SaaS Manager customer domains need a separate PAYG distribution
- **B3. The wall-clock billing claim is contradicted by [S9].** Lambda Web Functions bill active CPU. Required changes:
  - add Web Functions as an AWS W1/W5 placement option, or explain why not (for example GA status or endpoint model)
  - include a sensitivity line for it
  - fix R-0001:146 (Function URLs *behind CloudFront* save nothing; only direct URLs do)
  - restate the AWS Growing range accordingly (about $480–644)

## Suggestions

- Use CloudWatch Logs Infrequent Access ($0.25/GB) and the 5 GB free tier for AWS W7, or state why Standard is required. Remove "no included allowance" (R-0001:162).
- Promote SQS $0.40/M and CloudWatch storage $0.03/GB-mo from assumptions to verified facts. Drop the S3 PUT caveat in result.md, since `Requests-Tier1` is confirmed for S3 Standard.
- Add a short note that the AWS per-view cost scales with page size (A2) and Cloudflare's does not, plus a 50 KB / 1 MB sensitivity. This is the single most decision-relevant assumption.
- Give a one-line estimate for the auth/IdP cost difference (Cognito against a typical third-party IdP at Small and Growing MAU), or explicitly mark scope item 1's auth clause as not met.
- §8 rates "the per-view static cost difference" as High confidence. Downgrade it to Medium, or qualify it as "PAYG list price", until B2 is addressed.
