---
task: T-0031
author: architect
---

## Summary
The report is `docs/research/R-0006-marketplace-agents.md`. Yes, we can use the marketplace team: share its instructions and keep our own permissions. The shape proposed in the contract is unsafe on OpenCode 2.4.3, because rules in `opencode.jsonc` load before the committed agent files, so the marketplace's allows would win. Recommended order: hard-deny policies, then the review gate, then shared instructions one agent at a time, starting with the architect. The executive stays ours while records are in Notion.

Confidence: high on merge order and permissions (tested on the installed version). Medium on the value of sharing instructions: no agent was run with them.

## Acceptance criteria
1. **Every scope item answered or open.** Compare: section 4. Merge: section 2. Proposed shape and alternatives: section 3. Safety rules and check: section 5. Upstream fixes: section 6. Records options: section 7 (open, with how to settle it). Migration and decisions: sections 8 and 9.
2. **Claims shown by command and output.** `experiments/T-0031/output.txt` holds the output of the three scripts. Claims that weren't tested are labelled inferred, assumed or untested (sections 1, 6, 9 and 10). Four checks were run by hand and aren't in `output.txt`; see "How to verify".
3. **Every rule covered.** Section 5 groups 95 + 12 + 10 + 20 + 11 = 148 rules. Under the recommended shape OpenCode reports identical rule lists. The rules the other shapes weaken are named.
4. **Gain, cost and when not to.** Summary, "Keeping ours" in section 3, and section 9.
5. **One-page plain summary.** The "Summary" section.

## How to verify
From the worktree, with the plugin at d117f87 in `$M`:

```bash
S="$TMPDIR/spectral-plane/T-0031"; M="$S/marketplace"
bash experiments/T-0031/merge-order.sh "$S"
bash experiments/T-0031/compare-shapes.sh "$M" "$S"      # about 3 minutes
bash experiments/T-0031/check-update.test.sh "$M" "$S"   # 10 ok lines
shellcheck -x experiments/T-0031/*.sh
grep -v '^[[:space:]]*//' opencode.jsonc | jq '.permissions | length'   # 95
grep -c '^  - action:' .opencode/agents/*.md                            # 12, 10, 20, 11
```

The scripts use port 18931 (`PORT=` changes it). Checks run by hand:

```bash
# Their work-check on our tasks: 29 violations in 29 tasks, all for the missing 'decisions' field
bash "$M/plugins/engineering-team/skills/engineering-team-setup/templates/managed/scripts/work-check" lint work/tasks
# team-status's fetch through our wrapper: "option '--prune' is not supported"
scripts/agent-git fetch --prune --quiet origin
# A worktree loads both configurations: 236 reviewer rules here, 121 in the main checkout
opencode debug agents | jq '.[] | select(.id == "reviewer") | .permissions | length'
```

The fourth was the installer and `team-status` in a scratch clone with a throwaway `HOME`. `install --scope project --harness opencode --components agents --dry-run` over our files gave 4 conflicts. In an empty project it installed, and `update` then gave a conflict after one rule was added to `reviewer.md`. `team-status --no-fetch` ran with `gh_cmd=false`, so it made no GitHub call.

## Limitations and follow-ups
- Not tested: agents working with the shared instructions, OpenCode's splitting of compound shell commands, Claude Code and Codex, and other OpenCode versions.
- `compare-shapes.sh` samples decisions. `check-update.sh` compares the whole rule lists, so the conclusion for the recommended shape doesn't depend on samples.
- The rule check needs OpenCode, so it can't run in CI as CI is today. It doesn't see globally installed agents.
- One command of mine was refused: a `grep` whose search text matched the recursive-permission rule (FDN-025). I used the grep tool for that search.

## Proposals
For the founder, with recommendations in R-0006 section 8:
1. Add policies and the extra denies: yes.
2. Keep the marketplace agents uninstalled until then, and hide its two global skills here: yes.
3. Add the review gate: yes.
4. Share instructions, starting with the architect: yes, if the marketplace team will keep improving.
5. Marketplace fixes: by the founder or a separate session, since our bot can't reach that repository.

Two gaps in today's setup, found on the way:
- `.opencode/commands/resume.md` runs raw `gh pr list`, so it reads GitHub as the founder and not as the bot (FDN-007). It is read-only.
- The worker may not edit `opencode.jsonc`, but may create `opencode.json` beside it.
