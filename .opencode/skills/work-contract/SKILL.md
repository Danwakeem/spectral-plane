---
name: Work contract
description: Create, execute or verify a Spectral Plane task contract in work/tasks/ (contract.md, result.md, verification.md). Use when delegating, implementing or reviewing a task.
---

# Work contracts

Every delegated task lives in `work/tasks/T-NNNN-short-slug/` (IDs are sequential, zero-padded to four digits). See `work/README.md` for the lifecycle. Three files, three owners:

| File | Written by | Purpose |
| --- | --- | --- |
| `contract.md` | executive | What to do and how success is judged. Immutable once `in-progress` except for `status`; changes to scope need a note under "Changes". |
| `result.md` | assignee (worker/architect) | What was done, evidence, limitations, proposals. |
| `verification.md` | reviewer | Independent verdict with evidence. |

## contract.md template

```markdown
---
id: T-NNNN
title: <short imperative title>
status: ready            # proposed | ready | in-progress | in-review | done | blocked | escalated | cancelled
objective: <initiative ID from the executive log, e.g. INIT-001>
assignee: worker         # worker | architect | executive
reviewer: reviewer       # reviewer | founder | none (none only for non-novel, deterministic changes)
aps: [AP-017, AP-007]
risk: standard           # optional. boundary: the task touches publish keys, take-down or what the public viewer serves
---

## Objective
<the outcome, in one or two sentences; why now, if it isn't obvious>

## Scope
- <what is in, and anything explicitly out>
- <the decision that applies, quoted in one line: AP-0XX ...>

## Acceptance criteria
1. <three to five criteria a person or agent could observe by using the feature>

## Budget / stopping condition
<step budget, time box, or the point at which to stop and report>
Review rounds: 1
```

Those four sections are required. Add one of these only when it has something to say:

- `## Dependencies`: tasks, decisions or access the work needs.
- `## Threat model`: required when `risk: boundary`. What an attacker could try, and what is out of scope.
- `## Changes`: dated notes if scope changes after work starts.

## What blocks

A review finding blocks only if an acceptance criterion fails when the feature is used the way a person or agent would use it, if existing behaviour breaks, or if one of the three boundaries is open (`AGENTS.md`, "What matters now"). Everything else is a suggestion and never needs another round. A later round re-checks only the earlier blocking issues.

## result.md template

```markdown
---
task: T-NNNN
author: <agent>
---

## Summary
## Acceptance criteria
<criterion → how it is met → evidence>
## How to verify
<exact commands>
## Limitations and follow-ups
## Proposals
<gaps in standards, harness limitations, decisions the founder may need; "none" if none>
```

## verification.md template

```markdown
---
task: T-NNNN
reviewer: <agent or founder>
model: <model the reviewer ran on>
reviewed_head: <full 40-character SHA of the reviewed commit>
verdict: pass            # pass | pass-with-notes | fail
---

## Criteria
<criterion → verdict → evidence (command + output, or file:line)>
## Adversarial checks
<only for `risk: boundary`: what you tried beyond the author's tests, and what happened; otherwise "not applicable">
## Alignment
<fit with objective and quoted APs>
## Blocking issues
## Suggestions
```

Review (FDN-034): one round by default, for novel product features, focused on whether the feature works end to end. Tooling and other non-novel changes use `reviewer: none`. Keep contracts short: a contract that needs more than a screen is usually two tasks.

A task may move to `done` only when `verification.md` has `verdict: pass` or `pass-with-notes`, or when the contract says `reviewer: none`. Agents merge on green CI.
