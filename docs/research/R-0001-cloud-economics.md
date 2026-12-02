---
id: R-0001
task: T-0002
title: Cloud economics and workload placement for the MVP primitives
author: architect
date: 2026-12-02
revision: 3 (after T-0002 verifications r1 and r2, 2026-12-02)
status: research (informs a founder decision; is not a decision)
aps: [AP-010, AP-004, AP-001, AP-002, AP-008, AP-014, AP-005, AP-025]
---

# R-0001 Cloud economics and workload placement

## 1. Bottom line

- **Below about 1M views/month, cost does not decide anything.**
  - Idle: Cloudflare **$0 on the Workers Free plan** ($5.00 on Workers Paid), AWS $0.50/month.
  - Small: Cloudflare $5.15/month on Paid (about $0 on Free if background jobs stay under 10 ms CPU, with only 1.4x daily headroom; §4.5), AWS $1.38/month.
  - The $5 is Cloudflare's Workers Paid minimum, not usage. Idle fits the Free plan with large headroom. What forces Paid is the Free plan's hard limits: 100,000 Worker requests/day per account (exceeding it returns Error 1027 for the rest of the UTC day), 10 ms CPU per invocation, and 10,000 Queues operations/day. Paid is recommended once real viewers arrive.
- **At the Growing tier:** Cloudflare ≈ **$191/month**; AWS ≈ **$438/month** when each workload uses AWS's cheapest published option. The AWS range across the options I modeled is $438–663. AWS costs about 2.3x Cloudflare, roughly $250/month more.
- **Per-view cost of static serving:**
  - Cloudflare: about **$1.96 per million views**, whatever the page size.
  - AWS CloudFront pay-as-you-go: about **$23 per million views** at 200 KB/view, $10 at 50 KB, $91 at 1 MB. Most of it is bandwidth.
  - AWS CloudFront flat-rate (no overage charges): about **$8–10 per million views**, but only when the plan's allowance is fully used. It works out more per view when under-used.
- **At 10x Growing traffic (100M views/month):** Cloudflare $367 vs AWS $1,337 (3.6x). AWS's figure assumes the flat-rate Premium plan, which caps CDN cost at $1,000.
- **Recommendation (unchanged, not a decision):** Cloudflare as the primary platform for workloads W1–W5 and W7. Defer W6 (server-side execution of untrusted code). When W6 is needed, compare isolation strength first: AWS Lambda MicroVMs or tenant isolation mode against Cloudflare Dynamic Workers or Containers.
- **What changed in revision 2:** the cost argument is weaker than in revision 1 (2.3x rather than 3.4x). The recommendation now rests as much on lower operational surface and Durable Objects' fit for living state (§5, §7) as on cost. Confidence: medium.
- **What changed in revision 3:** the AWS language constraint is narrower than stated (Web Functions: Node.js 24/26 GA, Python 3.15 preview), and Cloudflare Idle can be $0 on the Workers Free plan. Neither changes the recommendation.
- **Strongest counter-argument:** AWS isolates untrusted server-side code with Firecracker, has a mature relational option, is cheaper at Small (and at Idle unless Cloudflare runs on Free), and the founder already knows it (§7).

## 2. Scope, method and third provider

The model covers 7 workloads × 3 tiers × 2 providers. It lives in `experiments/T-0002/cost_model.py` (offline: `python3 -I experiments/T-0002/cost_model.py`). It sums each provider meter across all workloads, subtracts the included allowance once, applies list price, and splits each meter's cost across workloads in proportion to usage.

For AWS, the model prices three compute options for W1+W5 and two CDN modes for W2, and the headline uses the cheapest combination per tier. Every table in §4 is the script's output.

**Third provider: not costed.** No single alternative (Vercel, Fly.io, Supabase) covers all seven workloads. Vercel's bandwidth-metered model has the same per-view exposure as CloudFront pay-as-you-go. Fly.io Machines matter only for W6, which is deferred.

## 3. Verified facts, assumptions

### 3.1 Verified prices (all retrieved 2026-12-02, US/us-east-1 list prices)

| Provider | Item | Price / allowance | Source |
|---|---|---|---|
| CF | Workers Paid plan | $5/month minimum per account; no egress or bandwidth charges | [S1] |
| CF | Workers Free plan | $0. Daily limits: 100k Worker requests/account (Error 1027 beyond; route can fail open or closed), 10 ms CPU per invocation, 50 subrequests, 5 Cron Triggers, 100 Workers. DO: 100k requests, 13,000 GB-s, 5M rows read, 100k rows written per day; 5 GB; SQLite backend only. D1: 5M rows read, 100k written per day; 5 GB; 10 databases. Queues: 10k ops/day, 24 h retention. Workers Logs: 200k events/day, 3-day retention (observability 0.5 GB/day). R2's free tier (10 GB, 1M Class A, 10M Class B per month) applies on either plan | [S1][S18] |
| CF | Workers requests / CPU | 10M included, then $0.30/M; 30M CPU-ms included, then $0.02/M; no charge for duration (wall-clock) | [S1] |
| CF | Static assets on Workers | "Requests to static assets are free and unlimited" | [S1][S2] |
| CF | Workers cache hits | Billed at the per-request rate; CPU billed only on a cache miss | [S1] |
| CF | R2 | $0.015/GB-mo; Class A $4.50/M; Class B $0.36/M; free tier 10 GB, 1M Class A, 10M Class B; egress free; usage rounded up | [S3] |
| CF | D1 | Rows read: 25B included, then $0.001/M. Rows written: 50M included, then $1.00/M. Storage: 5 GB included, then $0.75/GB-mo | [S1] |
| CF | Durable Objects | Requests: 1M included, then $0.15/M. Duration: 400k GB-s included, then $12.50/M GB-s (billed at 128 MB, rounded up; hibernation-eligible objects not billed). SQLite rows priced as D1. Storage: 5 GB included, then $0.20/GB-mo | [S1] |
| CF | Queues | 1M ops included, then $0.40/M; about 3 ops per message | [S1] |
| CF | Observability | Paid plan: 50 GB ingest included, then $0.25/GB; 10 GB-mo storage included, then $0.10/GB-mo; 7-day retention; **effective 2026-12-01** | [S4] |
| CF | Workers for Platforms | $25/month; 20M requests and 60M CPU-ms included; 1,000 scripts, then $0.02/script | [S5] |
| CF | Dynamic Workers | 1,000 unique Dynamic Workers/month included, then **$0.002 per Dynamic Worker per day, billed since 2026-05-26**. Requests and CPU at Workers rates, but **startup CPU is also billed**. A new Worker ID or a new code version counts as a new Dynamic Worker | [S6] |
| CF | Containers | 25 GiB-h memory, 375 vCPU-min and 200 GB-h disk included; then $0.0000025/GiB-s and $0.000020/vCPU-s; egress $0.025/GB (NA/EU) after 1 TB | [S1] |
| CF | Cloudflare for SaaS | 100 hostnames included, then $0.10 each; 50k max outside Enterprise | [S7] |
| CF | Universal SSL | Covers the apex and **first-level** subdomains only | [S8] |
| AWS | Lambda Event Functions | $0.20/M requests; $0.0000133334/GB-s (arm), billed on wall-clock duration; free tier 1M requests and 400k GB-s | [S9] |
| AWS | Lambda Web Functions | $0.30/M requests; **active CPU** $0.0000276944/vCPU-s; memory $0.0000036667/GB-s for each environment's lifetime; up to 128 concurrent requests per environment; launched 2026-10-12 (Node.js 24, arm64, 5 regions at launch). **Current runtimes: Node.js 24 and Node.js 26 supported; Python 3.15 in public preview** (no SLA, "should not be used for production") | [S9][S15][S19] |
| AWS | Lambda tenant isolation / MicroVMs | Tenant isolation: $0.000167 per environment created, per GB. MicroVMs: $0.0000276944/vCPU-s, $0.0000036667/GB-s | [S9] |
| AWS | API Gateway HTTP API | $1.00/M (first 300M); 12-month free tier only | [S10][S11] |
| AWS | CloudFront pay-as-you-go | Always free: 1 TB, 10M requests, 2M Functions invocations. US data transfer $0.085/GB for the next 9 TB, $0.080/GB for the next 40 TB. HTTPS requests $0.0100 per 10k. Functions $0.10/M | [S12] |
| AWS | CloudFront flat-rate plans | Per distribution, no overage charges: Free $0 (1M requests / 100 GB), Pro $15 (10M / 50 TB), Business $200 (125M / 50 TB), Premium $1,000 (500M / 50 TB; configurable up to $10,000 for 6B / 600 TB). Each plan includes CloudFront Functions, WAF, the Route 53 zone, and S3 storage credits (5 GB / 50 GB / 1 TB / 5 TB). Limits: 1 apex domain per plan; 3 Free plans per account; not available to accounts on the AWS Free Tier; **multi-tenant distributions not supported**; custom response-header policies on Business and above only | [S13][S14] |
| AWS | CloudFront SaaS Manager | First 10 tenants free; 11–200: $20; over 200: $0.10 per tenant | [S12] |
| AWS | S3 Standard | $0.023/GB-mo; PUT $0.005 per 1k; GET $0.0004 per 1k | [S11] |
| AWS | DynamoDB on-demand | WRU $0.625/M; RRU $0.125/M; storage $0.25/GB-mo; 25 GB free | [S11] |
| AWS | Aurora DSQL | $8.00/M DPU; $0.33/GB-mo | [S11] |
| AWS | CloudWatch Logs | Ingest: $0.50/GB standard, **$0.25/GB Infrequent Access**. Storage: $0.03/GB-mo. Free tier: 5 GB of ingest plus archive storage | [S11][S16] |
| AWS | SQS | $0.40/M requests | [S11] |
| AWS | Cognito user pools | Free tier of 10,000 MAU (Lite/Essentials), not time-limited | [S17] |

### 3.2 Assumptions

| ID | Assumption | Value |
|---|---|---|
| A1 | HTTP requests per artifact view | 5 |
| A2 | Bytes per view | 200 KB (sensitivity: 50 KB, 1 MB). **This is the most decision-relevant assumption: AWS cost scales with it, Cloudflare's does not** |
| A3 | Edge cache miss rate | 20% |
| A4 | Control-plane API calls per month (Idle / Small / Growing) | 1k / 300k / 30M |
| A5 | State reads per write | 5. A duplicate-safe write = 2 rows on CF, 2 WRU on AWS |
| A6 | Object PUTs | 10 per artifact per month |
| A7 | Job runs per month (Idle / Small / Growing) | 0 / 72k / 7.2M |
| A8 | Logs | 1 KB per API call, state operation and job; AWS uses the CloudWatch Infrequent Access class (assumes its feature set is enough; not checked) |
| A9 | Customer custom domains (Idle / Small / Growing) | 0 / 5 / 500 |
| A10 | Compute shape | CF: 5 / 2 / 1 / 20 ms CPU per API call / state op / static request / job. AWS Event Functions: 512 MB, 100 / 50 / 500 ms wall time per API call / state op / job. AWS Web Functions: the same CPU as CF (5 / 2 ms) |
| A11 | AWS internet egress for API responses | 100 GB free, then $0.09/GB (not re-verified) |
| A12 | Route 53 | 2 zones × $0.50 (not re-verified). A flat-rate plan covers one of them |
| A13 | Free-tier treatment | AWS 12-month and credit free tiers ignored. CF headline tables use Workers Paid ($5) at all tiers; §4.5 tests the Workers Free plan as an alternative for Idle and Small |
| A14 | Data sizes | Metadata and state each = 1% of stored GB |
| A15 | SaaS Manager tiers | >200 tenants billed as $20 + $0.10 × (n − 200) (reviewer confirmed against AWS example 4) |
| A16 | Web Functions environments present all month | Idle 0 (assumes scale-to-zero; not verified), Small 1, Growing 4; 0.5 GB each; no Web Functions free tier assumed |
| A17 | Lambda Function URLs | No charge beyond Lambda itself (not re-verified) |
| A18 | Flat-rate eligibility | One standard distribution with a wildcard alternate domain under one apex counts as "one apex domain" (not stated in the docs). A flat-rate plan is chosen only if its allowance covers the usage |

## 4. Cost model (output of `cost_model.py`)

### 4.1 Per-workload monthly cost (USD); AWS = cheapest option per tier

| Workload | Idle CF | Idle AWS | Small CF | Small AWS | Growing CF | Growing AWS |
|---|---:|---:|---:|---:|---:|---:|
| W1 Control plane / API | $0.00 | $0.00 | $0.00 | $0.19 | $11.41 | $43.87 |
| W2 Static artifact serving | $0.00 | $0.00 | $0.00 | $0.00 | $55.22 | $178.01 |
| W3 Object storage | $0.00 | $0.00 | $0.00 | $0.09 | $7.35 | $20.50 |
| W4 Metadata DB | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |
| W5 Living-artifact state | $0.00 | $0.00 | $0.15 | $0.59 | $69.17 | $123.91 |
| W6 Isolated server-side execution | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |
| W7 Jobs + observability | $0.00 | $0.00 | $0.00 | $0.01 | $42.50 | $70.76 |
| Fixed fees | $5.00 | $0.50 | $5.00 | $0.50 | $5.00 | $1.00 |
| **Total** | **$5.00** | **$0.50** | **$5.15** | **$1.38** | **$190.65** | **$438.06** |

AWS option chosen per tier:

- **Idle and Small:** Function URLs + Event Functions; CDN on the flat-rate Free plan ($0).
- **Growing:** Web Functions; CDN pay-as-you-go. Pay-as-you-go CDN meters cost $127.76, against Business at $200 − $11.50 S3 credit − $0.50 Route 53 = $188.

W6 is $0 because it is deferred. W4 fits inside the included allowances on both providers.

### 4.2 AWS totals by option (USD/month)

| Compute (W1+W5) | CDN (W2) | Idle | Small | Growing |
|---|---|---:|---:|---:|
| APIGW+EventFn | PAYG | $1.00 | $3.49 | $603.25 |
| APIGW+EventFn | Flat | $0.50 (Free $0) | $2.88 (Free $0) | $663.49 (Business $200) |
| FnURL+EventFn | PAYG | $1.00 | $1.99 | $453.25 |
| FnURL+EventFn | Flat | $0.50 (Free $0) | $1.38 (Free $0) | $513.49 (Business $200) |
| WebFn | PAYG | $1.00 | $7.19 | $438.06 |
| WebFn | Flat | $0.50 (Free $0) | $6.57 (Free $0) | $498.30 (Business $200) |

- FnURL means **direct** Function URLs. Putting Function URLs *behind CloudFront* saves nothing at Growing: W2 already uses the 10M free CloudFront requests, and further CloudFront HTTPS requests cost $1.00/M, the same as API Gateway. Revision 1 claimed otherwise; that was wrong.
- Web Functions only pay off at Growing. At Small, one always-present environment ($4.75/month of memory) costs more than Event Functions.

### 4.3 Cloudflare meters

| Meter | Idle qty | Idle $ | Small qty | Small $ | Growing qty | Growing $ |
|---|---:|---:|---:|---:|---:|---:|
| d1_gb | 0.00 | $0.00 | 0.05 | $0.00 | 5.00 | $0.00 |
| d1_rows_read | 5,040 | $0.00 | 1,540,000 | $0.00 | 154,000,000 | $0.00 |
| d1_rows_written | 500 | $0.00 | 150,000 | $0.00 | 15,000,000 | $0.00 |
| do_gb | 0.00 | $0.00 | 0.05 | $0.00 | 5.00 | $0.00 |
| do_gbs | 3.75 | $0.00 | 7,500 | $0.00 | 750,000 | $12.50 |
| do_req | 600 | $0.00 | 1,200,000 | $0.15 | 120,000,000 | $17.85 |
| do_rows_read | 2,500 | $0.00 | 5,000,000 | $0.00 | 500,000,000 | $0.00 |
| do_rows_written | 200 | $0.00 | 400,000 | $0.00 | 40,000,000 | $0.00 |
| obs_ingest_gb | 0.00 | $0.00 | 1.57 | $0.00 | 157 | $26.80 |
| obs_store_gbmo | 0.00 | $0.00 | 0.37 | $0.00 | 36.68 | $2.67 |
| queues_ops | 0.00 | $0.00 | 216,000 | $0.00 | 21,600,000 | $8.24 |
| r2_class_a | 100 | $0.00 | 10,000 | $0.00 | 1,000,000 | $0.00 |
| r2_class_b | 100 | $0.00 | 100,000 | $0.00 | 10,000,000 | $0.00 |
| r2_gb | 0.05 | $0.00 | 5.00 | $0.00 | 500 | $7.35 |
| saas_hostnames | 0.00 | $0.00 | 5.00 | $0.00 | 500 | $40.00 |
| workers_cpu_ms | 6,700 | $0.00 | 5,840,000 | $0.00 | 584,000,000 | $11.08 |
| workers_req | 2,100 | $0.00 | 2,072,000 | $0.00 | 207,200,000 | $59.16 |

Spot checks:

- `workers_req` = (207.2M − 10M) / 1M × $0.30 = $59.16.
- `do_gbs` = 120M ops × 0.125 GB × 0.05 s = 750k GB-s. Subtract the 400k included, leaving 350k, which rounds up to 1M GB-s × $12.50 = $12.50.

### 4.4 AWS meters (cheapest option per tier)

The Idle and Small CDN meters are shown at quantity, but they are covered by the flat-rate Free plan ($0).

| Meter | Idle qty | Idle $ | Small qty | Small $ | Growing qty | Growing $ |
|---|---:|---:|---:|---:|---:|---:|
| cf_fn | 500 | $0.00 | 500,000 | $0.00 | 50,000,000 | $4.80 |
| cf_gb | 0.02 | $0.00 | 20.00 | $0.00 | 2,000 | $82.96 |
| cf_https_req | 500 | $0.00 | 500,000 | $0.00 | 50,000,000 | $40.00 |
| cw_ingest_gb | 0.00 | $0.00 | 1.57 | $0.00 | 157 | $38.05 |
| cw_store_gbmo | 0.00 | $0.00 | 1.57 | $0.00 | 157 | $4.57 |
| ddb_gb | 0.00 | $0.00 | 0.10 | $0.00 | 10.00 | $0.00 |
| ddb_rru | 3,020 | $0.00 | 2,620,000 | $0.33 | 262,000,000 | $32.75 |
| ddb_wru | 700 | $0.00 | 550,000 | $0.34 | 55,000,000 | $34.38 |
| dto_gb | 0.01 | $0.00 | 3.90 | $0.00 | 390 | $26.10 |
| lambda_gbs | 65.00 | $0.00 | 63,000 | $0.00 | 1,800,000 | $18.67 |
| lambda_req | 1,600 | $0.00 | 1,572,000 | $0.11 | 7,200,000 | $1.24 |
| s3_gb | 0.05 | $0.00 | 5.00 | $0.00 | 500 | $11.50 |
| s3_get | 100 | $0.00 | 100,000 | $0.04 | 10,000,000 | $4.00 |
| s3_put | 100 | $0.00 | 10,000 | $0.05 | 1,000,000 | $5.00 |
| saas_tenants | 0.00 | $0.00 | 5.00 | $0.00 | 500 | $50.00 |
| sqs_req | 0.00 | $0.00 | 216,000 | $0.00 | 21,600,000 | $8.24 |
| wf_mem_gbs | 0.00 | $0.00 | 0.00 | $0.00 | 5,184,000 | $19.01 |
| wf_req | 0.00 | $0.00 | 0.00 | $0.00 | 150,000,000 | $45.00 |
| wf_vcpu_s | 0.00 | $0.00 | 0.00 | $0.00 | 390,000 | $10.80 |

Spot checks:

- `wf_vcpu_s` = 30M × 0.005 s + 120M × 0.002 s = 390k vCPU-s × $0.0000276944 = $10.80.
- `wf_mem_gbs` = 4 envs × 0.5 GB × 2,592,000 s = 5.184M GB-s × $0.0000036667 = $19.01.
- `cw_ingest_gb` = (157 − 5) GB × $0.25 = $38.05.

### 4.5 Cloudflare Workers Free plan fit

Daily usage is the monthly figure / 30; headroom = Free limit / average day. Not modeled: daily peaks, which on Free hit a hard cap rather than a bill.

| Limit | Idle avg/day or month | Idle headroom | Small avg/day or month | Small headroom | Growing avg/day or month | Growing headroom | Free limit |
|---|---:|---:|---:|---:|---:|---:|---:|
| workers_req per day | 70.00 | 1,428.6x | 69,067 | 1.4x | 6,906,667 | 0.0x | 100,000 |
| do_req per day | 20.00 | 5,000.0x | 40,000 | 2.5x | 4,000,000 | 0.0x | 100,000 |
| do_gbs per day | 0.12 | 104,000.0x | 250 | 52.0x | 25,000 | 0.5x | 13,000 |
| do_rows_read per day | 83.33 | 60,000.0x | 166,667 | 30.0x | 16,666,667 | 0.3x | 5,000,000 |
| do_rows_written per day | 6.67 | 15,000.0x | 13,333 | 7.5x | 1,333,333 | 0.1x | 100,000 |
| d1_rows_read per day | 168 | 29,761.9x | 51,333 | 97.4x | 5,133,333 | 1.0x | 5,000,000 |
| d1_rows_written per day | 16.67 | 6,000.0x | 5,000 | 20.0x | 500,000 | 0.2x | 100,000 |
| queues_ops per day | 0.00 | n/a | 7,200 | 1.4x | 720,000 | 0.0x | 10,000 |
| obs_ingest_gb per day | 0.00 | 9,375.0x | 0.05 | 9.5x | 5.24 | 0.1x | 0.5 |
| r2_gb per month | 0.05 | 200.0x | 5.00 | 2.0x | 500 | 0.0x | 10 |
| r2_class_a per month | 100 | 10,000.0x | 10,000 | 100.0x | 1,000,000 | 1.0x | 1,000,000 |
| r2_class_b per month | 100 | 100,000.0x | 100,000 | 100.0x | 10,000,000 | 1.0x | 10,000,000 |

- Idle on Free: fits; total $0.00

- Small on Free: blocked by job assumed 20 ms CPU > 10 ms Free cap

- Growing on Free: blocked by workers_req 6,906,667/day > 100,000/day; do_req 4,000,000/day > 100,000/day; do_gbs 25,000/day > 13,000/day; do_rows_read 16,666,667/day > 5,000,000/day; do_rows_written 1,333,333/day > 100,000/day; d1_rows_read 5,133,333/day > 5,000,000/day; d1_rows_written 500,000/day > 100,000/day; queues_ops 720,000/day > 10,000/day; obs_ingest_gb 5/day > 0.5/day; r2_gb above R2 free tier; job assumed 20 ms CPU > 10 ms Free cap

Reading: Idle fits on Free at **$0** with large headroom. Small fits only if every job uses ≤10 ms CPU (A10 assumes 20 ms). It then costs **$0** (DO requests stay under 100k/day, so the $0.15 Paid overage disappears), but has only 1.4x average headroom on Worker requests and Queues ops. One busy day (about 20k views/day, given 5 requests per view plus API traffic) exhausts the account-wide cap and stops the control plane too. Growing does not fit. Recommendation: Free for development and Idle; switch to Paid before inviting real viewers.

### 4.6 Sensitivity at the Growing tier (USD/month)

| Scenario | CF total | AWS best total | AWS option | AWS / CF |
|---|---:|---:|---|---:|
| Base (200 KB/view, 10M views) | $190.65 | $438.06 | WebFn, CDN PAYG | 2.3x |
| 50 KB/view | $190.65 | $355.10 | WebFn, CDN PAYG | 1.9x |
| 1 MB/view | $190.65 | $498.30 | WebFn, CDN flat Business $200 | 2.6x |
| 10x views (100M), 200 KB/view | $367.05 | $1,336.55 | WebFn, CDN flat Premium $1,000 | 3.6x |
| 10x views (100M), 1 MB/view | $367.05 | $2,586.55 | WebFn, CDN flat Premium 1.25B $2,250 | 7.0x |

Flat-rate plans cap AWS's CDN exposure. The cost is a plan step, with "traffic delivery might be adjusted" if usage stays above the allowance [S14]. With 10% log sampling, W7 drops to about CF $13 (logs fall inside the 50 GB allowance) and AWS $31 (logs ≈ $3).

## 5. Placement per workload

| Workload | Cloudflare placement | AWS placement | Risks / notes |
|---|---|---|---|
| W1 Control plane (HTTP + MCP) | Workers; auth via an OIDC IdP (AP-005) | Small tiers: Lambda Event Functions with direct Function URLs. At scale: Lambda Web Functions (active-CPU billing; Node.js 24/26 GA, Python 3.15 preview) | Event Functions bill wall-clock time, which penalizes I/O-bound MCP calls. Web Functions avoid that, but today their only production-supported language is Node.js (Python 3.15 is preview). That constrains the AP-012 language benchmark unless Python reaches GA or Event Functions are accepted. API Gateway adds about $150/month at Growing for features (throttling, authorizers) that may not be needed |
| W2 Static artifact serving | One artifact-router Worker on `*.<usercontent-domain>`; host → R2 prefix; sets CSP and sandbox headers | One standard CloudFront distribution, wildcard alternate domain + ACM certificate; a CloudFront Function maps host → S3 prefix and sets CSP (Functions are included in every flat-rate tier; custom response-header *policies* need Business+). Free flat-rate plan up to 1M requests / 100 GB; pay-as-you-go at Growing; Premium above about 125M requests. Customer custom domains need a **separate pay-as-you-go multi-tenant distribution** with SaaS Manager | CF: Worker request billed even on cache hits; do not use Workers for Platforms with one script per artifact ($1,980/month at Growing). AWS: flat-rate plan eligibility rules (A18, no Free Tier accounts) |
| W3 Source, assets, snapshots | R2 | S3 Standard (flat-rate S3 credits offset storage) | S3-API compatible on both: the most portable layer |
| W4 Metadata and permissions | D1. The per-database size cap (about 10 GB) is not re-verified; shard by workspace | DynamoDB on-demand, or Aurora DSQL if SQL is required | SQL with low ops (D1) vs no size cap (DynamoDB) |
| W5 Living-artifact state | Durable Objects (SQLite), one per artifact. Single-writer execution gives duplicate-safe updates; WebSocket hibernation provides real-time updates | DynamoDB conditional writes + idempotency keys; real-time via API Gateway WebSocket or AppSync Events (not modeled) | DO is the most Cloudflare-specific part of the design (AP-001 accepts hosting lock-in) |
| W6 Isolated server-side execution | **Defer.** Later: Workers for Platforms (GA), or Dynamic Workers (open beta; billed per Worker per day, plus startup CPU) | **Defer.** Later: Lambda tenant isolation or MicroVMs | §6 |
| W7 Jobs + observability | Cron → Queues → Workers; Workflows; Workers Logs/Traces; OpenTelemetry export (AP-001) | EventBridge Scheduler → SQS → Event Functions; CloudWatch Logs IA + ADOT | CF observability pricing changed 2026-12-01 |

**Auth (scope item 1).** Auth cost does not differ by platform. An OIDC IdP works from either platform, and that includes Cognito. Cognito's 10,000 MAU free tier [S17] covers Small (assumed about 200 MAU; most viewers are anonymous). At Growing (assumed about 20k MAU), the cost depends on the per-MAU rate for the remaining 10k MAU, which I did not verify. AWS-native hosting gives no auth price advantage. Choosing the IdP is a separate decision (§9).

## 6. Isolation of untrusted artifact code

**Browser-side code (MVP).** Same approach on both providers:

1. Serve artifacts from a separate registrable domain that is on the Public Suffix List.
2. Give each artifact its own first-level subdomain. Cloudflare Universal SSL covers these [S8]; on AWS an ACM wildcard certificate does the same.
3. Send a strict CSP and `sandbox` header. Never send platform credentials to artifact origins. State writes use scoped, per-artifact capability tokens.

The cost is equal on both providers.

**Server-side untrusted code (deferred):**

| | Cloudflare | AWS |
|---|---|---|
| Boundary | V8 isolates (Workers for Platforms, Dynamic Workers); Containers give a VM-class boundary (not re-verified) | Firecracker microVMs (tenant isolation mode, MicroVMs) |
| Secrets | Explicit bindings; Dynamic Workers can block outbound access (`globalOutbound: null`) | IAM role per function or account |
| Maturity | Workers for Platforms GA; **Dynamic Workers open beta, billed since 2026-05-26**; Sandbox SDK 0.x | Tenant isolation and MicroVMs are new; GA status not verified |
| Unit cost | Dynamic Workers: $0.002 per unique Worker (ID + code) per day beyond 1,000/month, plus startup and execution CPU. Calling `.load()` without a stable ID bills a new Worker on every invocation | Tenant isolation: 200k environments × $0.000167 = $33.40/month (AWS example) |

Assessment: for arbitrary server-side code, Firecracker is the stronger boundary. The MVP does not need it, so W6 is deferred (AP-002).

## 7. Operations and agent operability

| Factor | Cloudflare | AWS |
|---|---|---|
| Ops effort (AP-004) | One runtime, global by default, no VPC/IAM/regions to design | More services to wire together; each is mature |
| CLI / API / MCP | `wrangler`; a single REST API; official MCP servers | AWS CLI (incl. `aws lambda-web deploy`), CDK/SAM; official AWS MCP server; the largest body of agent training data |
| Local emulation | `wrangler dev` on the open-source workerd runtime, with local D1/R2/DO/Queues | SAM local, LocalStack, the AWS emulator; CloudFront and IAM are hard to emulate. Web Functions run locally as a plain HTTP server |
| Ephemeral environments | Preview URLs per version; cheap namespaces | Per-stack environments; CloudFront changes take minutes; Web Function revisions support weighted traffic |
| Deploy speed | Seconds | Lambda and Web Functions: seconds. CloudFormation/CDK: minutes |
| Limits | Worker CPU caps, D1 size, single-thread throughput per DO, 50k custom hostnames | Web Functions: Node.js 24/26 GA, Python 3.15 preview; Lambda concurrency quotas |
| Spend controls (AP-025) | Workers spending limit can block invocations | Budgets and alarms. Flat-rate plans give a capped CDN bill |

**Strongest counter-argument (pro-AWS).** AWS is cheaper at the Small tier, and at Idle unless Cloudflare runs on its Free plan. At Growing, the difference is about $250/month. Flat-rate plans now cap AWS's CDN exposure, so the bandwidth risk is a plan step, not an open-ended meter. AWS also offers:

- Firecracker isolation for W6
- Postgres-class databases
- the deepest ecosystem
- the founder's familiarity

**Why I still recommend Cloudflare.**

- At every Growing-tier sensitivity it is cheaper, by 1.9x–7.0x.
- Its per-view cost does not depend on page size.
- Fewer services means less operational surface (AP-004).
- Durable Objects fit living state directly; on AWS, the same behavior is assembled from DynamoDB plus a separate real-time layer.
- Its cheapest compute path does not narrow the language choice as much. On AWS, the cheapest path at scale (Web Functions) is production-supported only for Node.js today; Python 3.15 is in public preview, and Event Functions support many languages at a higher Growing cost ($453 vs $438).

A hybrid (Cloudflare for W1–W5 and W7, AWS for W6) remains open.

## 8. Confidence

- **High:** list prices in §3.1; the observation that Idle and Small tiers cost a few dollars on both providers.
- **Medium:** Growing totals and the per-view gap. They depend on A1–A10 and A16, especially page size (A2) and Web Functions environment count. Flat-rate eligibility depends on A18.
- **Low:** preview-priced or new items (Dynamic Workers in open beta, Workflows step billing, Web Functions and MicroVMs maturity).

## 9. Open questions for the founder

1. **Provider:** Cloudflare-primary (recommended), AWS-primary, or a hybrid with AWS for W6?
2. **Durable Objects lock-in for living state:** acceptable, or put state behind a portable interface now?
3. **Relational needs:** is SQLite-class D1 enough, or is Postgres required?
4. **Customer custom domains in the MVP?** On AWS they need a separate pay-as-you-go multi-tenant distribution.
5. **IdP choice (AP-005):** cost is platform-independent; Cognito is usable from either platform.
6. **Is W6 on the roadmap?** If it is near-term, isolation strength matters more than cost.
7. **Spending caps:** may a hard spending limit block traffic?
8. **Language:** if AWS is chosen, should the AP-012 benchmark treat Web Functions' runtimes (Node.js GA, Python preview) as a constraint, or accept Event Functions (any Lambda runtime, about $15/month more at Growing)?
9. **Cloudflare plan:** start on Workers Free ($0, hard daily caps) for development and Idle, or on Paid ($5) from day one?

## 10. Sources (all retrieved 2026-12-02)

- [S1] https://developers.cloudflare.com/workers/platform/pricing/
- [S2] https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- [S3] https://developers.cloudflare.com/r2/pricing/
- [S4] https://developers.cloudflare.com/observability/pricing/
- [S5] https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/platform/pricing/
- [S6] https://developers.cloudflare.com/dynamic-workers/pricing/ (full page fetched in revision 2)
- [S7] https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/
- [S8] https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/
- [S9] https://aws.amazon.com/lambda/pricing/ (Event Functions, Web Functions, tenant isolation, MicroVMs)
- [S10] https://aws.amazon.com/api-gateway/pricing/
- [S11] AWS public price files, us-east-1: `https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/{apigateway,s3,dynamodb,cloudwatch,auroradsql}/USD/current/*.json`. SQS and CloudWatch storage confirmed by the reviewer via `pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/us-east-1/index.json`
- [S12] https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/
- [S13] https://aws.amazon.com/cloudfront/pricing/
- [S14] https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html (full page fetched in revision 2: allowances, the no-overage policy, quotas, unsupported features)
- [S15] AWS News Blog "Announcing AWS Lambda Web Functions" (2026-10-12), read through a verbatim mirror at https://luciansystems.com/announcing-aws-lambda-web-functions/ (it links https://aws.amazon.com/lambda/lambda-web-functions/)
- [S16] https://aws.amazon.com/cloudwatch/pricing/ (5 GB free tier; IA ingest example)
- [S17] https://aws.amazon.com/cognito/pricing/
- [S18] https://developers.cloudflare.com/workers/platform/limits/ (Workers Free limits, Error 1027 behavior; page dated 2026-11-25)
- [S19] https://docs.aws.amazon.com/lambda/latest/dg/web-functions-runtimes.html (Web Functions runtime table)
