---
id: T-0002
title: Research cloud economics and workload placement for the MVP primitives
status: in-progress
objective: INIT-002
assignee: architect
reviewer: reviewer
aps: [AP-010, AP-004, AP-001, AP-002, AP-008, AP-014, AP-005, AP-025]
---

## Objective
Produce an evidence-based comparison of Cloudflare, AWS and at most one other justified provider for hosting Spectral Plane's MVP workloads, with cost models for idle, small and growing usage. The founder will use it to decide on cloud provider and workload placement. That decision is currently marked "Research".

## Rationale
Cloud provider choice is the most upstream open decision: persistence (AP-014), IaC tooling (AP-011), language benchmarks (AP-012) and the first vertical slice all depend on it. The original brief proposes a Cloudflare-first architecture as a hypothesis to evaluate, not a decision.

## Relevant decisions
- AP-010 Select providers by COGS and agent operability: AWS familiarity is useful but not binding. Research AWS, Cloudflare and other appropriate providers using idle costs, workload-level unit economics, scale, security, operational complexity and agent effectiveness. Single- or multi-cloud are both acceptable. No provider selected.
- AP-004 Prefer managed services: consider total cost of ownership including ops effort; favor managed services even when moderately more expensive.
- AP-001 Embrace native infrastructure; avoid auxiliary lock-in: accept hosting lock-in; prefer open interfaces (e.g. OpenTelemetry, OpenFeature) for auxiliary capabilities.
- AP-002 Design ahead, implement incrementally: define boundaries for production; implement only what's needed.
- AP-008 Modular monolith with extractable domains: untrusted generated code still needs separate security boundaries.
- AP-014 Workload-specific persistence: choose storage per access pattern; Durable Objects and celld are candidates, neither selected.
- AP-005 Own product logic; outsource commodity capabilities: use established services for authentication and payments.
- AP-025 No spending or provisioning is authorized; escalate COGS-impacting choices.

## Scope
Workloads to place (from the product brief's MVP candidates):
1. Control plane / API (capabilities exposed via HTTP + MCP), including auth-provider integration cost if it differs materially by platform.
2. Static artifact serving: published HTML/CSS/JS on stable URLs, on an origin isolated from the control plane (separate domain/subdomain per tenant or artifact).
3. Artifact source, assets and version snapshots (object storage).
4. Platform metadata and permissions (relational or similar).
5. Generated application state for "living" artifacts (RSVPs, shared lists): per-artifact state with concurrent edits.
6. Isolated execution of untrusted artifact code beyond the browser sandbox (assess need and options; may be "defer").
7. Agent/background workloads (scheduled refreshes, jobs) and observability (OpenTelemetry-compatible).

Providers: Cloudflare, AWS, plus at most one alternative if you can justify it in a sentence (e.g. Vercel, Fly.io, Supabase).

Usage tiers (state any further assumptions explicitly):
- Idle: 1 workspace, 10 artifacts, ~100 views/month.
- Small: 50 workspaces, 1,000 artifacts, 100k views/month, 5 GB stored, 200k state writes/month.
- Growing: 5,000 workspaces, 100,000 artifacts, 10M views/month, 500 GB stored, 20M state writes/month.

For each provider: monthly cost per tier per workload with arithmetic shown; free tiers and minimum fees; egress; per-tenant custom domain/TLS cost; security isolation model for untrusted code; operational complexity; agent operability (CLI/API/MCP quality, local emulation, ephemeral environment support, deploy speed). Note any pricing that's preview/beta.

Deliverables:
- `docs/research/R-0001-cloud-economics.md`: report.
- `work/tasks/T-0002-cloud-economics/result.md`: summary, confidence, open questions, and the specific founder decisions this informs, with a recommended option and the strongest counter-argument.

## Non-goals
- No account sign-in, resource creation, deployment or paid API use. Public docs and pricing pages only.
- No final selection: recommend, don't decide.
- No IaC, language or database benchmarking (separate tasks), beyond noting where they interact with the provider choice.
- No pricing/packaging of Spectral Plane itself.

## Acceptance criteria
1. Every price used cites a source URL and retrieval date; anything unverified is labeled as an estimate or assumption.
2. Cost tables cover all three tiers for every in-scope workload and provider, with arithmetic that a reviewer can recompute.
3. Each workload has a placement recommendation per provider (which service), plus noted risks.
4. Isolation of untrusted artifact code is assessed explicitly for each provider, not just cost.
5. The report separates verified facts, assumptions and recommendations, and lists open questions that require founder input.
6. The report is under ~2,500 words plus tables. Concise beats exhaustive.

## Dependencies
None.

## Budget / stopping condition
At most 120 agent steps. If you approach the limit, write the report with what's verified and list the gaps.

## Changes
None.
