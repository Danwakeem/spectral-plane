---
task: T-0054
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 60b0bb8d78713ed403b03ed24d5a74f932689cbe
verdict: pass-with-notes
---

# Round 2 (head `275c9705fe0f2c5f3e2774a55d3766090eaa0b47`)

**Moved to `60b0bb8`, the merge of `origin/main`.** What I checked:

- `git diff 275c970 60b0bb8` on R-0009 and `result.md` is empty.
- `a696e67` adds only this file and the `status: done` line to `275c970`.
- `git diff a696e67 60b0bb8` is byte-identical to `git diff 7f1b1fb 2062f64`, which is main's T-0053 change.
- That change touches no path R-0009 cites. `workers/api/README.md:167` is unchanged, and `wait.ts` still authorizes every check through `readState`.

`git rev-parse HEAD` printed `275c9705fe0f2c5f3e2774a55d3766090eaa0b47`. Before I wrote this file, the only change in the worktree was my round-1 `verification.md`, which was untracked.

`git diff --stat 0c18bdf 275c970` lists only `docs/research/R-0009-publish-keys.md` and `work/tasks/T-0054-key-design/result.md`. `git diff --stat 1c81bcd 275c970` over `packages workers scripts infra .github .mcp.json` is empty, so every citation of the repository still holds at this head.

I created, changed and read no Cloudflare resource. I checked the Cloudflare claims with Cloudflare's documentation search.

## Round 1, in short

Round 1 reviewed `0c18bdf` and failed it on two blocking findings, with eight suggestions (S1 to S8):

- **B1.** The report cached key hashes "once per Worker instance". Cloudflare may reuse isolates after a change to bindings only, so a deleted key could stay accepted.
- **B2.** Migration step 3 overwrote the GitHub `E2E_PUBLISH_KEY`, which can't be recovered, before anything proved that the Worker can list its secrets. Recovering from that needed the first laptop.

## Blocking issues from round 1

- **B1: resolved.**
  - §3.1 now says the Worker builds the key set from each request's `env`, and that "Nothing is kept between requests, in module scope or anywhere else". It quotes Cloudflare's Bindings page, "Making changes to bindings". I re-read that page: the quote is accurate.
  - §3.3 and §7 now rely on this rule.
  - K-1 tests it twice:
    - in workerd (criterion 1: "removing a secret from `env` between two calls refuses the key on the second call");
    - in production (criterion 4: after `KEY_AGENT_PROBE` is deleted, every `whoami` is refused for a minute, and the time to the first refusal is recorded).
  - §2.1 states correctly that today's code parses the list on every request (`packages/core/src/auth.ts:20`).
- **B2: resolved.** I walked §6 step by step. No step leaves `e2e` or the cloud key without a working key.
  - **Step 0** copies the old hash list into the password manager. From then on, no way back needs the laptop.
  - **Step 3** proves that the Worker can list secrets, using a throwaway `KEY_AGENT_PROBE`, before any real client is changed. If listing fails, the report says to stop, and nothing depends on the new path yet.
  - **Step 4 (`e2e`)** checks `whoami` with the new key (`e2e`, `via: key-secret`) **before** `gh secret set`. Until step 9, the old `e2e` key stays valid through the list.
  - **Step 5 (cloud)** proves the new key from a terminal before the network secret is replaced. The old key also stays valid until step 9.
  - **A deploy between steps.** If a deploy's smoke fails and its rollback undoes a secret change made during that deploy, the rule "check GitHub → Actions that no deploy runs" (§3.2 step 2, §3.4, §6) covers it. A rollback after step 4 returns to a version recorded after `KEY_E2E` was added, so `e2e` keeps working.
  - **Step 9** deletes the list. It relies on "a missing list disables only the list", and K-1 criterion 1 tests exactly that.
  - **Ways back.** Each way back uses only the password manager:
    - before step 4: revert K-1;
    - if step 3 fails: delete the probe;
    - after step 4: add the new fingerprints to `speck old key list`, then revert;
    - after step 9: paste the list back.

## Criteria

1. **New computer, with only a phone and a password manager: met.**
   - §3.2 now gives every step. Step 3 has the exact `claude mcp add --transport http --scope local spectral … --header …` command, and the key goes into it from a `read -rs` file, so it never shows on screen.
   - I confirmed the options with `claude mcp add --help` on the installed Claude Code (`--transport`, `-H/--header`, `-s/--scope local|user|project`).
   - The report honestly marks two things as reported but not re-read: that local scope takes precedence over the project's `.mcp.json`, and that the dashboard works on a phone (§10). Step 4 (`whoami`) catches either one failing.
   - The cloud-session variant is unchanged and sound.
2. **Every statement cited: met.** Round 1 checked 25 file-and-line citations. I checked the new ones, and all are accurate:
   - `scripts/agent-key.lib:47-48` (mode check), `58-66`, `59`, `63` (`mentions_key`);
   - `.mcp.json:3-6`;
   - `infra/MANUAL.md:127-129` (the `jq` check);
   - `scripts/deploy-rollback:69-70` (`wrangler rollback "$recorded" --config … --yes --message …`);
   - `workers/api/src/store.ts:290, 297, 328`;
   - `packages/core/src/capabilities.ts:200-490` (from `publishArtifact` to the state capabilities), `525`;
   - `scripts/deploy-guard.test.sh`, `agent-artifact.test.sh` and `agent-publish.test.sh` exist.

   I re-read the new Cloudflare sources, and they match:
   - Bindings, "Making changes to bindings": the isolate-reuse passage.
   - Wrangler configuration, "Source of truth": "If you change your environment variables in the Cloudflare dashboard, Wrangler will override them the next time you deploy". `workers/api/wrangler.jsonc` doesn't set `keep_vars`.
   - Workers changelog, 2024-06-20: rollback confirmation when "the value of a secret is different", with `?force=true`.
   - Wrangler `rollback`: the docs list only `--name` and `--message` ("When specified, interactive prompts for rollback confirmation and message are skipped"), and no `--yes` or force option, as the report says.

   Still inferred, and listed in §10: listing `env` (step 3 settles it), how fast a deletion takes effect (K-1 criterion 4 measures it), whether `wrangler rollback --yes --message` passes the secret confirmation (K-1 criterion 5), that secrets are free, and the iPhone action.
3. **Decisions are the founder's: met.** K1 to K7 each have a recommendation and a reply. K2 is now a three-way choice. Nothing reads as decided.
4. **`e2e` and the cloud key never stop working: met.** See B2.
5. **`scripts/work-check lint`: met.** It printed `work-check: 50 task(s) ok`.

## Adversarial checks (the publish-key boundary)

- **K2 `either`, and how honestly the report states the weakening.** §1 and §7 now state the cost plainly. A key held as itself can be taken, all at once and including idle keys, by one bad deployed version. Those keys keep working after the deploy token is revoked. Fingerprints only lose keys that are used while the bad version runs. The report also says this doesn't widen *who* can break the boundary. That is accurate: the Editor role can already add a key, which round 1 checked against the docs. Calling it "real but modest" is fair at this stage. Making `founder` and `e2e` fingerprints is the right split: `e2e` is sent at every smoke anyway, and `founder` is idle most of the time.
- **A new edge in `either` (suggestion N1).** A bare 64-hex fingerprint pasted without `sha256:` passes the key-form rule (32 to 128 letters and digits). That fingerprint string would then itself be a working key. Today's list and `speck old key list` hold bare fingerprints, so this mistake is plausible. The client whose key it should be would fail its `whoami`, so the mistake gets noticed. But until it is fixed, the fingerprint is a credential. This doesn't open the boundary without a mistake, so it is not blocking.
- **Labels.** Only `e2e`, `founder` and `agent:[a-z0-9-]+` can now be made (§3.1), so `guest`, a bare `agent` and an empty `agent:` are impossible. K-1 criterion 1 tests `KEY_GUEST`, `KEY_AGENT` and `KEY_agent_x`. The mapping from secret name to label is one-to-one.
- **Text versus Secret.** This is now in §3.1 and §7, with "Type: Secret" in every procedure and a `deploy-guard` check that refuses a `KEY_…` name under `vars`, tested in K-2.
- **Rollback confirmation.** K-1 criterion 5 makes the founder try the rollback once in production with a changed secret, then delete the probe again. It is a sensible, reversible way to settle an unverified point, done with no deploy running.
- **Timing and logs.** Unchanged and sound: both sides are hashed, and the log guard is untouched.

## Alignment

The report keeps AP-009 (authentication stays in `packages/core`), AP-003 (the old list is removed in K-3), AP-014 and AP-025 ($0, no new resource), and AP-017 (each build task has acceptance criteria proven in production). The fit with the stage holds: one user, $15 a month.

## Blocking issues

None.

## Suggestions (none needs another round)

- **N1.** In K-1, either refuse a key-form value that is exactly 64 lowercase hex characters, or have the manual say that a fingerprint must start with `sha256:`. Without the prefix, the fingerprint itself becomes the key. New keys come from the password manager in mixed case, so refusing bare 64-hex values costs nothing.
- **N2.** Keep the key out of process listings:
  - the `whoami` check in §6 puts it on `curl`'s command line (`-H "Authorization: Bearer $k"`);
  - §3.2 step 3 puts it on `claude`'s command line (`$(tr …)`).
  
  It stays out of shell history in both, but it is visible in `ps` while the command runs. For `curl`, read the header from stdin (for example `-H @-`, if the installed curl supports it), as the repository's scripts already do. This is minor on a single-user computer.
- **N3.** Step 0 needs the first laptop once. Say that it must be done while that laptop is still at hand, and before step 4.

## Advice on K1 to K7

- **K1: A.** Accept it. It removes the whole-list failure mode for $0, and the comparison with B and C holds.
- **K2: either.** Accept it, with N1 added to K-1. Use fingerprints for `founder` and `e2e`.
- **K3: as recommended.** Accept, with made-up computer names.
- **K4: keep.**
- **K5: password manager.**
- **K6: as recommended.**
- **K7: not now.**
