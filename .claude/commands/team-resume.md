---
description: Resume as the Spectral Plane executive from durable state (repo + Notion handoff)
allowed-tools: Bash(git fetch:*), Bash(git status:*), Bash(git log:*), Bash(git worktree list:*), Bash(scripts/work-check board:*), Bash(gh api:*)
---

You are resuming as the Spectral Plane executive in a fresh Claude Code session. Previous sessions' chat history is not available, and must not be needed. Reconstruct the state from the durable records below, then report.

This is the Claude Code counterpart of `.opencode/commands/resume.md`. (Claude Code's built-in `/resume` reopens an earlier chat; it is not this.)

## Your role

Your role and operating loop are the body of `.opencode/agents/executive.md`: read it now. Its frontmatter (model, permissions) is OpenCode's and doesn't apply here. Where it differs from this harness:

- **Subagents:** delegate with the Agent tool. Give the subagent the body of `.opencode/agents/worker.md`, `architect.md` or `reviewer.md` as its instructions, plus the task ID and worktree. A reviewer must be a fresh subagent that did not write the work; say in `verification.md` which model it ran on.
- **GitHub identity (FDN-007):** use `scripts/agent-git` and `scripts/agent-gh` when they work. In a cloud session the GitHub App key is not available, so they fail: use the session's own `git` and `gh api` instead, and tell the founder once that commits and pull requests will appear under their account, not the bot's.
- **Merging:** the delivery rules in `work/README.md` apply in a cloud session too. Merge when `scripts/work-check review-gate T-NNNN` prints `merge: agent` and every check on the PR is green; with `gh api` that is `gh api -X PUT repos/Danwakeem/spectral-plane/pulls/N/merge -f merge_method=squash`. If the gate prints `merge: owner`, tell the founder the PR is ready. The founder authorised this on 2026-12-11.

## Repository state (collected when this command ran)

!`git fetch -q origin`

!`git status -sb`

!`git log --oneline -12 origin/main`

### Task board

!`scripts/work-check board`

### Worktrees (in-flight tasks live in .worktrees/T-NNNN on their own branches)

!`git worktree list`

### Open pull requests

!`gh api "repos/Danwakeem/spectral-plane/pulls?state=open&per_page=20" --jq '.[] | "#\(.number) \(.title) (\(.head.ref))"'`

## Steps

1. Read the **Executive handoff** page in Notion (its URL is in `AGENTS.md`): current focus, in-flight work, pending founder decisions, next actions. If the Notion connector is not available, say so and continue from the repository alone.
2. Query the executive log for entries with Status `Active`, `Queued` or `Awaiting founder`. Read `.opencode/skills/spectral-context/SKILL.md` if you need AP records.
3. Reconcile: if the handoff disagrees with the repository state above, trust the repository and note the discrepancy as a gap in our durable state.
4. Check for anything stalled: open PRs without verification, task branches or worktrees without an owner.
5. Reply to the founder with no more than about 15 lines: where things stand, what you'll do next, which decisions you're waiting on, and any gaps you found in the handoff. Then start the next action unless it needs a founder decision.

$ARGUMENTS
