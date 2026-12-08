---
task: T-0031
author: architect
---

## Summary
The report is `docs/research/R-0006-marketplace-agents.md`. Yes, we can use the marketplace team: share its instructions and keep our own permissions. The shape proposed in the contract is unsafe on OpenCode 2.4.3, because rules in `opencode.jsonc` load before the committed agent files, so the marketplace's allows would win. Recommended order: hard-deny policies, then the review gate, then shared instructions one agent at a time, starting with the architect. The executive stays ours while records are in Notion.

Confidence: high on merge order and permissions (tested on the installed version). Medium on the value of sharing instructions: no agent was run with them.

## Acceptance criteria
1. **Every scope item answered or open.** Compare: section 4. Merge: section 2. Proposed shape and alternatives: section 3. Safety rules: section 5 (the repeatable check was removed from scope; see the contract's "Changes"). Upstream fixes: section 6. Records options: section 7 (open, with how to settle it). Migration and decisions: sections 8 and 9.
2. **Claims shown by command and output.** `experiments/T-0031/output.txt` holds the output of the four test scripts. For `policy-startup.sh` it holds the summaries of the recorded samples. Claims that weren't tested are labelled inferred, assumed or untested (sections 1, 6, 9 and 10). Four checks were run by hand and aren't in `output.txt`; see "How to verify".
3. **Every rule covered.** Section 5 groups 95 + 12 + 10 + 20 + 11 = 148 rules. Under the recommended shape OpenCode reports identical rule lists. The rules the other shapes weaken are named.
4. **Gain, cost and when not to.** Summary, "Keeping ours" in section 3, and section 9.
5. **One-page plain summary.** The "Summary" section.

## How to verify
From the worktree, with the plugin at d117f87 in `$M`:

```bash
S="$TMPDIR/spectral-plane/T-0031"; M="$S/marketplace"
bash experiments/T-0031/merge-order.sh "$S"
bash experiments/T-0031/compare-shapes.sh "$M" "$S"      # about 3 minutes
bash experiments/T-0031/policy-overlaps.sh "$S"          # exit 0, no FAIL or UNINTENDED line
bash experiments/T-0031/policy-startup.sh "$S" 5 3 short # a short run of the loading gap; counts vary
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
# (the totals depend on the machine; the near doubling is the point)
opencode debug agents | jq '.[] | select(.id == "reviewer") | .permissions | length'
```

The fourth was the installer and `team-status` in a scratch clone with a throwaway `HOME`. `install --scope project --harness opencode --components agents --dry-run` over our files gave 4 conflicts. In an empty project it installed, and `update` then gave a conflict after one rule was added to `reviewer.md`. `team-status --no-fetch` ran with `gh_cmd=false`, so it made no GitHub call.

## Limitations and follow-ups
- Not tested: agents working with the shared instructions, OpenCode's splitting of compound shell commands, Claude Code and Codex, and other OpenCode versions.
- `compare-shapes.sh` samples decisions. The conclusion for the recommended shape doesn't depend on samples: its rule lists are identical.
- `policy-overlaps.sh` compares each shared deny with each later allow in our rules, and tests one example per overlapping pair. So the claim for policies is "no other change in the cases we tested".
- The home-folder policies need a valid `HOME`. With `HOME` unset or empty they guard the root folder and not the home folder. Our ordinary `~` rules stay, and still denied reads in the account's home folder in that situation. Tested on macOS only; Linux paths were tested, but not a Linux machine.
- Checking that `HOME` is an existing folder doesn't show that it is the right one. Step 1 of the migration plan compares it with the account's real home folder.
- Policies load last, and OpenCode answers before they have. In 76 of 100 starts a policy deny answered `allow` at first, and in 77 of 100 reloads. Once seen, the longest gap lasted 1.42 seconds, but an `allow` was still seen 11.4 seconds after a server was started. Both are observations on a busy Mac, not limits, and waiting a fixed time is not a readiness check. The rate varies: the reviewer's replay saw no early `allow` in 10 cold starts, and one in 6 of 10 reloads. The ordinary deny we tested never answered `allow` for the project's agent, but it did for the built-in agent `build`, as late as 11.1 seconds after a start. Seen through the decision API; whether a real agent session can act in the gap is unknown.
- There is no automatic check for marketplace updates yet. A separate task must build one before we take any marketplace instructions.
- Refused commands. Round 1: a `grep` whose search text matched the recursive-permission rule (FDN-025), so I used the grep tool; and a file write outside the project, which wasn't needed. Round 2: two shell commands that would have written these scripts and this text, because the text itself matches our deny rules (the App key folder, and the wrapper with `--admin`). I used the file tools. No key or token was read. Round 3: none.

## Proposals
For the founder, with recommendations in R-0006 section 8:
1. Add 57 policies, as copies of rules that all stay, and the extra denies: yes, as an extra lock and not as a guarantee, where `HOME` is the account's real home folder. Section 2 describes the loading gap, and section 5 the intended changes in access.
2. Keep the marketplace agents uninstalled, even after the policies are in place, and hide its two global skills here: yes.
3. Add the review gate and make it a required step before merging: yes.
4. Share instructions, starting with the architect: yes, but not yet, and only if the marketplace team will keep improving. It waits for the update check.
5. Marketplace fixes: by the founder or a separate session, since our bot can't reach that repository.

Three gaps in today's setup, found on the way:
- A raw `gh` or `git` command is allowed if its text mentions a wrapper, for example `gh pr comment 1 --body "use scripts/agent-gh pr view"`. The wrapper's allow matches the mention, so the command would act as the founder (FDN-007). The proposed policies denied each such example we tested. This was shown through OpenCode's decision API; no such command was run.
- `.opencode/commands/resume.md` runs raw `gh pr list` and raw `git fetch`, which bypass the bot's wrappers (FDN-007). Both only read from GitHub.
- The worker may not edit `opencode.jsonc`, but may create `opencode.json` beside it.

## Changes after review
- **Round 1:** policies reduced from 90 to 57. Shell patterns that can match text inside a command stay ordinary rules only. `policy-overlaps.sh` looks for overlaps with later allows, and both review examples are regression cases. Smaller wording suggestions taken.
- **Round 2:** a valid `HOME` is a stated precondition of the policies, and `policy-overlaps.sh` shows what the policies and the ordinary rules each do with `HOME` unset and empty. Claims in the report narrowed to what a test shows. A before and after example added to decision 1.
- **Round 3:** the update check is removed, with founder approval (contract, "Changes"), because it could still be fooled. Its three scripts, their recorded output and the claims, counts and migration steps that rested on it are gone. R-0006 section 5 lists what a future check must handle, and step 3 of the migration plan waits for it.
- **After the extra review:** the one unexpected `allow` in a replay is explained and reproduced: policies load after agents (R-0006 section 2). The scripts now wait until OpenCode lists the policy plugin, and exit 1 when an answer or a count differs from the expected one. The other results didn't change. Decisions 1 and 2 are reworded.
