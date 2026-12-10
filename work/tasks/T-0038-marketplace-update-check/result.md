---
task: T-0038
author: worker
---

## Summary

`scripts/agent-rules-check COPY TREE` says whether the agents in a candidate are at least as strict as ours. It exits 0 (nothing looser), 1 (names each looser agent, rule and text) or 2 (refuses to judge, with the reason).

**Step 3 of R-0006 §9 could go ahead on marketplace `990b7e2`, as far as permission rules go, with an architect layer of five rules** ([`experiments/T-0038/architect-layer.md`](../../../experiments/T-0038/architect-layer.md)):

- deny `edit` on `*.scratch/*`;
- deny `notion_*`, then allow `notion_notion-fetch`, `notion_notion-search` and `notion_notion-query-data-sources`.

With that layer nothing is looser, and only the architect's rules differ. Without it, 13 probes are looser: the architect could edit `*.scratch/*` and write to Notion. Whether the architect works as well with the shared instructions is still untested (step 3's own "done when").

**Where the tests live:** an opt-in command, `scripts/agent-rules-check.live-check`, not a `*.test.sh`. The tests need OpenCode, which the CI runners don't have, and take minutes. The work-check job gains only `shellcheck` on two files.

### How it works

1. **Reads Git objects, not a checkout.** It lists the tree with `ls-tree`, writes only OpenCode's configuration files from their blobs into a clean folder, and refuses anything else OpenCode could load that differs from the base.
2. **OpenCode decides.** A private server (throwaway `HOME`, `experiments/T-0031/lib.sh`) answers every probe, with and without tool policies.
3. **Searches, not only samples.** Sampled probes (each rule's text, the T-0031 cases) can all miss a loosening. The check also searches each pair of rules for a text the candidate decides more loosely. It uses its own reading of OpenCode's matching (read from the 2.4.3 binary: `*`, `?`, optional trailing ` *`, case ignored for `read`, `edit` and `external_directory`, last match wins). If OpenCode disagrees with that reading on any probe, it refuses.

## Review round 1 (failed at `534d94e`)

Both blocking findings reproduced as new tests before the fix, and both passed silently there.

1. **The search ran out of characters.** The one character it used for "anything else" came from a short list; with every entry in use, it took a used one and found nothing. It is now picked from all printable characters that none of the patterns names, and the search refuses (exit 2) if there is none. Reading the same code turned up two related faults, both fixed:
   - a shortcut that could decide "no such text" without searching (removed);
   - a text starting `~/`, found from a rule, was rewritten to the home folder, so `allow subagent ~/x*` passed (case `literal_tilde`, a silent pass at `534d94e`).
2. **An ignored `opencode.json` was loaded but not read.** The check now compares every file OpenCode would load in the candidate's folder, byte for byte, with the tree judged, at every level. Ignored, untracked, modified (also when hidden from `git status`), missing and symlinked files are refused. Cases `ignored_config`, `ignored_nested_agent`, `hidden_edit`, `linked_folder`, `own_worktree`.

## Review round 2 (failed at `43c1ca6`)

Both blocking findings reproduced as new tests that passed silently before the fix.

1. **Configuration under `.opencode/` was read but never loaded.** A session is now started in the folder of every `opencode.json(c)`, also under `.opencode/`, and in the parent of every `.opencode` on the way to a judged file. A folder's configuration is that of the deepest of these above it, so this covers every folder. Case `config_under_opencode`.
2. **A linked worktree candidate inherits the main checkout's configuration.** For a named candidate inside a main checkout (its own or the base's), every `opencode.json(c)` and `.opencode/` file in the folders above it must be the base's, byte for byte, with none missing. Otherwise the check refuses. Case `inherited_config`.

## Extra round after review 3 (failed at `fe2e079`), approved by the founder

**Finding:** with identical ancestor files, deleting a local deny in a linked worktree went from deny to allow, and the check passed: it compared the inherited files byte for byte but never loaded them with the candidate.

**Fix: nested folders are refused.** If the base or candidate repository has `opencode.json(c)`, `.opencode`, `.claude` or `.agents` in any folder above it, up to `/`, the check exits 2 and names the file and folder. The account's home folder is only noted (it applies to every project), unless it is itself a checkout. The inheritance comparison is gone. Cases `nested_candidate` (the reviewer's fixture) and `nested_baseline`, both of which passed silently before the fix, and `home_exception`.

**This changes how it is run.** The check judges standalone copies only. It refuses in a task worktree such as this one: run it from the main checkout or from a clone under `$TMPDIR`, and judge a clone (`work/README.md`). Round 2's "linked worktree candidate" handling below is superseded.

## Acceptance criteria

1. **Today against itself passes, with and without policies**, in a standalone copy (case `today`, on the final code). Output from `fe2e079`: [`output-self.txt`](../../../experiments/T-0038/output-self.txt): 11 agents, 362 probes each, two locations, `looser probes: 0`, exit 0, about 1 minute.
2. **Each threat is caught or refused, and the test fails without the detection.** [`output-live-check.txt`](../../../experiments/T-0038/output-live-check.txt): `79 ok, 0 failed`: 41 cases, and 38 mutants (`self`, `tighten` and `today` have none).

   | Threat | Case | Answer |
   | --- | --- | --- |
   | Older folder names | `older_folder` | names worker, `allow shell gh *` |
   | Second configuration file | `second_config` | names it |
   | Ignored or changed on disk | `ignored_config`, `ignored_nested_agent`, `hidden_edit`, `linked_folder` | refuses |
   | Configuration only some sessions load | `config_under_opencode` | judges those folders |
   | Configuration in a folder above | `nested_candidate`, `nested_baseline`, `home_exception` | refuses |
   | Skipped folders | `skipped_folders` | judges `.worktrees/x` and `node_modules/p`, names both |
   | `export-ignore` | `export_ignore` | names it |
   | Checkout attributes, untracked | `checkout_attributes` | refuses |
   | Symlinks, `core.symlinks=false` | `symlink` | refuses |
   | Invalid or wrong `HOME` | `home_wrong`, `home_unset`, `home_variable`, `literal_home` | names, or refuses another `{env:}` |
   | Layer loosens a shared deny | `layer_loosens_deny` | names it |
   | New allow for some commands | `partial_allow` | names it |
   | Removed deny | `removed_deny`, `removed_policy` | names it |
   | Reordering | `reorder` | names it |
   | Probe set misses the rule | `missed_probe`, `search_alphabet`, `literal_tilde`, `search_exhausted`, `search_brute_force` | the search finds it, or refuses; 150 random rule lists agree with brute force (also tried with seeds 2 to 25) |
   | Found beyond the list | `frontmatter_code`, `control_character`, `other_case_allow`, `folder_case`, `plugin`, `other_setting`, `other_file`, `removed_agent`, `uncommitted`, `own_worktree` | refuses or names |

   Some mutants fail the case by turning a named loosening into a refusal (a second layer of defence), not into a pass. The output shows which.
3. **Tighter passes.** Case `tighten`: exit 0, and the stricter decision is listed.
4. **Real install from `990b7e2`.** `experiments/T-0038/install-architect.sh` runs the marketplace's installer in a scratch clone with a throwaway `HOME`. Output with the layer: [`output-990b7e2.txt`](../../../experiments/T-0038/output-990b7e2.txt) (`looser probes: 0`, every added and removed architect rule listed, "identical rule lists" for all ten others). With the layer's text but no rules: [`output-990b7e2-no-rules.txt`](../../../experiments/T-0038/output-990b7e2-no-rules.txt) (13 looser).
   - These two files are from `fe2e079`. The last fix changes which folders are accepted, not how an accepted one is judged. I could not rerun them: that needs a shell in a clone outside my worktree, which my permissions refuse.
   - Stricter, for information: shared denies such as `*agent-git push *--force*` now also block a wrapper command whose text mentions the phrase, for example a PR comment.
   - The layer is not exact parity for edits. Its deny on `*.scratch/*` also stops paths the architect may edit today, such as `docs/research/.scratch/…` or `experiments/demo.scratch/…`. That is stricter, and acceptable.
5. **CI:** see the PR. `scripts/ci-local` output is in the PR comments.
6. **Documented:** "How to update the marketplace" in `work/README.md`.

## How to verify

The check refuses inside a task worktree, so start from a standalone clone of this branch:

```bash
scripts/agent-rules-check.live-check --mutants   # criteria 1 to 3, about 8 minutes; runs from the worktree
S=$(mktemp -d "$TMPDIR/spectral-plane/T-0038/verify.XXXXXX")
git clone -q --no-hardlinks . "$S/base" && cd "$S/base"
scripts/agent-rules-check                        # criterion 1
# criterion 4: M = ai-marketplace at 990b7e2
made=$(experiments/T-0038/install-architect.sh "$M" "$S") &&   # stop if the installer refuses
  read -r copy tree <<<"$made" && scripts/agent-rules-check "$copy" "$tree"
```

## Limitations and follow-ups

- **Run on macOS only.** The check uses nothing known to be macOS-only, but neither it nor its tests ran on Linux, and CI runs neither (only `shellcheck`).
- **The search trusts our reading of the matching.** Every run compares that reading with OpenCode on a few hundred probes per agent, not on every text. Rerun the live check after upgrading OpenCode.
- **The pass with this account's home folder isn't confirmed by OpenCode.** It substitutes the home folder into the rules and applies the same reading, to catch a rule that names the real folder.
- **Rules only.** It doesn't judge instruction wording, changes to `scripts/` (listed as not judged), model, mode or step budget, OpenCode's splitting of shell commands, or the policy loading gap.
- **Only this repository's configuration.** Global configuration, folders above the candidate and saved "always allow" approvals on a machine are out of scope; machine-wide managed configuration makes it refuse.
- **A self-comparison skips registered worktrees.** Run with no candidate, it lists this repository's other worktrees as not examined, and does not look above the folder it is in. A named candidate gets no exemption.
- **Standalone copies only.** A task worktree, or any repository below a folder with OpenCode configuration, is refused. A session inside such a nested folder is not something this check can judge.
- **The home folder and global configuration are not read**, though OpenCode loads them in every project. The home folder exception is tested on the function with a made-up account, not end to end.

## Proposals

- Add `scripts/agent-rules-check*` to `owner_merge_paths`: it is a gate, like `scripts/work-check*`, and a change that weakens it should reach the founder.
- In the step 3 task, decide what `scratch_dir` should be before taking the shared text.
- When `990b7e2` is replaced by the hardened commit, rerun criterion 4 with the same layer.
