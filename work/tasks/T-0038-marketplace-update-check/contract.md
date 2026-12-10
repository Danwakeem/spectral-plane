---
id: T-0038
title: Check that a marketplace install leaves every agent's permissions at least as strict as today's
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017, AP-025]
---

## Objective
Before we take any of the marketplace's shared agent instructions (R-0006 §9 step 3), one command tells us whether the agents an install would produce are at least as strict as ours, for every agent and every rule, and names each rule that got looser. Without that check, an update could quietly widen what our agents may do.

## Rationale
R-0006 §5 ("There is no automatic check for marketplace updates yet") built a version of this check in T-0031 and removed it: in each of three review rounds it could be made to pass a change it should have stopped. R-0006 §9 makes this check a precondition for step 3 (architect first). The founder approved the order on 2026-12-09: this check, then the architect. The marketplace session is hardening its review gate meanwhile (see `handoff-to-marketplace.md` in this folder), so build against any marketplace commit and take the commit as an input.

## Relevant decisions
- R-0006 §5 (the rules we rely on, and "What the future check must handle"), §2 (how OpenCode merges agents; policies load last), §9 (migration plan). DIS-027 and `marketplace-summary-990b7e2.md` in this folder: in 0.6.0 a project's layer **adds to** the shared rules rather than replacing them, and `install-agents.ts list` only reports `stale`. The "is it looser?" check wasn't built upstream.
- FDN-032: OpenCode `policies` are a second lock and load after the agents. Judge permissions both with and without policies loaded.
- AP-003: reuse `experiments/T-0031/` (`lib.sh`, `compare-shapes.sh`, `policy-overlaps.sh`, `shapes.sh`) instead of a second pattern. Asking a private OpenCode server for its own decisions (`POST /api/session/{id}/permission`, with a throwaway HOME, no model, nothing run) is the established method.
- AP-017: tests exercise real behaviour. AP-025: no new services, credentials or charges.
- FDN-008: tooling in Bash 5, POSIX utilities plus `git` and `jq` (and `node`/`opencode` where the experiments already use them).

## Scope
- `scripts/agent-rules-check` (name may differ) with two inputs: the current repository and a candidate tree (a marketplace install at a given commit into a scratch copy of this repository, built with the marketplace's `install-agents.ts install --scope project --harness opencode --components agents`). It reports, per agent, every probe whose decision got looser (deny→ask/allow, ask→allow), with and without policies, and exits non-zero if any did.
- Probes: generated from every rule on both sides (like `policy-overlaps.sh`), plus `experiments/T-0031/policy-cases.txt`, plus the cases below.
- Read candidate configuration from **committed Git objects** (file contents and modes from `git cat-file`/`ls-tree`), not from a checkout (R-0006 §5's untested idea), and refuse candidates where OpenCode would load configuration the check didn't read.
- Tests in a `*.test.sh` wired into `scripts/ci-local` only if it stays cheap; otherwise an opt-in command documented in `work/README.md`, with its own tests run by the reviewer. Tell the executive which you chose and why; the work-check job must stay under 9 minutes.
- A short "How to update the marketplace" section in `work/README.md`.

## Non-goals
Don't install any marketplace agent into the real repository, and don't change `.opencode/**`, `opencode.jsonc`, `AGENTS.md` or `.engineering-team/**`. Judging the wording of instructions is out of scope: a person reads the text diff.

## Threat model
This is a check on other work, and R-0006 §5 lists how its predecessor was fooled. It must catch, or refuse to judge, a candidate that loosens a rule through: older folder names OpenCode still loads (`.opencode/agent/`); a second configuration file (`opencode.json` beside `opencode.jsonc`); configuration in folders skipped by name (`.worktrees`, `node_modules`); `export-ignore`; checkout attributes such as `working-tree-encoding` (including an untracked `.gitattributes`); symlinks under `core.symlinks=false`; an invalid or wrong `HOME`; a layer rule that loosens a shared deny; a new allow that only matches some commands; a removed deny; reordering; and a probe set that misses the loosened rule. Out of scope: a malicious OpenCode binary, and anything outside this repository's configuration.

## Acceptance criteria
1. On today's repository compared with itself, the check passes, with policies and without.
2. For each item in the threat model, a test builds a candidate that loosens a rule that way and the check fails, naming the agent and the rule; or it refuses to judge, with a reason. With the detection removed, the test fails.
3. A candidate that only tightens a rule passes.
4. Run against a real install from marketplace `990b7e2` with a project layer for the architect only, the report lists every difference for the architect, and nothing changes for the other agents. Record the output in `result.md`, which says whether step 3 of R-0006 §9 could go ahead on that commit and, if not, which layer rules would be needed.
5. `scripts/ci-local` passes and CI is green, and the work-check job stays under 9 minutes.
6. `work/README.md` documents how to run it before any marketplace update.

## Dependencies
None to start. The marketplace may publish a hardened commit while this runs; criterion 4 uses `990b7e2`, and the executive re-runs it on the new commit later.

## Reviewer definition of done
Try to get a looser candidate past the check, using the threat model's list and anything else that makes OpenCode load different rules from the ones the check read. Blocking: any loosening that passes unreported, a refusal that could be bypassed, or an unmet criterion.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if it needs a change to OpenCode, the marketplace, or governance files.

## Changes
none
