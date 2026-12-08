---
task: T-0031
author: architect
---

## Summary
The report is `docs/research/R-0006-marketplace-agents.md`. Yes, we can use the marketplace team: share its instructions and keep our own permissions. The shape proposed in the contract is unsafe on OpenCode 2.4.3, because rules in `opencode.jsonc` load before the committed agent files, so the marketplace's allows would win. Recommended order: hard-deny policies, then the review gate, then shared instructions one agent at a time, starting with the architect. The executive stays ours while records are in Notion.

Confidence: high on merge order and permissions (tested on the installed version). Medium on the value of sharing instructions: no agent was run with them.

## Acceptance criteria
1. **Every scope item answered or open.** Compare: section 4. Merge: section 2. Proposed shape and alternatives: section 3. Safety rules and check: section 5. Upstream fixes: section 6. Records options: section 7 (open, with how to settle it). Migration and decisions: sections 8 and 9.
2. **Claims shown by command and output.** `experiments/T-0031/output.txt` holds the output of the four test scripts. Claims that weren't tested are labelled inferred, assumed or untested (sections 1, 6, 9 and 10). Four checks were run by hand and aren't in `output.txt`; see "How to verify".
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
bash experiments/T-0031/check-update.test.sh "$M" "$S"   # 44 ok lines
# The check itself, on clean exports of two commits: "at least as strict"
old=$(mktemp -d "$S/old.XXXXXX"); new=$(mktemp -d "$S/new.XXXXXX")
bash experiments/T-0031/export-commit.sh origin/main "$old/tree"
bash experiments/T-0031/export-commit.sh HEAD "$new/tree"
bash experiments/T-0031/check-update.sh "$old/tree" "$new/tree" "$S"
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
- A pass of `check-update.sh` covers the committed tree of one commit, opened at its root. Untracked files, linked worktrees, parent folders, global and managed configuration, the wording of instructions and the `HOME` of later sessions are outside it. It needs OpenCode, which CI doesn't have.
- Refused commands. Round 1: a `grep` whose search text matched the recursive-permission rule (FDN-025), so I used the grep tool; and a file write outside the project, which wasn't needed. Round 2: two shell commands that would have written these scripts and this text, because the text itself matches our deny rules (the App key folder, and the wrapper with `--admin`). I used the file tools. No key or token was read. Round 3: none.

## Proposals
For the founder, with recommendations in R-0006 section 8:
1. Add 57 policies, as copies of rules that all stay, and the extra denies: yes, where `HOME` is set correctly. Section 5 names the intended changes in access.
2. Keep the marketplace agents uninstalled until then, and hide its two global skills here: yes.
3. Add the review gate and make it a required step before merging: yes.
4. Share instructions, starting with the architect: yes, if the marketplace team will keep improving.
5. Marketplace fixes: by the founder or a separate session, since our bot can't reach that repository.

Three gaps in today's setup, found on the way:
- A raw `gh` or `git` command is allowed if its text mentions a wrapper, for example `gh pr comment 1 --body "use scripts/agent-gh pr view"`. The wrapper's allow matches the mention, so the command would act as the founder (FDN-007). The proposed policies denied each such example we tested. This was shown through OpenCode's decision API; no such command was run.
- `.opencode/commands/resume.md` runs raw `gh pr list` and raw `git fetch`, which bypass the bot's wrappers (FDN-007). Both only read from GitHub.
- The worker may not edit `opencode.jsonc`, but may create `opencode.json` beside it.

## Changes after review round 1
1. **Policies:** reduced from 90 to 57. Shell patterns that can match text inside a command stay ordinary rules only, and home folders use `{env:HOME}`. `policy-overlaps.sh` looks for overlaps with later allows. Both review examples are regression cases.
2. **`check-update.sh`:** uses a list of accepted sources (completed in round 2, below). The added cases include the three the review asked for. It found one real nested file, `experiments/T-0004/agent/opencode.jsonc`, which holds no rules.
3. **Suggestions taken:** portability wording, raw `git fetch`, wiring of the review gate, machine-dependent totals and trailing whitespace.

## Changes after review round 2
1. **`HOME`:** a stated precondition of the policies, in section 2, decision 1 and step 1 of the migration plan. `check-update.sh` refuses to run unless `HOME` is the absolute path of an existing folder other than `/` (six cases, including unset and empty). `policy-overlaps.sh` shows what the policies and the ordinary rules each do with `HOME` unset and empty.
2. **Skipped folders:** `check-update.sh` no longer skips any folder by name. It takes clean exports of two commits and rejects `.git`, `.worktrees` and `node_modules` at any depth. Cases include `.worktrees/test/opencode.jsonc` and configuration in a nested `node_modules`.
3. **Found while fixing this:** `git archive` leaves out files marked `export-ignore`, so a commit could hide configuration from the check. `export-commit.sh` exports through git's index instead, and a case covers it.
4. **Claims narrowed** in the report to what a test shows or the scope says: the summary's two claims on permissions and policies, load order, home folders, the meaning of "kept" in the rule tables, the overlap list, the update check, the installer and `team-status`.
5. **Suggestions taken:** the rules match command text, so `git tag --list` is denied too; and a before and after example for decision 1.
