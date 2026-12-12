---
task: T-0054
author: architect
---

## Summary

The report is `docs/research/R-0009-publish-keys.md`, revision 2. It informs founder decisions and decides nothing. No product code, script, infrastructure or governance file changed.

- **The cause.** Every key is checked against one Worker secret, `PUBLISH_KEY_HASHES`, which can only be replaced as a whole (`packages/core/src/auth.ts:9-29`, `infra/MANUAL.md:121-123`). Changing one key needs the full current list, which exists only on the first laptop; a stale list switches off keys that work, `e2e` included.
- **Recommended (K1: A): one Worker secret per key**, named `KEY_<LABEL>` (for example `KEY_AGENT_CLAUDE_CLOUD` → `agent:claude-cloud`). Only labels `e2e`, `founder` and `agent:[a-z0-9-]+` can be made, so no key can be labelled `guest`. Adding a computer is adding one secret in the dashboard, from a phone; a lost device is deleting one. The Worker rebuilds the set of keys from `env` on every request and caches nothing, because Cloudflare may reuse running isolates after a secret changes. The password manager is the one place keys are kept (K5). $0, no new resource, no change in `infra/`.
- **K2, what a secret holds:** recommended `either`: the key itself or `sha256:<hex>`, secret by secret. Fingerprints for `founder` and `e2e`; the key itself when only a phone is at hand. The report states the cost of holding keys: one bad deployed version could take every such key at once, idle ones included, and they keep working after the deploy token is revoked.
- **Compared:** B (keys as database rows with founder-only create and revoke) fails the phone test, because the API refuses browser requests by design, and still needs a key outside the database to start from. C (one secret, list kept in a password manager) keeps the whole-list failure mode. Sign-in can't replace the `e2e` or cloud-session keys and is a new boundary; not now (K7).
- **Migration:** add before remove, prove before replace. Step 0 copies the old list into the password manager, so no way back needs the first laptop. K-1 makes the Worker accept a key from the old list or a `KEY_…` secret and adds `whoami` reporting `via`. Step 3 proves the new path in production with a throwaway `KEY_AGENT_PROBE`: it is accepted, then refused once deleted. Only after that, and only after each new key has passed `whoami`, are GitHub's `E2E_PUBLISH_KEY` and the cloud network secret replaced. No moment exists when `e2e` or the cloud key stops working.
- **Seven founder decisions (K1–K7)**, each with a recommendation and a reply to type.
- **Three build tasks** (K-1 per-key secrets and `whoami`; K-2 scripts, `deploy-guard` and manual; K-3 remove the old list), each with end-to-end acceptance criteria. K-1 proves in production that listing works and that a deleted key is refused, and it checks whether our automatic rollback passes Cloudflare's confirmation for changed secrets.

Confidence: high for the description of today's system (every claim cited to file and line) and for the migration's ordering. Medium for option A's mechanism until migration step 3 runs: that `Object.keys(env)` returns secrets is inferred, not documented. A fallback with fixed slot names is described.

## Revision 2 (after the review of `0c18bdf`)

- **B1 (cached hashes):** §3.1 and §7 now rebuild the key set from `env` on every request, citing Cloudflare's Bindings page on isolate reuse. K-1 criterion 4 checks in production that a deleted key is refused.
- **B2 (`e2e` overwritten before proof):** §6 re-ordered. Step 3 is a throwaway probe. Steps 4 and 5 check each new key with `whoami` before `gh secret set` and before the network secret is replaced. Step 0 makes every way back use the password manager, not the laptop's hash file.
- **Suggestions taken:**
  - S1: the `claude mcp add --scope local spectral …` command in §3.2 step 3.
  - S2: K2 offers `either` and states its cost; the claim that a phone can't hash is softened, and the iPhone claim is marked unverified.
  - S3: Text versus Secret, in §3.1 and §7, with a `deploy-guard` check in K-2.
  - S4: the allowed label shapes.
  - S5: a `KEY_…` secret wins over the old list, and a missing list doesn't disable secrets.
  - S6: rollback confirmation is now read from the changelog; whether `--yes` passes it is still unverified, and K-1 criterion 5 checks it.
  - S7: `mentions_key` is fixed in K-2.
  - S8: keys are written to files with `read -rs`.
- "A version carries its secret values" is now **read** (Workers changelog, 2024-06-20, re-read through Cloudflare's documentation search).

## Acceptance criteria

1. **New computer, phone and password manager only** → R-0009 §3.2, six numbered steps with the exact MCP command, plus the cloud-session variant.
2. **Every statement about today points to a file and line; every Cloudflare claim says read or inferred** → §2 cites files and lines at `1c81bcd`. Cloudflare claims are marked `[R: …]` (sources in §9) or "inferred". §10 lists what is inferred or reported but not re-read.
3. **Decisions listed with recommendation and reply; nothing presented as decided** → §1 (K1–K7), which opens with "Nothing here is decided".
4. **No moment when `e2e` or the cloud sessions' key stops working** → §6, the "Gap?" column for every step:
   - Step 3 proves the new path before any real client depends on it.
   - Steps 4 and 5 prove each new key before its client is switched over.
   - Step 9 can affect only a client missed in step 8.
   - No way back needs the first laptop.
5. **`scripts/work-check lint` passes** → run on the final commit (below).

## How to verify

```sh
scripts/work-check lint
```

Cloudflare sources are listed in R-0009 §9 with the passage relied on. They were read through Cloudflare's documentation search, because developers.cloudflare.com was not reachable from this session.

## Limitations and follow-ups

- **Not verified** (all listed in R-0009 §10):
  - that a Worker can list its secrets at run time (migration step 3 settles it);
  - whether `wrangler rollback --yes --message` proceeds when a secret differs (K-1 criterion 5);
  - how fast a deleted secret stops working (K-1 criterion 4);
  - the iPhone Shortcuts "Generate Hash" action;
  - the precedence of a local-scope MCP entry over `.mcp.json`;
  - that secrets are free;
  - the current PostHog flag targets;
  - the Cloudflare plan;
  - the dashboard on a phone browser.
- **`infra/MANUAL.md`:** proposed changes are in R-0009 §8, for task K-2. Not made here (out of scope).
- **Suggestion (not blocking):** a `deploy-guard` check that no workflow runs `wrangler secret`, since the deploy token can manage secrets (R-0009 §7).
- **R-0007 decision 9** (a separate cloud key) appears undecided in the repository; this design assumes its recommendation, `agent:claude-cloud`.
