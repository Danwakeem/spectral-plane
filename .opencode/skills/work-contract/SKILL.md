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
---

## Objective
<the outcome, in one or two sentences>

## Rationale
<why now; how it serves the initiative>

## Relevant decisions
- AP-0XX <name>: <one-line quote or summary of the part that applies>

## Scope
- <what is in>

## Non-goals
- <what is explicitly out>

## Acceptance criteria
1. <observable, checkable criterion>

## Dependencies
- <tasks, decisions or access required; "none" if none>

## Threat model (optional; required for verification-heavy work)
<what failure modes are in scope, e.g. harness bugs or agent cheating, and what is explicitly out of scope>

## Reviewer definition of done (optional)
<what the reviewer must establish to pass; which findings block and which are suggestions>

## Budget / stopping condition
<step budget, time box, or the point at which to stop and report>

## Changes
<dated notes if scope changes after work starts; otherwise "none">
```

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
<what you tried beyond the author's tests, and what happened>
## Alignment
<fit with objective and quoted APs>
## Blocking issues
## Suggestions
```

Review rounds (LES-004, LES-005): from round 3, the executive narrows review scope to open findings; a second instance of the same defect class gets a class-level fix with generated tests.

A task may move to `done` only when `verification.md` has `verdict: pass` or `pass-with-notes`, or when the contract says `reviewer: none`. After the verdict, only `verification.md` (committed unchanged) and the contract's `status:` line may change. `scripts/work-check review-gate T-NNNN` checks this in CI and prints who merges: `merge: agent`, or `merge: owner (...)` for paths in `owner_merge_paths` of `.engineering-team/config`.
