---
task: T-0054
author: architect
---

## Summary

The report is `docs/research/R-0009-publish-keys.md`. It informs founder decisions and decides nothing. No product code, script, infrastructure or governance file changed.

- **The cause.** Every key is checked against one Worker secret, `PUBLISH_KEY_HASHES`, which can only be replaced as a whole (`packages/core/src/auth.ts:9-29`, `infra/MANUAL.md:121-123`). Changing one key needs the full current list, which exists only on the first laptop; a stale list switches off keys that work, `e2e` included.
- **Recommended (K1: A): one Worker secret per key**, named `KEY_<LABEL>` (for example `KEY_AGENT_CLAUDE_CLOUD` → `agent:claude-cloud`), holding the key itself (K2). Adding a computer is adding one secret in the dashboard, from a phone; a lost device is deleting one. The password manager is the one place keys are kept (K5). $0, no new resource, no change in `infra/`.
- **Compared:** B (keys as database rows with founder-only create and revoke) fails the phone test, because the API refuses browser requests by design, and still needs a key outside the database to start from. C (one secret, list kept in a password manager) keeps the whole-list failure mode and needs a computer to compute fingerprints. Sign-in can't replace the `e2e` or cloud-session keys and is a new boundary; not now (K7).
- **Migration:** add before remove. Task K-1 makes the Worker accept a key from the old list or a `KEY_…` secret and adds `whoami` reporting `via`. The founder then moves keys one at a time; `e2e` gets a new key that works beside the old one before GitHub's secret is changed. No moment exists when `e2e` or the cloud key stops working. The old list is deleted only when every client reports `via: key-secret`; the way back is described before and after each point.
- **Seven founder decisions (K1–K7)**, each with a recommendation and a reply to type.
- **Three build tasks** (K-1 per-key secrets and `whoami`; K-2 scripts and manual; K-3 remove the old list), each with end-to-end acceptance criteria. K-1's criterion 3 proves in production that the Worker can list its secrets.

Confidence: high for the description of today's system (every claim cited to file and line) and for the migration's ordering. Medium for option A's mechanism until K-1 runs: that `Object.keys(env)` returns secrets is inferred, not documented; a fallback with fixed slot names is described.

## Acceptance criteria

1. **New computer, phone and password manager only** → R-0009 §3.2, six numbered steps, plus the cloud-session variant.
2. **Every statement about today points to a file and line; every Cloudflare claim says read or inferred** → §2 cites files and lines at `1c81bcd`; Cloudflare claims are marked `[R: …]` (sources in §9) or "inferred"; §10 lists what is inferred.
3. **Decisions listed with recommendation and reply; nothing presented as decided** → §1 (K1–K7), which opens with "Nothing here is decided".
4. **No moment when `e2e` or the cloud sessions' key stops working** → §6, the "Gap?" column for every step; step 7 can affect only a client missed in step 6, and steps 3 and 4 prove `e2e` and cloud sessions on the new path first. §3.4 adds the rule not to change keys while a deploy runs, because a rollback can undo a secret change.
5. **`scripts/work-check lint` passes** → run on the final commit (below).

## How to verify

```sh
scripts/work-check lint
```

Cloudflare sources are listed in R-0009 §9 with the passage relied on. They were read through Cloudflare's documentation search, because developers.cloudflare.com was not reachable from this session.

## Limitations and follow-ups

- **Not verified:** that a Worker can enumerate its secrets at run time (an attempt in local workerd stopped on a beta Miniflare's changed configuration format); that a version carries secret values (so a rollback can revive a revoked key); how fast a deleted secret stops working; that secrets are free; the current PostHog flag targets; the Cloudflare plan; the exact Claude Code command for an MCP server with a header. All listed in R-0009 §10.
- **`infra/MANUAL.md`:** proposed changes are in R-0009 §8, for task K-2. Not made here (out of scope).
- **Suggestion (not blocking):** a `deploy-guard` check that no workflow runs `wrangler secret`, since the deploy token can manage secrets (R-0009 §7).
- **R-0007 decision 9** (a separate cloud key) appears undecided in the repository; this design assumes its recommendation, `agent:claude-cloud`.
