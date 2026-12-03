---
id: T-0011
title: Design INIT-003 increment 1 and a scoped Cloudflare deploy credential
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-009, AP-002, AP-008, AP-012, AP-017, AP-024, AP-025]
---

## Objective
Produce a design proposal, ready for founder approval, for INIT-003 increment 1: an agent publishes an HTML artifact through one capability exposed over MCP and HTTP, and a guest views it through an unguessable link on an isolated origin. It must include a least-privilege Cloudflare credential design that lets agents deploy without ever holding broader account authority.

## Rationale
All INIT-003 blockers are resolved: Cloudflare (FDN-004), TypeScript (FDN-009), artifact domain speck.page registered (FDN-003). Before the first deploy, the founder must approve a scoped credential (handoff, next action 4). A reviewed design keeps the first implementation task small and avoids committing to patterns by accident (AP-003).

## Relevant decisions
- FDN-004: cloud provider is Cloudflare. FDN-006: $15/month infrastructure budget; new charges need founder confirmation. FDN-009: backend language is TypeScript. FDN-003: speck.page (Cloudflare Registrar, no DNS records yet) is the isolated origin for untrusted artifact content.
- AP-009 Capability-first architecture: one canonical capability with typed inputs/outputs, validation and authorization; HTTP, MCP and CLI are adapters.
- AP-002 Design ahead, implement incrementally: define boundaries for production; implement only what's needed.
- AP-008 Modular monolith with extractable domains: untrusted generated code still needs separate security boundaries.
- AP-014: workload-specific persistence; increment 1 storage is simple (object storage plus a small metadata store). The broader persistence review is not a blocker.
- AP-025: broad operational autonomy within financial and destructive-change boundaries; credential scoping must be designed before unattended privileged access.
- FDN-007 precedent: agents use secrets only through wrapper scripts and cannot read the credential (see `scripts/agent-gh`, `scripts/gh-agent-token`, `opencode.jsonc`).
- Product constitution and INIT-003 increments: Notion (skill `spectral-context`; INIT-003 page https://app.notion.com/p/42a104735d7f811faf50db08112a0184). Open question DIS-006 (from the first demo, https://app.notion.com/p/42a104735d7f81f39ad2f5b41fa1f577 and related): how artifacts load a UI SDK under a strict CSP — pin a CDN or self-host on the artifact origin.

## Scope
Write `docs/research/R-0003-init003-increment1-design.md` covering:
1. **Architecture:** Workers layout (how many Workers, which origin serves what), the capability core and its HTTP and MCP adapters, storage (R2/D1/KV choice for blobs and metadata, with reasons), unguessable link scheme, and the boundary between the API origin and the untrusted artifact origin (cookies, CSP, sandboxing, headers).
2. **Environments:** dev on free `workers.dev` (separate subdomains/Workers for API and artifact origins) and prod on speck.page; what DNS records would later be needed (do not create them).
3. **Credential design:** exact Cloudflare API token permission groups and resource scoping (account, zone, specific resources), TTL/rotation, IP restriction if useful, where the token is stored, how agents use it only through a wrapper (FDN-007 pattern) and which harness permission rules are needed (as a proposal; do not edit `opencode.jsonc`). State what a leaked token could do and could not do. Cite Cloudflare docs.
4. **DIS-006:** recommend pinned CDN vs self-hosting the UI SDK on the artifact origin, with the CSP that results.
5. **Toolchain proposal:** package manager, test runner, Workers tooling (wrangler version), local dev loop (Miniflare/`wrangler dev`), and how CI runs it under `scripts/ci-local`. These are proposals for founder or executive approval, not decisions.
6. **Cost:** expected monthly cost for increment 1 at dogfood scale against free tiers and the $15 budget; anything that could incur charges.
7. **Implementation plan:** 2–4 bounded follow-up tasks with acceptance criteria, smallest first.
8. **Founder decisions needed:** numbered, each with options and a recommendation.

## Non-goals
- Creating any Cloudflare resource, token, DNS record or account setting; running `wrangler login` or any deploy; spending money (AP-025).
- Writing product code. A throwaway local spike (no network deploy, under `$TMPDIR/spectral-plane/T-0011/`) is allowed only to confirm a factual claim; summarize it, don't commit it.
- Increments 2–3 (versions, rollback, auth) beyond noting boundaries that increment 1 must not foreclose.
- Editing governance files.

## Acceptance criteria
1. R-0003 exists and covers sections 1–8 of Scope.
2. Every factual claim about Cloudflare (permission group names, limits, pricing, free-tier allowances, CSP/header behaviour) cites a primary source URL with retrieval date; inferences are labelled as such.
3. The credential design lists exact permission groups and scopes, and an explicit "a leaked token can / cannot" table. It grants nothing for billing, DNS of other zones, account membership or account settings unless justified and flagged as a founder decision.
4. The isolation design explains concretely why artifact content cannot read API-origin cookies or call the API with a user's authority.
5. The implementation plan's first task is deployable to `workers.dev` without the prod domain.
6. `result.md` lists founder decisions and any proposals; CI passes.

## Dependencies
- FDN-003, FDN-004, FDN-009 (all settled). No credentials or account access needed.

## Threat model
In scope: design errors that would let untrusted artifact HTML exfiltrate data or act with API authority (same-site/cookie scoping, CSP gaps, `workers.dev` sharing a registrable domain across subdomains — check the Public Suffix List status of `workers.dev`); an over-privileged deploy token; claims about Cloudflare that are outdated or invented. Out of scope: authentication design for increment 3, and DoS.

## Reviewer definition of done
Pass if the reviewer: spot-checks at least five Cloudflare citations against the live docs (permission group names and free-tier limits included); independently checks the origin-isolation argument, including `workers.dev` PSL status and cookie scoping; confirms the token can't touch billing, account members or other zones; and confirms nothing was created on Cloudflare. Blocking: an unsupported factual claim the design depends on, an isolation gap, or an over-broad token without a flagged decision. Suggestions: everything else.

## Budget / stopping condition
About 60 steps. If a needed fact can't be established from public docs, record it as an open question instead of guessing. Stop and report if the design appears to need spending or account changes.

## Changes
none
