---
task: T-0056
author: worker
---

## Summary

The scripts now take keys of the new form, `agent-artifact whoami` exists, `deploy-guard` refuses a `KEY_…` name under `vars`, `auth.ts` refuses a 64-hex key-form value in any letter case, and the manual's "Publish keys" section is rewritten for a phone and a password manager. Criteria 1 to 5 are met. Criterion 6 is for after the merge.

## What changed

- `scripts/agent-key.lib`: the key file may hold 32 to 128 ASCII letters and digits (today's 64 hex included; the 64-zero placeholder passes), then at most one newline. The message now says so. `mentions_key` lower-cases the key as well as the text, so a mixed-case key echoed in any letter case is caught. Nothing prints a key.
- `scripts/agent-artifact`: `whoami` (function `show_whoami`, because a function named `whoami` would shadow the command and fail `shadowing.test.sh`). It sends `GET /v1/whoami` through the same `request`, prints `label: …` and `via: …` only after checking their shape (a missing `via` is allowed, for K-3), withholds an answer that resembles the key, and exits 1 on a refusal. Help text updated. `scripts/agent-publish` help text updated.
- `scripts/deploy-guard`: one more problem in `check_wrangler_config`: any `vars` object, top level or in an environment, with a name that starts with `KEY_` (any letter case) is refused.
- `packages/core/src/auth.ts`: `BARE_FINGERPRINT` is now `/^[0-9a-fA-F]{64}$/` (literal character ranges, no escapes); the comment at the old-list comparison says only the old list stops early (T-0055 review S1, S5).
- `infra/MANUAL.md`, "Publish keys": rewritten. Contents: name rule and value rule; Secret never Text, and why; where each client's key lives; table of labels (today's four marked as still on the old list); "before you change any key" (no deploy running; what the probe found: about 8 seconds to be accepted everywhere, about 3 seconds to be refused, each change is a deployment; the rollback check was not run, so after a rollback check `whoami` for keys deleted or added recently); procedures for add a key, remove a key, lost device, replace a leaked key and replace `e2e` (new key checked with `whoami` before `gh secret set` or the GitHub page); key file and Claude Code MCP setting written with `IFS= read -rs` and `printf %s`; check-by-hand and make-a-fingerprint blocks; the `founder`-is-`guest`-for-flags note; the §6 migration as a checklist with step 0 first, and the way back; and "Until the migration ends" keeps the old-list procedure and says not to add new labels to it (S2).
- `workers/api/README.md`: key file format, the 64-hex rule in any case, `whoami` in the script's command list, a link to the new manual heading.
- Tests: `scripts/agent-artifact.test.sh` (whoami main path, refusal, bad shapes, mixed-case echo withheld, placeholder with `SPECTRAL_AGENT_PROXY=session`, key-file rules), `scripts/agent-publish.test.sh` (new key-file rules, mixed-case key sent on stdin, mixed-case echoes withheld), `scripts/deploy-guard.test.sh` (two refusing cases, one passing case; `EXPECTED_CHECKS` 537 to 540), `workers/api/test/keys.test.ts` (one new test; the rest unchanged). Both key-script suites now `unset SPECTRAL_AGENT_PROXY` at the start: a cloud session sets it, and without this two proxy-off checks failed there (before my change too).

## Evidence per criterion

1. Mixed-case key of the new form (`Qm7Z…KxD`, made up; 40 characters).
   - `agent-artifact.test.sh`: `whoami` prints `label: agent:claude-code-desk` and `via: key-secret`; the key is sent on curl's stdin only; echoes of the key in capitals, lower case, in part (12 and 16 characters) and as a "code" are withheld.
   - `agent-publish.test.sh`: a mixed-case key, the shortest (32) and longest (128) forms, 64 hex in capitals and 64 zeros are sent as the header on stdin and publish; echoes in capitals, lower case and base64 are withheld.
   - Teeth: with `lkey=${key,,}` changed back to `lkey=$key`, the suites failed (publish 6, artifact 10 failures); restored.
2. `bash scripts/deploy-guard.test.sh`: `deploy-guard.test: 540 passed, 0 failed`, including a `KEY_AGENT_CLAUDE_CODE_DESK` under `vars` (top level and in an environment) refused with `vars holds KEY_AGENT_CLAUDE_CODE_DESK: a publish key under vars would be public`, and `VIEW_BASE_KEY` and `MONKEY_X` passing. `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`.
3. `npx vitest run --project workers workers/api/test/keys.test.ts`: 46 passed (45 before). The new test: a key-form value that is 64 hex in lower, upper and alternating case opens nothing (also when the value, its capitals or its hash is presented); 63-hex, 65-hex and a 64-character key with one non-hex letter still work. With the old regex restored it fails; I restored the fix. Full `--project workers`: Test Files 14 passed, Tests 540 passed (539 before + 1).
4. The manual (read against `auth.ts`): the names match `KEY_NAME`; values match `KEY_FORM`, `FINGERPRINT_FORM` and the 64-hex refusal; the add procedure needs a phone browser (Cloudflare dashboard, password manager) and, for the new computer's own setup, its terminal. Every command that handles a key reads it with `IFS= read -rs k` (nothing shown, nothing in history), writes it with `printf %s`, and passes it to curl on stdin or inside the shell. No procedure puts a key in a chat, URL or Text variable.
5. Tails of the runs, all after the last edit:
   - `npm run check`: exit 0
   - `npx vitest run --project workers`: `Test Files 14 passed (14)`, `Tests 540 passed (540)`
   - `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null`: `agent-artifact.test: 1066 passed, 0 failed`
   - `PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null`: `agent-publish.test: 508 passed, 0 failed`
   - `bash scripts/deploy-guard.test.sh </dev/null`: `deploy-guard.test: 540 passed, 0 failed`
   - `shellcheck scripts/*`: exit 0, no output
   - `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`
   - `scripts/work-check lint`: `work-check: 53 task(s) ok`
   - `bash scripts/shadowing.test.sh </dev/null`: `shadowing.test: 50 passed, 0 failed`

## Which `packages/core` the tests loaded

The worktree had no `node_modules`. I made one that links every entry of the main checkout's `node_modules` except `@spectral`, whose `core`, `api` and `view` link into this worktree (`readlink -f node_modules/@spectral/core` gives `/home/user/spectral-plane/.worktrees/T-0056/packages/core`), plus `workers/api/node_modules/zod`. The vitest cache was cleared first. Proof: with the fix in `packages/core/src/auth.ts` reverted by one character class, the new test in `keys.test.ts` failed; restored, it passed. All three links are git-ignored.

## Where a key is in a process's arguments

- In the scripts: nowhere. curl gets the key as a `header = …` line on stdin from the `printf` built-in; the redaction check feeds it to `jq` on stdin; everything else is a built-in comparison.
- In the manual, once, and it cannot be avoided without a new dependency: `claude mcp add … --header "Authorization: Bearer $k"` puts the key in the arguments of the `claude` process for a moment (another program of the same user could read it). The manual says so. It is not on screen and not in history. `gh secret set` is used with its prompt, and the check and fingerprint blocks use stdin.

## Not tried

- Nothing against production, and no real key. Criterion 6 (the cloud session's `whoami` printing `agent:claude-code` and `legacy-list`; the founder's real "add a key") is after the merge.
- The manual's dashboard wording, and the Cloudflare and GitHub pages on a phone, were not checked in a live browser, as R-0009 §10 says.
- `claude mcp remove spectral --scope local` (named in the manual for an existing entry) was not run; the `claude mcp add` form is from R-0009 §3.2.
- The rollback with changed secrets was not run (the probe did not run it); the manual says so.
- `npm run test:browser`, the smoke and view suites: nothing they cover changed.
- The suites were run in a cloud session with `SPECTRAL_AGENT_PROXY` set; the test files now unset it themselves.

## Proposals

- K-3 can drop the optional `via` branch in `show_whoami` (the `has("via")` test) with the field.
- The manual says a `founder` key is a guest for flags. If the founder should see agent flags, `flagDistinctId` could pass `founder` through; that is a product decision, not made here.
- A small `deploy-guard` check that no workflow runs `wrangler secret` (R-0009 §7 suggestion) is still open.
