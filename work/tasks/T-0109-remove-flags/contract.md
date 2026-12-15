---
id: T-0109
title: Take feature flags out of the product
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
The founder, 2026-12-15: "I think we should get rid of all these feature flags that we have this app is at the end of the day preproduction so it's probably premature of me to introduce future flagging. I want that once it's in production, but I don't think we need it right now." Recorded as FDN-063. Context: each MCP and HTTP request asks PostHog about several flags with a one-second limit and treats no answer as off; the founder was seeing an occasional "MCP Resource not found" from ChatGPT on Save in the chat view, which fits one slow lookup removing a tool for one request (unconfirmed; the Worker keeps no logs).

After this task the product makes no flag lookup at all. Every feature that is on today for the founder is simply on. Two things stay off, as fixed behaviour with no lookup, until the founder decides otherwise:
- **`sign-in-email-join`** (joining accounts by matching email at sign-in): **on** (amended 2026-12-15 by the founder: "Think we should keep email join on"). It joins only through the server-rendered join question, never silently, with every existing guard kept.
- **`spectral-image-shrink`** (Cloudflare Images): it can incur a charge and waits on the founder's dashboard check (AP-025); it stays off.

Read `workers/api/src/flags.ts`, every use of it (`grep -rn` for the flag names and for `flags` in `workers/api/src` and `packages/core/src`: at least `mcp.ts`, `http.ts`, `app.ts`, `account.ts`, `oauth.ts`, `view.ts`, `revise.ts`, `state.ts`, `wait.ts`, `comments.ts`, `preview.ts`, `profile.ts`, `images.ts`, `fetch-image.ts`, `index.ts`, `env.ts`, `capabilities.ts`, `log-guard.ts`), the flag cases in `workers/api/test/`, `workers/api/smoke-test/`, `scripts/smoke`, `scripts/agent-flags` and its test, `scripts/deploy-guard`, `scripts/deploy-preflight`, `workers/api/wrangler.jsonc`, `infra/` (read only) and the READMEs.

## Scope
- **List every flag first** (name, what it gates, where): put the table in the result. Expected names include `spectral-revise`, `spectral-state`, `spectral-wait`, `spectral-preview-images`, `spectral-oauth-connectors`, `spectral-image-fetch`, `spectral-chat-preview`, `spectral-comments`, `spectral-profiles`, `sign-in-google`, `sign-in-email-join`, `spectral-image-shrink`. If you find a flag not named here, treat it as "on" only if its feature is clearly one the founder uses today (say why); otherwise stop and report.
- **Remove the lookups.** Every gated path becomes unconditional (on), except image-shrink, which becomes unconditionally off (email-join is on, as amended above): remove their dead branches only where that is simple and safe; where the off path is what runs today, keep exactly today's off behaviour and its tests. Do not delete the email-join or image-shrink feature code itself (the founder may turn them on later by a code change); leave one clearly named constant or one obvious place per feature and say where in the README.
- **Remove the mechanism:** `flags.ts`, the OpenFeature dependencies, the PostHog flags call, `logFlagFailure` and the flag fields of the log guard, the `POSTHOG_PROJECT_TOKEN` var if nothing else uses it (check for analytics or any other PostHog use first; if something else uses PostHog, keep that and say so), flag plumbing in `env.ts`, and what `deploy-guard` / `deploy-preflight` check about flags. Lockfile updated. `scripts/agent-flags` and its test: remove them and their entry in `scripts/test-scripts`, unless another script depends on them (then report).
- **Answers must not change shape for today's "all on" caller.** The production smoke runs as the house key `e2e` with the flags on; after this task the same answers come with no lookup. `scripts/smoke` loses only steps and conditions that exist to cope with a flag being off; the harness (`workers/api/smoke-test/smoke.test.mjs`) keeps its passing case as production sees it and its failing cases, and loses flag-off cases. **A smoke failure rolls the deploy back: prove every remaining step against the harness.**
- **Who gets what stays decided by the capabilities** (AP-009). Some answers differ by caller today for reasons other than flags (for example `saveComment` and `people` in `preview_page` only for a caller with an account; app-only tools; founder-only inputs): keep every such rule exactly. Only the flag condition goes.
- **Tests:** delete tests that only assert flag-off behaviour or the flag mechanism; keep every other test with its assertions unchanged apart from removing flag setup. List deleted tests by name with one line each in the result. No coverage-only replacements.
- **Docs:** `workers/api/README.md`, `workers/view/README.md`, `work/README.md` and any doc that tells a reader to manage flags. Do not edit `AGENTS.md` (governance): write the proposed new text for its code-map row `workers/api/src/flags.ts` and for "Manage flags with `scripts/agent-flags`" in the result.
- **Parallel work:** T-0107 (the React app shell, new files plus new routes in the Worker's routing) and T-0105 (`workers/api/src/page-preview.html` and its browser tests) are in flight. Keep your edits to the flag conditions and their plumbing; no unrelated refactoring, no reformatting.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: PostHog's own project (the executive archives the flags there after the deploy), `infra/`, governance files, turning image-shrink on, any new configuration mechanism to replace flags.

## Threat model
- **Nothing that is off for a reason may come on.** Cloudflare Images shrinking must be provably off after this task (tests: the same answers as today's flag-off case). Email-join is on (amended) and must still join only after the person answers Yes on the join question.
- **Nothing gains a wider audience by accident.** A flag was sometimes the only thing limiting a feature to the founder's account, the `e2e` key or one agent. For each flag, state who can reach the feature after removal and confirm the capability's own authorization still holds (publish keys, take-down, what the viewer serves, app-only tools, founder-only routes, OAuth connectors). `spectral-image-fetch` makes the Worker fetch a URL an agent names: confirm its existing guards (host rules, size and type limits, no private addresses) do not depend on the flag.
- **The emergency off switch is gone.** After this task, turning the chat view or comments off means a rollback or a deploy. Say so in the README where the flags were described.
- The three boundaries hold: publish keys, take-down, what the public viewer serves.

## Acceptance criteria
1. No code path asks PostHog for a flag or reads one; `grep` finds no flag lookup in `workers/` or `packages/` outside this task's records; the OpenFeature packages are gone from the lockfile.
2. Every feature on for the founder today works with no lookup (existing tests, with flag setup removed, pass with assertions unchanged); image-shrink is off (tests); email-join is on and asks first (tests).
3. The smoke harness passes as production sees it and fails in its failing cases; `scripts/deploy-guard` and `scripts/deploy-preflight` pass and no longer mention flags.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npx vitest run --config vitest.browser.config.ts`, `bash scripts/test-scripts` (or each remaining `scripts/NAME.test.sh`), `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass. After merge: the deploy's smoke passes.

## Budget / stopping condition
About 160 tool steps. Checkpoint with a commit if near a limit (AP-023). Stop and report if removing a flag would turn on something that can incur a charge, create a resource, or reach people other than the founder in a way the flag alone was preventing.
Review rounds: 2
