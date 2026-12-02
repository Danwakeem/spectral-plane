---
task: T-0010
author: worker
---

## Summary
Published the approved one-paragraph edit to `README.md` as handed off: the "Building the project is part of the experiment" paragraph is now in first person. Other files: this result and the contract's `status:` line.

## Acceptance criteria
1. Paragraph: committed as supplied (one line changed). It uses "I"/"we", contains no role title (`grep -niE 'founder|executive' README.md` has no matches), and keeps the split: I decide what we're building, core technologies and spend; agents plan, build and check.
2. CI and merge: required checks and the merge are recorded on the PR.

## How to verify
```sh
git diff origin/main -- README.md
grep -niE 'founder|executive' README.md   # no matches
scripts/work-check lint
scripts/agent-gh pr checks t-0010-readme-voice
```

## Limitations and follow-ups
- Role names elsewhere in the repo and Notion are unchanged (non-goal).

## Proposals
none
