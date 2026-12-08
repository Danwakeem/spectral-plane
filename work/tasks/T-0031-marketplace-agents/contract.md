---
id: T-0031
title: Recommend how to use the marketplace engineering team without losing this project's rules
status: in-review
objective: INIT-001
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-017, AP-020, AP-023, AP-025]
---

## Objective
A short report, `docs/research/R-0006-marketplace-agents.md`, that answers the founder's question: can we use the new marketplace agents without replacing what is specific to this project? It says what to adopt, change or skip, and gives a tested way to do it.

## Rationale
The founder maintains a public plugin, `engineering-team`, in https://github.com/Danwakeem/ai-marketplace, with the same four roles as ours. Two copies of the same operating model drift apart. Its skills are installed globally, but its agents are deliberately not: OpenCode merges same-named agents, and the plugin's reviewer allows raw `gh pr comment`, which would act as the founder (FDN-007).

## Relevant decisions
- AP-003: report an inadequate pattern; don't introduce a competing one. AP-017: prefer deterministic checks, and test meaningful behaviour. AP-020: Notion is a temporary home for records. AP-023: stay within model quotas. AP-025: spending and irreversible operations are the founder's.
- FDN-001: one task, one branch, one PR, owned by its assignee. FDN-002: authors and reviewer on different model families when both have capacity.
- FDN-007: agents act on GitHub only through `scripts/agent-git` and `scripts/agent-gh`.
- FDN-023: Cloudflare, PostHog and browser tools are denied to subagents. FDN-024: only the executive publishes. FDN-025: no recursive permission changes.
- Changes to `AGENTS.md`, `opencode.jsonc` and `.opencode/**` need the founder's approval and go through a PR. This task proposes them and makes none.
- This repository is public. Private records can't simply move into it.

## Scope
1. **Compare** the plugin at commit d117f87 with our `AGENTS.md`, `opencode.jsonc`, `.opencode/` and `work/README.md`: agent prompts, permissions, skills, review gate, status tooling, and its handoff and log files. One table: adopt, adapt, keep ours or skip, with the reason.
2. **Verify how OpenCode merges** same-named agents and permissions (global, project config, project agent files), in scratch projects with the installed version. Show the effective result, not only the documentation.
3. **Evaluate this proposed shape, and challenge it:** marketplace agents as a shared base, committed here so that updates arrive by PR; project knowledge in `AGENTS.md`; models and extra permissions in a thin project layer applied last. Compare it with keeping our agents and adopting only selected parts.
4. **Safety rules:** list every deny and allow rule we rely on, per agent, and show which survive under the recommended shape. Give a repeatable check that could run before any future update.
5. **Upstream fixes** worth making in the marketplace, such as the reviewer's raw `gh` rules.
6. **Records:** whether its repository-based handoff and log could help replace Notion, given that this repository is public. Options only.
7. **Migration plan and founder decisions:** small steps with a way back, and each decision in plain language with a recommendation.

## Non-goals
No change to governance files, installed agents or skills, the global OpenCode configuration, or the marketplace repository. No evaluation of its other plugins beyond `github-agent-identity` where it overlaps with our wrappers.

## Acceptance criteria
1. Every scope item is answered, or marked open with how to settle it.
2. Claims about merge order and permissions are shown by a command and its output on the installed OpenCode version. Anything not tested is labelled as inferred.
3. The safety-rule list covers every rule in `opencode.jsonc` and `.opencode/agents/*.md`, grouped where they share a purpose. No rule is lost without being named.
4. The recommendation states what we gain, what it costs to maintain, and when not to do it. "Keep ours" is considered honestly.
5. The summary fits on one page and is readable by someone who isn't an engineer.

## Dependencies
A copy of the plugin at d117f87, which the executive placed in `$TMPDIR/spectral-plane/T-0031/marketplace/`.

## Reviewer definition of done
Replay the merge tests, and look for a rule that the recommended shape silently loses. Blocking: a lost or weakened safety rule that isn't named, an untested claim about permissions presented as verified, or a decision presented as made when it is the founder's.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Aim for a report of about 250 lines. Keep model use low: inspect effective configuration instead of running agents wherever that is enough. Stop and report if a test would need to change the global configuration.

## Changes
- 2026-12-08, executive, approved by the founder after round 3 failed: **the repeatable update check is removed from this task.** Scope item 4 no longer asks for "a repeatable check that could run before any future update". The scripts `check-update.sh`, `check-update.test.sh` and `export-commit.sh` are deleted, and the report says that no automatic check exists yet. The check becomes its own task, with its own threat model, to be finished before we take any marketplace instructions. One extra review round is allowed. It covers only this removal and whether the report still claims anything that rested on the check.
