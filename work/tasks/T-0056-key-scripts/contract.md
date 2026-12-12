---
id: T-0056
title: Scripts and manual for per-key secrets (R-0009 task K-2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: boundary
---

## Objective
T-0055 made the Worker accept one secret per key and added `whoami`; a probe in production proved it (see `work/tasks/T-0055-key-secrets/result.md`, including "Proof after the merge" if present on your base). The founder accepted R-0009's K1 to K7 on 2026-12-12. This task makes the repository's scripts work with the new keys and rewrites the manual so the founder can add or remove a key from a phone with a password manager, without the first laptop. Read `docs/research/R-0009-publish-keys.md` §3.1 to §3.4, §6, §7 and §8 (task K-2 and "Proposed changes to `infra/MANUAL.md`") first; they are the specification.

## Scope
- `scripts/agent-key.lib`: accept a key of 32 to 128 ASCII letters and digits as well as today's 64 hex (the placeholder of 64 zeros still works with `SPECTRAL_AGENT_PROXY=session`). `mentions_key` lower-cases both the response text and the key before comparing, so a mixed-case key echoed in any letter case is caught. Nothing prints a key.
- `scripts/agent-artifact whoami`: prints the label and `via` from `GET /v1/whoami`; exit status non-zero when the key is refused. Tests in `scripts/agent-artifact.test.sh` on the main path, and for the two `agent-key.lib` changes where that library is tested today.
- `scripts/deploy-guard`: refuse a `vars` entry whose name starts with `KEY_` in `workers/api/wrangler.jsonc` (a key under `vars` would be public). One refusing case and one passing case in `scripts/deploy-guard.test.sh`.
- `packages/core/src/auth.ts` (two small follow-ups from the T-0055 review, with tests in `workers/api/test/keys.test.ts`): a key-form secret value that is exactly 64 hex characters in any letter case is refused (today only lowercase is); the comment near the comparison says that only the old list stops early.
- `infra/MANUAL.md`, section "Publish keys": rewritten as R-0009 proposes. It must contain: the name rule and value rule; that the type is always **Secret, never Text**, and why; where each client's key lives (password manager; `e2e` also in GitHub); four procedures written for the Cloudflare dashboard on a phone: add a key, remove a key, lost device, replace the `e2e` key (new key checked with `whoami` before `gh secret set` or the GitHub settings page); how to write a key file and the Claude Code MCP setting without the key appearing on screen or in shell history, and without a trailing newline (`printf %s`); a table of labels in use (label, secret name, value form, where the plaintext is kept), marking today's labels as still on the old list; the migration steps of R-0009 §6 as a checklist with step 0 first (copy today's hash list into the password manager while the first laptop is at hand); what the probe found (a new key can take about ten seconds to be accepted everywhere, a deleted key was refused within about three seconds); check GitHub → Actions that no deploy is running before changing a key; that the rollback check was not run, so after an automatic rollback check `whoami` for any key deleted recently and delete its secret again; that the `founder` label is treated as `guest` for feature flags today (`workers/api/src/flags.ts`), so a `KEY_FOUNDER` key sees only flags that are on for guests. Keep the old-list procedure in a short "until the migration ends" subsection.
- `workers/api/README.md` and `scripts/` help texts where they describe keys.
- Run before you report: `npm run check`, `npx vitest run --project workers`, `PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null`, `PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null`, `bash scripts/deploy-guard.test.sh </dev/null`, `shellcheck` on each script you touched, `scripts/deploy-guard`, `scripts/work-check lint`.
- Out: `.github/`, `infra/` other than `MANUAL.md`, removing the old list (K-3), `scripts/deploy-rollback`, the viewer, governance files. No real key anywhere; tests use made-up values.

## Acceptance criteria
1. With a made-up mixed-case key of the new form, the script tests show `agent-artifact whoami` printing the label, and `agent-publish` sending the key; an error response that echoes the key in another letter case is withheld.
2. `scripts/deploy-guard.test.sh` passes with a case that refuses a `KEY_…` name under `vars`; `scripts/deploy-guard` passes on the repository.
3. A key-form secret of 64 uppercase or mixed-case hex characters opens nothing; all other key tests pass unchanged.
4. The manual's "add a key" procedure can be followed with only a phone browser and a password manager, and every command in the manual that handles a key keeps it off the screen and out of shell history.
5. All suites named in Scope pass.
6. After the merge (does not hold up the merge; appended to the result): `SPECTRAL_AGENT_PROXY=session scripts/agent-artifact whoami` from the executive's cloud session prints `agent:claude-code` and `legacy-list`; the founder follows "add a key" once for real when the migration reaches it.

## Threat model
- **Publish keys:** no script prints, logs or stores a key beyond its key file; a key never appears in a process's arguments where the script can avoid it (say where it cannot); the redaction check now covers mixed-case keys; the manual never tells the founder to paste a key into a chat, a URL, or a Text variable; a `KEY_…` name can never be committed under `vars`.
- **The tightened value rule** must not refuse any value the manual tells the founder to use, and must not accept more than before.
- **Take-down and what the viewer serves:** untouched.
- **The reviewer checks:** each line above; that every manual procedure matches what `auth.ts` accepts (names, values, labels); and the manual against R-0009 §3 and §6 for a step that could leave `e2e` or the cloud session without a working key.

## Budget / stopping condition
About 100 tool steps. If a script cannot keep a key out of process arguments without a new dependency, stop short of adding one and report it.
Review rounds: 2
