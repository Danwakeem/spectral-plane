---
task: T-0056
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 60b67eab22f3ef2f330ae394fcdf10ad3fa0c34a
verdict: pass-with-notes
---

# Verification of T-0056 (scripts and manual for per-key secrets)

I reviewed `git diff origin/main...HEAD` at `60b67ea`. `60b67ea` is a merge of `f9066cc` (the worker's commit) with `origin/main` at `1d0e96e`. `git diff --stat f9066cc HEAD` shows one file only: `work/tasks/T-0055-key-secrets/result.md`, +28 lines (T-0055's proof after the merge). I read every changed line of the scripts, `auth.ts`, the tests and the manual's "Publish keys" section. I checked them against R-0009 §3 and §6, against T-0055's probe facts, and against each line of the contract's threat model. I probed the scripts with hostile inputs in a scratch copy, using made-up keys only. Nothing blocks. The suggestions below can wait for K-3 or later.

## Blocking findings

None.

## Criteria

1. **Pass.** `agent-artifact.test.sh` uses the made-up 40-character mixed-case key `Qm7Z…KxD`. With it, `whoami` prints `label: agent:claude-code-desk` and `via: key-secret`, and the key goes only to curl's stdin as `header = "Authorization: Bearer …"`. `agent-publish.test.sh` sends mixed-case keys, a 32-character key, a 128-character key, 64 hex in capitals and 64 zeros on stdin. In both suites, echoes of the key in capitals, in lower case, as 16 characters in a row and as base64 are withheld. My own probe of `mentions_key`: it withholds the upper-cased key, the lower-cased key, 16 characters in a row, and 16 characters with the case of each letter swapped. It shows 15 characters, as before. For a hex key the behaviour is unchanged: the key in capitals and 16 characters in a row are withheld, and 15 characters plus one more are shown.
2. **Pass.** `bash scripts/deploy-guard.test.sh </dev/null` gives `deploy-guard.test: 540 passed, 0 failed` (exit 0). That includes `KEY_AGENT_CLAUDE_CODE_DESK` under the top-level `vars` and under `env.staging.vars` (both refused), and `VIEW_BASE_KEY` and `MONKEY_X` (both pass). `scripts/deploy-guard` gives `deploy-guard: ok (2 wrangler config(s))`.
3. **Pass.** `BARE_FINGERPRINT` is now `/^[0-9a-fA-F]{64}$/` (`packages/core/src/auth.ts:22`), with literal ranges only. `auth.ts` has no `\u` or `\x` escapes (`grep -c` gives 0). The only other change in that file is a comment (`auth.ts:76-77`). The new test in `workers/api/test/keys.test.ts:63-75` covers lower, upper and alternating-case hex 64, presented as the value, in capitals, in alternating case and as its hash. It also checks that 63 hex, 65 hex and 64 characters with one non-hex letter still work. The other 45 key tests are unchanged and pass.
4. **Pass.** I read the manual as the founder on a phone (details below). "Add a key" steps 1 to 3 need only the password manager and the Cloudflare dashboard. Step 4 onwards is at the new computer, as R-0009 §3.2 says. Every command that handles a key reads it with `IFS= read -rs k`, so nothing is echoed and nothing goes into history, and the history keeps only `$k`. Key files are written with `printf %s` (no trailing newline) under `umask 077` plus `chmod 600`. The hand check sends the key to `curl --config -` on stdin. The one place a key is in a process's arguments, `claude mcp add --header`, is stated (`infra/MANUAL.md:182`). In a scratch `HOME`, with a made-up key, `claude mcp add … --header "Authorization: Bearer $k"` (Claude Code 2.1.346) printed `"Authorization": "[REDACTED]"`, and `claude mcp get` printed the same. The key is not shown on screen.
5. **Pass.** All the suites in Scope pass (see "What I ran").
6. After the merge; not judged here.

## Threat model, line by line

- **No script prints, logs or stores a key beyond its key file.** `set +xv` and `local +x key`/`lkey` are unchanged, and `lkey` is in both suites' list of names a caller might export. `show_whoami` prints only the jq-rendered `label:`/`via:` lines, after checking their shape and after `mentions_key`. No temporary file holds the key. **Process arguments:** the scripts pass the key only through the `printf` built-in into `curl --config -` and `jq` stdin. The manual states the one place it cannot avoid (`claude mcp add`).
- **The widened key-file rule.** The byte pattern `(3[0-9]|4[1-9a-f]|5[0-9a]|6[1-9a-f]|7[0-9a]){32,128}(0a)?` admits exactly the bytes `0-9A-Za-z`. Each alternative eats two hex digits from the start, so it stays aligned. I fed it these, and each was refused: `@ [ \` { : / " \`, a CR, CRLF, a tab, a leading `-`, a leading newline, a newline inside the key, `é` and a full-width `Ａ`. The key followed by one newline is accepted. So the `header = "Authorization: Bearer %s"` line can never hold a quote, a backslash or CR/LF: no header or config injection, and no value that looks like an option. The rule never refuses a value the manual tells the founder to use (40 letters and digits, `openssl rand -hex 32`, 64 zeros).
- **The redaction check covers mixed-case keys.** Yes (criterion 1). Base64 is still compared in the key's own case, as documented.
- **The manual never says to paste a key into a chat, URL or Text variable.** It forbids this outright (`MANUAL.md:115`). Every place where a key is added says Secret: the rule at `:134`, add at `:171`, leaked at `:235`, `e2e` at `:243` and the old list at `:287`.
- **`KEY_…` can never be committed under `vars`.** I tried to bypass the check. Comments and trailing commas are refused earlier ("must be plain JSON"). `env.<x>.vars` is caught by `..`. `key_a` is caught by `ascii_upcase`. `"KEY_A"` is decoded by jq and caught. `"vars"` given twice: jq and `JSON.parse` both keep the last one, so the check sees what Wrangler sees (I assume Wrangler's JSONC parser also keeps the last; not run). `" KEY_A"` and a BOM-prefixed name pass, but `KEY_NAME` in `auth.ts` is anchored, so neither is a key. `wrangler.toml` is refused.
- **Tightened value rule** (`auth.ts`). It refuses only 64-hex values, in any case. The manual tells the founder to use 40 characters and says not to use 64 hex (`MANUAL.md:131`). Fingerprints still use the `sha256:` form. It accepts nothing it did not accept before.
- **Take-down and the viewer.** The diff does not touch `capabilities.ts`, `workers/view` or `.github/`.
- **`SPECTRAL_AGENT_PROXY`.** The diff does not touch `setup_curl_env`. The tests' `unset` lies only in the test files, and `proxy_run` sets `SPECTRAL_AGENT_PROXY=session` explicitly for the placeholder `whoami` case. Production with `session` is therefore unchanged. `agent-publish.test.sh` run with `SPECTRAL_AGENT_PROXY=session` exported also gives 508 passed.

## The manual, read as the founder on a phone

- **Names, values and labels match `auth.ts`.** The name table and the agent-name rule match `KEY_NAME`. The value rule matches `KEY_FORM`, `FINGERPRINT_FORM` and the 64-hex refusal. Both "a new line after the key opens nothing" and "make sure nothing follows it" are correct (JS `$` without the `m` flag). `founder`-as-`guest` matches `flagDistinctId` (`workers/api/src/flags.ts:124-127`).
- **Step order.** Each step keeps `e2e` and the cloud session working:
  - `e2e`: `whoami` is checked before GitHub is touched, the old list keeps the old key until step 9, and the procedure says not to merge between steps 3 and 6. A passing smoke after `gh secret set` implies `key-secret`, because the new key is in no list.
  - Cloud session: the key is proven from a terminal before the network secret is replaced.
  - First laptop: after step 0, no step needs it. Step 11 only deletes files there.
- **Probe facts are stated correctly.**
  - `MANUAL.md:162` says "still refused for about 8 seconds, so wait ten" and "refused within about 3 seconds". That matches T-0055's table.
  - `:257` says "accepted within about ten seconds".
  - `:163` and `:257` say the rollback check was **not** run.
- **Nothing undecided is stated as decided.** K1 to K7 are accepted (2026-12-12). Value forms and labels follow R-0009's recommendations, which were accepted.

## Suggestions (none blocks)

- **S1. `whoami` label check allows a trailing newline.** In `scripts/agent-artifact:318`, jq's `test("^…$")` matches before a final newline. So `{"label":"e2e\n","via":"key-secret"}` prints `label: e2e`, then an empty line, then `via: key-secret`. I reproduced it with `jq -rn`. It is cosmetic: only one trailing `\n` gets through, never an escape sequence. Using `\\A…\\z` (as the manual's `jq` check does) would close it. The cap of 64 characters on the label could also refuse a long, valid `KEY_AGENT_…` label. K-3 could fix both when it drops `via`.
- **S2. The way back after step 10.** `MANUAL.md:271` says "After step 9: paste `speck old key list` back … The old keys work again at once". After step 10 (K-3) the code no longer reads the list, so this works only between steps 9 and 10. After step 10, K-3 must be reverted first. The text comes from R-0009 §6; one clause would fix it.
- **S3. Rollback failure is not named.** `MANUAL.md:163` covers a rollback that puts back a deleted key. T-0055 also said an automatic rollback may **fail** after a key change, leaving the new version live. Adding a sentence about this would complete it.
- **S4. Two small wording gaps.** Migration step 6 for `founder` (`MANUAL.md:260`) does not say **Secret**, and "Replace a key that may have leaked" (`:235`) does not repeat "check no deploy is running". The general section above both covers them, but every other procedure names both.
- **S5. On the first laptop, add-a-key step 6 overwrites the existing `publish-key` (`agent:claude`)** before the new key is proven. The old key still works through the old list, but the laptop then holds no copy of it, and it is not in the password manager. If the new key fails, the laptop's scripts stay refused until the secret is fixed. Writing to a new file first, or noting this, would avoid it.
- **S6. Pre-existing, not new.** An API error message is printed raw after the key-redaction check, with no filter for control characters. A hostile answer from our own API could carry terminal escapes. This applies to every `agent-artifact` command, not only `whoami`.

## Which `packages/core` the tests loaded

- **The worktree.** `readlink -f node_modules/@spectral/{core,api,view}` in the worktree gives `/home/user/spectral-plane/.worktrees/T-0056/{packages/core,workers/api,workers/view}`. All three links are git-ignored.
- **A separate copy.**
  - I unpacked `git archive HEAD` into `$TMPDIR/spectral-plane/T-0056/rev.lI2QRe/arch`. Its fresh `node_modules` links every package of the main checkout except `@spectral`, whose three links point into the copy (`readlink -f` gives `…/arch/packages/core`).
  - In the copy I put back the old regex `/^[0-9a-f]{64}$/`. `keys.test.ts` then failed: "1 failed | 45 passed", and the failure was exactly the new test.
  - I restored `auth.ts` from `git show HEAD:` and got 46 passed.

  So the test process loads the `packages/core` beside it.

## What I ran (at `60b67ea`)

- `npm run check`: exit 0.
- `npx vitest run --project workers` (worktree): `Test Files 14 passed (14)`, `Tests 540 passed (540)`.
- `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null`: `1066 passed, 0 failed`.
- `PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null`: `508 passed, 0 failed`. With `SPECTRAL_AGENT_PROXY=session` exported: `508 passed, 0 failed`.
- `bash scripts/deploy-guard.test.sh </dev/null`: `540 passed, 0 failed`.
- `scripts/deploy-guard`: `ok (2 wrangler config(s))`.
- `shellcheck` on `agent-key.lib`, `agent-artifact`, `agent-publish`, `deploy-guard` and the three test scripts: exit 0, no output.
- `scripts/work-check lint`: `53 task(s) ok`. After this file was written it still passes.
- `scripts/work-check contract-diff origin/main`: `52 contract(s) unchanged since origin/main apart from status`.
- Scope: the diff touches no `.github/`, no `infra/` other than `MANUAL.md`, no `scripts/deploy-rollback` and no governance file.
- Hostile probes, in `$TMPDIR/spectral-plane/T-0056/rev.lI2QRe` with made-up keys only:
  - `load_key` and `mentions_key`, sourced from the worktree's `agent-key.lib`.
  - The `deploy-guard` jq expression on hand-made configs.
  - `claude mcp add`, `get` and `remove` in a scratch `HOME`.
- Not run: anything against production, `npm run test:browser`, the view and smoke suites (nothing they cover changed).
