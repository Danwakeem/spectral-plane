---
task: T-0002
reviewer: reviewer
verdict: fail
---

Reviewed revision 3 at `71451c7` on 2026-12-02. `git status --short --branch` was clean before review; inspected `git diff 3491f39..HEAD` and `git diff origin/main...HEAD`; `git diff --check origin/main...HEAD` produced no output. Public docs and offline arithmetic only.

## Criteria

References: **report** = `docs/research/R-0001-cloud-economics.md`; **model** = `experiments/T-0002/cost_model.py`; **result** = `work/tasks/T-0002-cloud-economics/result.md`. The scope of this re-review is the revision 3 delta; unchanged findings from `verification-r2.md` are not re-audited.

| Criterion | Verdict | Evidence |
|---|---|---|
| 1. Dated prices and labeled assumptions | Pass for prices checked | Report:39–95,314–334; Free allowances checked below. The current versus historical logs limits are not distinguished correctly (B3). |
| 2. Coverage and recomputable arithmetic | Fail for Free applicability; Paid baseline unchanged | `python3 -I experiments/T-0002/cost_model.py`: Paid CF/AWS Idle **$5.00/$0.50**, Small **$5.15/$1.38**, Growing **$190.65/$438.06**. A Python comparison of non-header data rows found **68/68** identical rows in report §4, including the Free table. The output's Free checks do not cover the recommended placement (B1), and the prose's busy-day threshold is wrong (B2). |
| 3. Placements and risks | Pass on AWS runtimes; fail on Free D1 placement | [AWS's current runtime table](https://docs.aws.amazon.com/lambda/latest/dg/web-functions-runtimes.html) lists `nodejs24.x` and `nodejs26.x` as Supported and `python3.15` as public preview, not advised for production. Report:28,61,236,276,292,311, result:33,97,140 and model:110 agree; result:79,84 is revision 2 history, superseded at :97. Report:239 does not reconcile D1 workspace sharding with the Free database count (B1). |
| 4. Isolation per provider | Pass, unchanged | Report:246–265 compares separate browser origins and server-side boundaries, and defers W6. No live isolation testing. |
| 5. Separate facts, assumptions, recommendation and open questions | AWS correction passes; Free comparison needs correction | Report:26–29,285–312 and result:25–33 independently weigh cost, operations and Durable Objects; they no longer rely on Node.js 24 being the only runtime. Event Functions/PAYG cost **$453.25**, only **$15.19** above Web Functions/PAYG. Result:35 conflicts with its own revision 3 table (B3). |
| 6. Length | Pass | `grep -v '^|' docs/research/R-0001-cloud-economics.md \| wc -w` → `1883`, below ~2,500. |

### Public source checks and recomputation

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/#daily-requests): **100,000 requests per account per UTC day**, reset at 00:00 UTC; fail-closed routes return **1027**, fail-open routes bypass the Worker. **10 ms active CPU per invocation** on Workers Free (not wall time). The report's cap table correctly notes route modes; the bottom line and result do not.
- [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) and [limits](https://developers.cloudflare.com/queues/platform/limits/): **10,000 included operations/day**, 24 h retention. Normally three operations per message (write/read/delete) per 64 KB chunk; retries add reads. The queue consumer's CPU limit applies to the invocation, which can handle a batch, not to each message independently.
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/): Free supports **SQLite only**, **100,000 requests, 13,000 GB-s, 5M rows read, 100k rows written per day**, **5 GB/account** and **1 GB/object on Free** (limits FAQ). Daily Free overages fail with errors. Idle/Small modeled DO storage is **0.0005/0.05 GB** (A14).
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [limits](https://developers.cloudflare.com/d1/platform/limits/): Free supports **5M rows read/day, 100k rows written/day, 5 GB total, 10 databases and 500 MB/database**. Paid's per-database limit is **10 GB**. Idle/Small modeled metadata storage is **0.0005/0.05 GB**, so bytes fit even one Free database; database count is the placement constraint.
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [limits](https://developers.cloudflare.com/r2/platform/limits/): **10 GB-month, 1M Class A, 10M Class B per month for Standard storage**, with free direct egress; these are billing allowances, not hard quotas. Idle uses **0.05 GB-month / 100 A / 100 B**; Small uses **5 / 10,000 / 100,000**, so neither incurs R2 charges under the model.
- **Idle $0 is supported under the modeled assumptions.** `(5×100 + 1,000 + 6×100)/30 = 70` Workers requests/day, `600/30 = 20` DO requests/day, no jobs or Queues operations, and the storage and other meters shown above or in §4.5 are under allowances.
- **Small's 1.4× averages are correct, but do not establish fit.** `(5×100,000 + 300,000 + 6×200,000 + 72,000)/30 = 69,066.67` Workers requests/day, `100,000/69,066.67 = 1.4479×`; `3×72,000/30 = 7,200` Queues ops/day, `10,000/7,200 = 1.3889×`. DO requests are `1.2M/30 = 40,000/day`, below 100k/day, so the Paid $0.15 request charge would disappear on Free. In a `python3 -I` / `runpy.run_path` check, `cf_free_fit(TIERS["Small"])[1]` had one blocker (20 ms jobs); setting `CPU_MS_PER_INVOCATION["job"] = 10` in memory returned `[]`. That result covers only the checked meters, not D1 count, queue batch CPU or Workflow steps.
- **Growing no regression (modeled base).** Independent Python sum using the reported meters: CF `59.16+11.08+7.35+17.85+12.50+8.24+26.80+2.668+40+5 = 190.648`; AWS `390000×.0000276944 + 5184000×.0000036667 + 45 + 127.76 + (157.2−5)×(.25+.03) + 20.50 + 32.75 + 34.375 + 26.10 + 1400000×.0000133334 + 1.24 + 50 + 8.24 + 1 = 438.0567488`. Both round to the reported totals.

## Adversarial checks

- **Keep Small's non-view traffic steady and vary only daily views.** `(100,000 − (300,000 + 1,200,000 + 72,000)/30)/5 = 9,520` views/day reaches the cap; **9,521** exceeds it. At 20,000 views/day, the same traffic makes **152,400 requests/day**. Report:218's estimate effectively budgets no non-view traffic.
- **Keep Small's job count steady, but use 65 KB messages.** [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) counts two chunks per operation: `2,400×3×2 = 14,400 ops/day`, over the cap even with no retries. The 1.4× figure needs the one-chunk/no-retry assumption in model:133–135 stated in the report.
- **Keep Small's job count steady and choose the offered Workflows option with two steps per job.** `72,000/30×2 = 4,800 steps/day` exceeds the [3,000/day Free Workflows limit](https://developers.cloudflare.com/workflows/reference/pricing/), even if invocation CPU fits. No Workflow steps or retained state are metered by model:133–135. The Growing figures above are for Cron → Queues → Workers without billable Workflow steps/storage, not a quote for that optional placement.

## Alignment

The provider recommendation remains research, not a decision or spending authorization (AP-010/AP-025; report:26,302–312). Durable Objects fit and the qualitative operational comparison remain legitimate reasons to favor Cloudflare (AP-004/AP-014; report:239–242,270–292). The proposed Free starting point requires a feasible placement and honest cap description; otherwise the founder cannot distinguish a $0 prototype from a workload that requires Paid.

## Blocking issues

1. **Small Free is not established for the placement actually described.** Report:218 presents CPU as the remaining hurdle, but :239 says to shard D1 by workspace. With **50 Small workspaces** (contract scope) that means 50 databases if it is one shard per workspace, versus **10** allowed on Free. State explicitly what fits (e.g. a shared D1 database or at most ten shards; the modeled 50 MB fits a single Free DB), or withdraw the Small Free fit for that placement. Make clear whether W7's Free estimate assumes plain Queue consumers, not Workflows, and specify the message and invocation assumptions; the edge checks above show why CPU alone does not settle this.
2. **Correct the founder-facing exhaustion estimate and behavior.** Report:218 overstates Small's busy-day view budget by about 2×; the same model gives **9,520 views/day** at the cap with other traffic steady. Report:19 and result:101 imply universal 1027 responses; [Workers limits](https://developers.cloudflare.com/workers/platform/limits/#daily-requests) distinguish fail-closed errors from fail-open bypasses. The Workers will not run either way; scope the control-plane error to fail-closed.
3. **Make the current Free facts and comparison consistent.** Result:15–16 gives CF $0 Idle/$5.15 Paid Small (conditional $0 Free Small), while :35 says AWS is cheaper at both tiers; report:29,279 should also qualify Small as a Paid comparison. Report:46 presents the pre-December 1 Workers Logs **200k events/day / 3 days** alongside the new limit as if both are current; [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/#workers-logs) dates the switch, and [current Observability pricing](https://developers.cloudflare.com/observability/pricing/) gives **0.5 GB/day and seven days' retention**. No change to the modeled Growing totals is needed for these corrections.

## Suggestions

- Present R2 as its own Standard-storage billing allowance, not another hard Workers Free cap. At report:207–208 the daily Observability rounding also obscures the nonzero Idle amount (`1,600×1 KB/30 = 0.0000533 GB/day`).
- When updating the summary, refresh the count in result's acceptance section (report §9 now lists nine founder questions) and distinguish historical revision notes from live claims.
