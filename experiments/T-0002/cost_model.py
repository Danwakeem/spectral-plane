#!/usr/bin/env python3
"""T-0002 cost model (revision 2): Cloudflare vs AWS for Spectral Plane MVP workloads.

Deterministic, offline, no network. Prints the markdown tables used in
docs/research/R-0001-cloud-economics.md. Run: python3 -I experiments/T-0002/cost_model.py

Method
- Each workload emits usage on provider *meters* per tier.
- Meters are summed account-wide, the free/included allowance is subtracted once,
  and the list price is applied (this is how both providers bill).
- Per-workload cost = meter cost allocated pro rata by that workload's share of
  the meter's usage. Fixed fees are shown on their own row.
- AWS is priced under three compute options for W1+W5 and two CDN modes for W2.
  The headline uses the cheapest combination per tier (rev 2, after review).

Every price is tagged V (verified on a public page on 2026-12-02, see report
section "Sources") or A (assumption / not re-verified this session).
"""
import math
import sys

MONTH_S = 2_592_000  # 30 days

# ---------------------------------------------------------------- tiers
# V = views/month, A = artifacts, P = control-plane API calls/month,
# W = state writes/month, S = GB stored, D = per-tenant custom domains,
# J = background job runs/month, E = always-present Lambda Web Function
# environments (A). P, D, J, E are assumptions (contract gives V, A, W, S).
TIERS = {
    "Idle":    dict(V=100,        A=10,      P=1_000,      W=100,        S=0.05, D=0,   J=0,         E=0),
    "Small":   dict(V=100_000,    A=1_000,   P=300_000,    W=200_000,    S=5,    D=5,   J=72_000,    E=1),
    "Growing": dict(V=10_000_000, A=100_000, P=30_000_000, W=20_000_000, S=500,  D=500, J=7_200_000, E=4),
}

# ---------------------------------------------------------------- workload assumptions
REQ_PER_VIEW = 5          # A1: HTML + ~4 assets per view
KB_PER_VIEW = 200         # A2: bytes transferred per view (sensitivity: 50 KB, 1 MB)
MISS = 0.20               # A3: edge-cache miss rate -> object-store GETs
READS_PER_WRITE = 5       # A5
PUTS_PER_ARTIFACT = 10    # A6: 2 new versions/month x 5 files
API_KB, STATE_KB = 5, 2   # A11: response sizes (AWS internet egress)
LOG_KB = 1                # A8
META_FRACTION = 0.01      # A14
STATE_FRACTION = 0.01     # A14
WF_ENV_GB = 0.5           # A16: memory per Lambda Web Functions environment

# ---------------------------------------------------------------- price book
# meter: (included per month, unit price, unit size, rounding)
CF = {
    "workers_req":   (10e6, 0.30, 1e6, None),        # V
    "workers_cpu_ms":(30e6, 0.02, 1e6, None),        # V
    "r2_gb":         (10,   0.015, 1, "ceil"),       # V (rounded up to GB-month)
    "r2_class_a":    (1e6,  4.50, 1e6, "ceil"),      # V
    "r2_class_b":    (10e6, 0.36, 1e6, "ceil"),      # V
    "d1_rows_read":  (25e9, 0.001, 1e6, None),       # V
    "d1_rows_written":(50e6, 1.00, 1e6, None),       # V
    "d1_gb":         (5,    0.75, 1, None),          # V
    "do_req":        (1e6,  0.15, 1e6, "ceil"),      # V (billable rounded up to unit)
    "do_gbs":        (400e3, 12.50, 1e6, "ceil"),    # V (rounded up to 1M GB-s)
    "do_rows_read":  (25e9, 0.001, 1e6, None),       # V
    "do_rows_written":(50e6, 1.00, 1e6, None),       # V
    "do_gb":         (5,    0.20, 1, None),          # V
    "queues_ops":    (1e6,  0.40, 1e6, None),        # V
    "obs_ingest_gb": (50,   0.25, 1, None),          # V (pricing effective 2026-12-01)
    "obs_store_gbmo":(10,   0.10, 1, None),          # V (~ ingest x 7/30)
    "saas_hostnames":(100,  0.10, 1, None),          # V (Cloudflare for SaaS)
}
CF_FIXED = {"Workers Paid plan": 5.00}               # V

AWS = {
    "apigw_http_req":(0,    1.00, 1e6, None),        # V ($1.00/M first 300M); 12-mo free tier ignored
    "lambda_req":    (1e6,  0.20, 1e6, None),        # V Event Functions
    "lambda_gbs":    (400e3, 0.0000133334, 1, None), # V Event Functions, arm64, wall-clock
    "wf_req":        (0,    0.30, 1e6, None),        # V Web Functions requests (no free tier assumed, A)
    "wf_vcpu_s":     (0,    0.0000276944, 1, None),  # V Web Functions active CPU
    "wf_mem_gbs":    (0,    0.0000036667, 1, None),  # V Web Functions memory, per env lifetime
    "cf_https_req":  (10e6, 0.0100, 1e4, None),      # V (US, always-free 10M)
    "cf_gb":         (1024, 0.085, 1, "cf_tiered"),  # V (1 TB free; $0.085 next 9 TB; $0.080 next 40 TB)
    "cf_fn":         (2e6,  0.10, 1e6, None),        # V CloudFront Functions
    "s3_gb":         (0,    0.023, 1, None),         # V
    "s3_put":        (0,    0.005, 1e3, None),       # V (Requests-Tier1)
    "s3_get":        (0,    0.0004, 1e3, None),      # V (Requests-Tier2)
    "ddb_wru":       (0,    0.625, 1e6, None),       # V
    "ddb_rru":       (0,    0.125, 1e6, None),       # V
    "ddb_gb":        (25,   0.25, 1, None),          # V (25 GB always free)
    "dto_gb":        (100,  0.09, 1, None),          # A (100 GB/mo free internet egress, $0.09/GB)
    "cw_ingest_gb":  (5,    0.25, 1, None),          # V (Infrequent Access class; 5 GB free tier)
    "cw_store_gbmo": (5,    0.03, 1, None),          # V (5 GB free tier)
    "sqs_req":       (1e6,  0.40, 1e6, None),        # V
    "saas_tenants":  (0,    0.0, 1, None),           # V, tiered: computed specially below
}
AWS_FIXED = {"Route 53 hosted zones (2 x $0.50)": 1.00}  # A

# CloudFront flat-rate plans [S13][S14] (V): (name, price, requests, GB, S3 credit GB).
# Only plans whose allowance covers the usage are considered (we do not rely on
# the "no overage" policy for sustained excess usage).
CF_FLAT = [
    ("Free", 0, 1e6, 100, 5),
    ("Pro", 15, 10e6, 50_000, 50),
    ("Business", 200, 125e6, 50_000, 1_000),
    ("Premium", 1_000, 500e6, 50_000, 5_000),
    ("Premium 750M", 1_450, 750e6, 75_000, 5_000),
    ("Premium 1.25B", 2_250, 1.25e9, 125_000, 5_000),
]
CDN_METERS = ("cf_https_req", "cf_gb", "cf_fn")

COMPUTE_OPTIONS = {
    "APIGW+EventFn": "API Gateway HTTP API + Lambda Event Functions",
    "FnURL+EventFn": "Lambda Function URLs (direct, no CloudFront) + Event Functions",
    "WebFn": "Lambda Web Functions (GA runtimes: Node.js 24/26; Python 3.15 preview)",
}


def usage(t, compute="APIGW+EventFn", kb_per_view=KB_PER_VIEW):
    V, A, P, W, S, D, J, E = (t[k] for k in "VAPWSDJE")
    R = W * READS_PER_WRITE
    art_req = V * REQ_PER_VIEW
    egress_gb = V * kb_per_view / 1e6
    log_gb = (P + W + R + J) * LOG_KB / 1e6
    cf = {
        "W1 Control plane / API": {"workers_req": P, "workers_cpu_ms": 5 * P,
                                   "d1_rows_read": 5 * P, "d1_rows_written": 0.5 * P},
        "W2 Static artifact serving": {"workers_req": art_req, "workers_cpu_ms": 1 * art_req,
                                       "d1_rows_read": 2 * V * MISS, "saas_hostnames": D},
        "W3 Object storage": {"r2_gb": S, "r2_class_a": PUTS_PER_ARTIFACT * A,
                              "r2_class_b": art_req * MISS},
        "W4 Metadata DB": {"d1_gb": S * META_FRACTION},
        "W5 Living-artifact state": {"workers_req": W + R, "workers_cpu_ms": 2 * (W + R),
                                     "do_req": W + R, "do_gbs": (W + R) * 0.125 * 0.05,
                                     "do_rows_written": 2 * W, "do_rows_read": 5 * R,
                                     "do_gb": S * STATE_FRACTION},
        "W6 Isolated server-side execution": {},
        "W7 Jobs + observability": {"workers_req": J, "workers_cpu_ms": 20 * J,
                                    "queues_ops": 3 * J, "obs_ingest_gb": log_gb,
                                    "obs_store_gbmo": log_gb * 7 / 30},
    }

    def compute_meters(n, gbs_per_req, cpu_s_per_req, share):
        if compute == "APIGW+EventFn":
            return {"apigw_http_req": n, "lambda_req": n, "lambda_gbs": gbs_per_req * n}
        if compute == "FnURL+EventFn":
            return {"lambda_req": n, "lambda_gbs": gbs_per_req * n}
        if compute == "WebFn":  # active CPU + memory for env lifetime, split by request share
            return {"wf_req": n, "wf_vcpu_s": cpu_s_per_req * n,
                    "wf_mem_gbs": E * WF_ENV_GB * MONTH_S * share}
        raise ValueError(compute)

    api_share = P / (P + W + R) if (P + W + R) else 0
    w1 = compute_meters(P, 0.5 * 0.1, 0.005, api_share)
    w1.update({"ddb_rru": 2 * P, "ddb_wru": 0.5 * P, "dto_gb": P * API_KB / 1e6})
    w5 = compute_meters(W + R, 0.5 * 0.05, 0.002, 1 - api_share)
    w5.update({"ddb_wru": 2 * W, "ddb_rru": 2 * R, "ddb_gb": S * STATE_FRACTION,
               "dto_gb": (W + R) * STATE_KB / 1e6})
    aws = {
        "W1 Control plane / API": w1,
        "W2 Static artifact serving": {"cf_https_req": art_req, "cf_gb": egress_gb, "cf_fn": art_req,
                                       "ddb_rru": V * MISS, "saas_tenants": D},
        "W3 Object storage": {"s3_gb": S, "s3_put": PUTS_PER_ARTIFACT * A, "s3_get": art_req * MISS},
        "W4 Metadata DB": {"ddb_gb": S * META_FRACTION},
        "W5 Living-artifact state": w5,
        "W6 Isolated server-side execution": {},
        "W7 Jobs + observability": {"lambda_req": J, "lambda_gbs": 0.5 * 0.5 * J, "sqs_req": 3 * J,
                                    "cw_ingest_gb": log_gb, "cw_store_gbmo": log_gb},
    }
    return cf, aws


def meter_cost(book, meter, qty):
    if meter == "saas_tenants":  # CloudFront SaaS Manager: 1-10 free, 11-200 $20, >200 $0.10 each (A15)
        if qty <= 10:
            return 0.0
        return 20.0 if qty <= 200 else 20.0 + (qty - 200) * 0.10
    inc, price, unit, rnd = book[meter]
    if rnd == "cf_tiered":  # CloudFront US data transfer out
        q = max(0.0, qty - inc)
        t1 = min(q, 9 * 1024)
        t2 = min(max(0.0, q - t1), 40 * 1024)
        return t1 * 0.085 + t2 * 0.080
    billable = max(0.0, qty - inc) / unit
    if rnd == "ceil":
        billable = math.ceil(billable - 1e-9)
    return billable * price


def price(book, fixed, wl):
    totals = {}
    for w, meters in wl.items():
        for m, q in meters.items():
            totals[m] = totals.get(m, 0.0) + q
    mcost = {m: meter_cost(book, m, q) for m, q in totals.items()}
    per_wl = {}
    for w, meters in wl.items():
        c = 0.0
        for m, q in meters.items():
            if totals[m] > 0:
                c += mcost[m] * q / totals[m]
        per_wl[w] = c
    return dict(per_wl=per_wl, mcost=mcost, totals=totals, fixed=sum(fixed.values()), cdn="PAYG")


def apply_flat(res):
    """Return a copy of an AWS result with W2's CDN meters replaced by the cheapest
    covering CloudFront flat-rate plan, or None if no plan covers the usage.
    Plan benefits counted: S3 Standard storage credit, one Route 53 zone ($0.50)."""
    req, gb = res["totals"].get("cf_https_req", 0), res["totals"].get("cf_gb", 0)
    for name, p, r_allow, gb_allow, credit_gb in CF_FLAT:
        if req <= r_allow and gb <= gb_allow:
            out = {k: (dict(v) if isinstance(v, dict) else v) for k, v in res.items()}
            cdn_payg = sum(res["mcost"].get(m, 0) for m in CDN_METERS)
            for m in CDN_METERS:
                out["mcost"][m] = 0.0
            s3_credit = min(res["mcost"].get("s3_gb", 0), credit_gb * 0.023)
            out["mcost"]["s3_gb"] = res["mcost"].get("s3_gb", 0) - s3_credit
            out["per_wl"]["W2 Static artifact serving"] += p - cdn_payg
            out["per_wl"]["W3 Object storage"] -= s3_credit
            out["fixed"] = res["fixed"] - 0.50
            out["cdn"] = f"flat {name} ${p:,}"
            return out
    return None


def total(res):
    return sum(res["per_wl"].values()) + res["fixed"]


def aws_variants(t, kb_per_view=KB_PER_VIEW):
    out = {}
    for c in COMPUTE_OPTIONS:
        base = price(AWS, AWS_FIXED, usage(t, c, kb_per_view)[1])
        out[(c, "PAYG")] = base
        flat = apply_flat(base)
        if flat:
            out[(c, "Flat")] = flat
    return out


# Cloudflare Workers Free plan daily limits [S1][S18] (V). Usage is averaged as
# monthly/30, so "headroom" is the multiple of an average day the limit allows.
CF_FREE_DAILY = {
    "workers_req": 100_000,      # account-wide; Error 1027 when exceeded
    "do_req": 100_000,
    "do_gbs": 13_000,
    "do_rows_read": 5_000_000,
    "do_rows_written": 100_000,
    "d1_rows_read": 5_000_000,
    "d1_rows_written": 100_000,
    "queues_ops": 10_000,
    "obs_ingest_gb": 0.5,
}
CF_FREE_CPU_MS = 10              # per invocation (Paid: up to 5 min)
CPU_MS_PER_INVOCATION = {"API call": 5, "state op": 2, "static request": 1, "job": 20}  # A10
R2_FREE = {"r2_gb": 10, "r2_class_a": 1_000_000, "r2_class_b": 10_000_000}  # monthly, billed on any plan


def cf_free_fit(t):
    """Return (rows, blockers) for running tier t on Workers Free."""
    totals = price(CF, CF_FIXED, usage(t)[0])["totals"]
    rows, blockers = [], []
    for m, lim in CF_FREE_DAILY.items():
        day = totals.get(m, 0) / 30
        head = lim / day if day else float("inf")
        rows.append((f"{m} per day", day, lim, head))
        if head < 1:
            blockers.append(f"{m} {day:,.0f}/day > {lim:,}/day")
    for m, lim in R2_FREE.items():
        q = totals.get(m, 0)
        rows.append((f"{m} per month", q, lim, lim / q if q else float("inf")))
        if q > lim:
            blockers.append(f"{m} above R2 free tier")
    used = {"API call": t["P"], "state op": t["W"], "static request": t["V"], "job": t["J"]}
    for k, ms in CPU_MS_PER_INVOCATION.items():
        if used[k] and ms > CF_FREE_CPU_MS:
            blockers.append(f"{k} assumed {ms} ms CPU > {CF_FREE_CPU_MS} ms Free cap")
    return rows, blockers


def best(variants):
    return min(variants.items(), key=lambda kv: total(kv[1]))


def fmt(x):
    return f"${x:,.2f}"


def main():
    res = {}
    for tname, t in TIERS.items():
        cf = price(CF, CF_FIXED, usage(t)[0])
        key, aws = best(aws_variants(t))
        res[tname] = {"Cloudflare": cf, "AWS": aws, "aws_key": key}

    wls = list(usage(TIERS["Idle"])[0].keys())
    print("## Per-workload monthly cost (USD), AWS = cheapest option per tier\n")
    print("| Workload | " + " | ".join(f"{t} CF | {t} AWS" for t in TIERS) + " |")
    print("|---|" + "---:|" * (2 * len(TIERS)))
    for w in wls:
        row = [fmt(res[t][p]["per_wl"][w]) for t in TIERS for p in ("Cloudflare", "AWS")]
        print(f"| {w} | " + " | ".join(row) + " |")
    row = [fmt(res[t][p]["fixed"]) for t in TIERS for p in ("Cloudflare", "AWS")]
    print("| Fixed fees | " + " | ".join(row) + " |")
    row = [f"**{fmt(total(res[t][p]))}**" for t in TIERS for p in ("Cloudflare", "AWS")]
    print("| **Total** | " + " | ".join(row) + " |")
    print("\nAWS option chosen per tier: " + "; ".join(
        f"{t}: {res[t]['aws_key'][0]}, CDN {res[t]['AWS']['cdn']}" for t in TIERS))

    print("\n## Cloudflare Workers Free plan fit (A13 alternative)\n")
    print("| Limit | " + " | ".join(f"{t} avg/day or month | {t} headroom" for t in TIERS) + " | Free limit |")
    print("|---|" + "---:|" * (2 * len(TIERS) + 1))
    fits = {t: cf_free_fit(TIERS[t]) for t in TIERS}
    for i, (name, _, lim, _) in enumerate(fits["Idle"][0]):
        cells = []
        for t in TIERS:
            _, q, _, h = fits[t][0][i]
            cells += [f"{q:,.2f}" if q < 100 else f"{q:,.0f}", "n/a" if h == float("inf") else f"{h:,.1f}x"]
        print(f"| {name} | " + " | ".join(cells) + f" | {lim:,} |")
    for t in TIERS:
        b = fits[t][1]
        print(f"\n- {t} on Free: " + ("fits; total $0.00" if not b else "blocked by " + "; ".join(b)))

    print("\n## AWS totals by option (USD/month)\n")
    print("| Compute (W1+W5) | CDN (W2) | " + " | ".join(TIERS) + " |")
    print("|---|---|" + "---:|" * len(TIERS))
    allv = {t: aws_variants(TIERS[t]) for t in TIERS}
    for c in COMPUTE_OPTIONS:
        for mode in ("PAYG", "Flat"):
            cells = []
            for t in TIERS:
                v = allv[t].get((c, mode))
                cells.append("n/a" if v is None else (fmt(total(v)) + (f" ({v['cdn'][5:]})" if mode == "Flat" else "")))
            print(f"| {c} | {mode} | " + " | ".join(cells) + " |")

    for p in ("Cloudflare", "AWS"):
        label = p if p == "Cloudflare" else "AWS (cheapest option)"
        print(f"\n## {label}: meter usage and cost\n")
        meters = sorted({m for t in TIERS for m in res[t][p]["totals"]})
        print("| Meter | " + " | ".join(f"{t} qty | {t} $" for t in TIERS) + " |")
        print("|---|" + "---:|" * (2 * len(TIERS)))
        for m in meters:
            cells = []
            for t in TIERS:
                q = res[t][p]["totals"].get(m, 0)
                cells += [f"{q:,.2f}" if q < 100 else f"{q:,.0f}", fmt(res[t][p]["mcost"].get(m, 0))]
            print(f"| {m} | " + " | ".join(cells) + " |")

    print("\n## Sensitivity: Growing tier (USD/month)\n")
    print("| Scenario | CF total | AWS best total | AWS option | AWS / CF |")
    print("|---|---:|---:|---|---:|")
    g = TIERS["Growing"]
    scen = [("Base (200 KB/view, 10M views)", g, KB_PER_VIEW),
            ("50 KB/view", g, 50), ("1 MB/view", g, 1000),
            ("10x views (100M), 200 KB/view", dict(g, V=g["V"] * 10), KB_PER_VIEW),
            ("10x views (100M), 1 MB/view", dict(g, V=g["V"] * 10), 1000)]
    for name, t, kb in scen:
        cf = total(price(CF, CF_FIXED, usage(t, kb_per_view=kb)[0]))
        k, a = best(aws_variants(t, kb))
        print(f"| {name} | {fmt(cf)} | {fmt(total(a))} | {k[0]}, CDN {a['cdn']} | {total(a) / cf:.1f}x |")

    print("\n## Per-view cost of static serving (W2+W3 only, marginal)\n")
    v = REQ_PER_VIEW
    cf_view = v * 0.30 / 1e6 + v * 1 * 0.02 / 1e6 + v * MISS * 0.36 / 1e6
    print(f"- Cloudflare: {fmt(cf_view * 1e6)} per million views, independent of page size")
    for kb in (50, KB_PER_VIEW, 1000):
        aws_view = v * 0.0100 / 1e4 + v * 0.10 / 1e6 + kb / 1e6 * 0.085 + v * MISS * 0.0004 / 1e3
        print(f"- AWS CloudFront pay-as-you-go, {kb} KB/view: {fmt(aws_view * 1e6)} per million views")
    for name, p, r_allow, gb_allow, _ in CF_FLAT[2:4]:
        views = min(r_allow / v, gb_allow * 1e6 / KB_PER_VIEW)
        print(f"- AWS CloudFront flat {name}: ${p:,} / {views / 1e6:,.0f}M views at full allowance "
              f"= {fmt(p / views * 1e6)} per million views (higher if under-used)")


if __name__ == "__main__":
    sys.exit(main())
