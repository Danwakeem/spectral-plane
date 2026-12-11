---
id: T-0051
title: Clean-ups the reviewers suggested for the state work
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
Close the small suggestions reviewers left on T-0044 to T-0048, so they stop being carried from handoff to handoff. The founder asked for this on 2026-12-11. Each item is small; none changes what the API or the viewer answers.

## Scope
1. `scripts/smoke`: the guest write is now on for guests in production. The step "state: guest change" must succeed; "guest writes OFF, not checked" no longer passes the smoke. Keep the whole-state skip ("state: OFF, not checked") as it is. Update the passing and failing cases in `workers/api/smoke-test/smoke.test.mjs`.
2. `scripts/agent-artifact state ID wait`: if `sleep` itself fails, the wait stops with one clear line and a non-zero exit instead of asking in a tight loop. One test.
3. `scripts/agent-artifact` and `scripts/agent-publish`: `--help` works even when `SPECTRAL_AGENT_PROXY` holds a bad value. One test each, or one where the code is shared.
4. `scripts/agent-artifact.test.sh`: the bad-answer case with `5.0` checks the exact message, not only its start.
5. `scripts/deploy-guard` suite: one case that `workers/view/src/header-constants.ts` may name `Access-Control-Allow-Origin`, and one that another file under `workers/view/src/` may not.
6. Documents only:
   - `workers/view/README.md`: one sentence that a redirect answered under `/s/` would let a page reach any speck.page path, so `/s/` must never redirect.
   - `docs/research/R-0008-*.md` line about OpenCode automations being off by default: the reviewer of T-0045 said this is wrong. Read `work/tasks/T-0045-push-delivery/verification.md`, and correct the sentence only as far as that evidence goes. If the evidence does not settle it, leave the sentence and say so in your result.
   - `docs/research/R-0007-shared-state-design.md`: where it describes T-0043's rule, make it say what the code does (a request with `Origin` or `Sec-Fetch-Site` is treated as having no key on `/v1` and MCP). Read `work/tasks/T-0043-*/` first.
- Run before you report: `PATH=/usr/bin:/bin bash scripts/NAME.test.sh </dev/null` for each script suite you touched (the session wraps `rm`, which breaks the suites' sandbox; the deploy-guard suite needs the normal `PATH` for one ruby case, so run it both ways and report both), `npx vitest run --project smoke`, and `shellcheck` on what you changed. If you cannot run one, say so in the first line of your result.
- Out: `packages/`, `workers/api/src/`, `workers/view/src/`, `workers/api/src/wait.ts` and its test (T-0049 is still open), `.github/`, governance files, any change to how `curl` receives the proxy address, and treating an empty `Origin` as present (that is a boundary change and needs its own contract).

## Acceptance criteria
1. With the guest flag reading off, the smoke fails at "state: guest change"; with it on, it passes as today.
2. A failing `sleep` ends the wait with a non-zero exit and one line; the existing wait tests pass unchanged.
3. `--help` prints the usage with `SPECTRAL_AGENT_PROXY=yes` set.
4. Every suite touched passes; `shellcheck` is clean.
5. The three document changes say only what the named evidence supports.

## Budget / stopping condition
About 60 tool steps. If an item turns out to need a change outside the scope, leave it, say why in the result, and finish the rest.
Review rounds: 1
