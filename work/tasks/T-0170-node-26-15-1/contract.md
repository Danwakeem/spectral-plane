---
id: T-0170
title: CI and deploys run Node.js 26.15.1 (fix for CVE-2026-143945 in JSON.parse)
status: done
objective: INIT-003
assignee: executive
reviewer: none
aps: [AP-017]
risk: standard
---

## Objective
Node.js published a critical advisory on 2026-12-17: `JSON.parse()` in every Node.js 26 release up to 26.15.0 can corrupt memory on certain deeply nested, malformed documents (CVE-2026-143945, a V8 bug; fixed in 26.15.1). `.nvmrc` says `26`, and the GitHub runners resolve that from their tool cache: the runs for commit 3073ab3 used 26.15.0 and 26.13.1, both affected.

## Scope
- `.nvmrc`: `26.15.1`, so `actions/setup-node` installs the fixed release in `work-check.yml` and `deploy.yml`.
- `package.json` `engines.node`: `>=26.15.1 <27`.
- Out: the Workers runtime (workerd is run and patched by Cloudflare; the advisory does not name it), any dependency change.

## Acceptance criteria
1. CI on the pull request logs Node.js 26.15.1 in every job that sets up Node, and all three checks pass.
2. The deploy after the merge passes its smoke.

## Budget / stopping condition
About 10 tool steps. Stop if `setup-node` cannot install 26.15.1.
Review rounds: 0
