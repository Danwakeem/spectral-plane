---
task: T-0002
reviewer: reviewer
verdict: pass-with-notes
---

Revision 4, `d4ff36d`, reviewed on 2026-12-02. `git pull --ff-only` → `Already up to date`; initial `git status --short --branch` showed no worktree changes. Inspected `git diff cfa3a61..HEAD` and the PR diff against `origin/main`; `git diff --check` returned no output for either range. Public provider docs and offline checks only. Prior rounds' unchanged core prices, AWS runtime findings and isolation assessment were not reopened.

## Criteria

**Report** = `docs/research/R-0001-cloud-economics.md`; **model** = `experiments/T-0002/cost_model.py`; **result** = `work/tasks/T-0002-cloud-economics/result.md`.

| Round 4 check | Verdict | Evidence |
|---|---|---|
| R3 B1: Free placement and costs | Resolved | Report:17–20,91,194–213,234 and result:15–17,97–105 scope Free to Idle; only the separate capacity illustration refers to Small on Free. One Idle D1 database fits; the [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) confirm 10 Free databases and 500 MB each (10 GB each on Paid). Small's former $0 claim is expressly withdrawn; Small is $5.15 on Paid. |
| R3 B2: request cap and exhaustion behavior | Resolved | Report:20,47,211–213 and result:100–101 agree with the [Workers daily limit](https://developers.cloudflare.com/workers/platform/limits/#daily-requests): 100,000 requests per account per UTC day; fail-closed returns 1027 and fail-open bypasses the Worker. Model:259–263,302–303 prints 9,520 views/day at the cap with other traffic steady; see independent boundary check below. |
| R3 B3: current Logs facts and comparison | Resolved | [Workers Logs pricing](https://developers.cloudflare.com/workers/platform/pricing/#workers-logs) dates the switch to December 1. [Current Observability pricing](https://developers.cloudflare.com/observability/pricing/) gives 0.5 GB/day and seven days' retention on Free, matching report:47,209 and result:106. Report:17–21,274 and result:15–17,35,107–111 give the same comparison: AWS wins at Idle only against Workers Paid, and at Small against Paid; Cloudflare wins at Growing. |
| New claims in `cfa3a61..HEAD` | Pass with notes | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) confirms the $5 Paid minimum, 10 ms Free CPU, SQLite DO allowances and R2's Standard billing allowance; [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) lists five Cron Triggers and 100 Workers. [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/) confirms 10k operations/day, 24 h retention, the normal write/read/delete sequence and the double count at 65 KB. [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/) confirms 3,000 steps/day on Free, but does not require avoiding Workflows outright. See suggestions. |
| Summary, tables and executable output | Pass | `python3 -I experiments/T-0002/cost_model.py` → Cloudflare Paid/AWS: **$5.00/$0.50 Idle**, **$5.15/$1.38 Small**, **$190.65/$438.06 Growing**; **$0.00 Workers Free Idle**. A Python comparison of full Markdown tables by header and row sequence matched **6 tables / 65 data rows** in report §4. Saved old and new model output outside the repo and ran `diff -u`: only the Free-plan section changed. Report §1 and result Summary agree with the totals, rounded AWS Growing range, marginal serving rates and stated sensitivities. `grep -v '^|' docs/research/R-0001-cloud-economics.md \| wc -w` → **1,852**, below the contract's ~2,500. |

## Adversarial checks

- Independent `python3 -I -` calculation: Small non-view traffic = `(300000 + 6*200000 + 72000)/30 = 52,400/day`. At five requests per view, 9,519 / 9,520 / 9,521 views yield **99,995 / 100,000 / 100,005** requests. The reported number reaches the cap; one more full view crosses it.
- Using `runpy.run_path` to read model meters, I tested an Idle burst that puts the entire modeled month's traffic in one day (`day * 30 <= limit` for every daily meter): **9/9 pass**. The actual Idle inputs also use no jobs, 0.0005 GB each for D1 and DO storage, and 0.05 GB-month / 100 Class A / 100 Class B for R2, all inside allowances. The assumed 1/2/5 ms active CPU for static/state/API calls is below the 10 ms Free limit (report A10). This verifies the modeled scenario, not a live deployment.
- Changed only Idle storage to 11 GB in memory. `cf_free_idle_check(t)[1]` still returns `True`, while the price book gives `r2_gb=11.0`, `mcost['r2_gb']=0.015`. The daily-limit check is correct for what it checks but is not a general $0 estimator.
- For the new Workflows wording, a hypothetical one-step job gives `72000/30 = 2,400` steps/day, below 3,000; two steps give **4,800**, above it. Neither establishes overall Small Free fit. The counterexample only disproves the absolute “no Workflows” wording.

## Alignment

The report separates the $0 prototype from the modeled Paid deployment instead of using an unverified Free fit to favor Cloudflare. Cloudflare remains a recommendation, not a selection; the strongest AWS counter-argument and deferred W6 remain visible (report:26–30,274–294). This respects AP-010 and AP-025; no resources were created or paid APIs used.

## Blocking issues

None. All three round 3 blockers are resolved under the executive's Idle-only Free scope.

## Suggestions

- Report:20,213: say Paid is **recommended** before production traffic, not a service requirement for any real viewers. Say Workflows are **not modeled**, rather than required to be absent on Free. The public limits and one-step check above support the narrower wording. Explicitly label the priced W7 baseline as Cron → Queues → Workers without Workflows step/storage costs (model:133–135; report:237; result:30).
- Model:252–256,298–303: label the boolean as daily-limit fit, not proof of a $0 bill for arbitrary inputs; the synthetic 11 GB case above illustrates why. For the fixed Idle inputs the $0 conclusion is supported.
- Result:45,50–55,128–129: refresh the evidence pointers (sources now include S18–S20, §4.5 is Idle Free, sensitivity is §4.6, and D1 size is now verified). The verbatim-row claim applies to **§4**, not every table in the report. The documented count command returned 1,852 rather than 1,844; either is under the target.
