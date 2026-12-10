# ai-marketplace: engineering-team changes after R-0006

Final commit: `990b7e2` on `main` of Danwakeem/ai-marketplace. engineering-team 0.6.0, github-agent-identity 0.1.2.
Tested on OpenCode 2.4.3. R-0006 tested `d117f87`.

## What changed (one PR each)

- **#9 (housekeeping):** #6, #7 and #8 had been merged into each other's branches, not `main`. They are now on `main`, unchanged. This brought in the `engineering-principles` plugin, the stricter `contract-diff`, and `agent-git fetch --prune`.
- **#10, identity (report fix 2):**
  - Shell rules can start with `{{gh}}` or `{{git}}`, which follow `gh_cmd` and `git_cmd` in `.engineering-team/config`.
  - An allow covers only the configured command, anchored at the start of the command. A deny covers the raw command and every wrapper.
  - With a wrapper configured, every agent is also denied raw `gh` and raw `git commit`, `push`, `pull`, `merge`, `rebase`, `cherry-pick`, `revert` and `tag`. These denies come last.
  - Per harness:
    - **Claude Code:** the guard reads the config on every call.
    - **OpenCode and Codex:** a project-scope install builds the agents from the config.
    - **OpenCode, global install:** can't read a project's config, so the reviewer keeps raw `gh`. The installer warns.
  - It also closes a hole R-0006 didn't list: `*agent-gh pr view*`-style allows let a raw command through if it merely mentioned the wrapper (`gh pr merge 1 --body "agent-gh pr view"`).
- **#11, project layer (report fix 1):** see below.
- **#12 (report fixes 3 and 4):**
  - The architect can no longer edit `scripts/`. It writes prototypes in `experiments/`.
  - The setup skill and README recommend OpenCode `policies` as a second lock, with these caveats:
    - it's an extra layer, not a guarantee: OpenCode can answer before policies load;
    - `~` isn't expanded, and `{env:HOME}` needs a correct HOME;
    - invalid statements are dropped with only a log warning;
    - a policy applies to every agent;
    - shell patterns that start with a wildcard, or `bash *x*`, stay out of policies.
- **#13 (report fixes 5, 6 and 7):**
  - `team-status` falls back to a plain fetch, and flags it, when `git_cmd` refuses `--prune`.
  - The worker merges with `--repo OWNER/REPO`.
  - The identity example rules gain the `git merge-base` exception and a `*github-app.pem*` deny, and the wrapper allows are anchored.
  - `reset()` in `agent-identity.test.sh` is renamed `clear_stubs()`. A repository test now forbids shell functions named like system commands.
- **#14, lessons from daily use:**
  - A contract for anything that checks something else states its threat model before work starts.
  - A safety test with different answers between runs is a finding until explained.
  - Contracts plan `Review rounds:` (default 3). After the last round without a pass, the executive sets `escalated` and brings the owner options.

## How the changes were tested
- `scripts/check` passes on CI, on Linux and macOS.
- The opt-in `node tests/opencode-decisions.ts` installs into scratch projects with a throwaway HOME and asks a real OpenCode server for its permission decisions. **111 of 111 were as expected**: identity cases for all four agents, layers, policies after they load, and the identity example rules. No model was called and no command ran.
- Not tested: agents doing real work with the new instructions, Claude Code with a model, and the loading gap before policies (not measured again).

## How a project sets up its own layer

1. **Create `.engineering-team/config`.** The shared instructions read it. The identity rules need at least:
   ```
   remote=origin
   main_branch=main
   git_cmd=scripts/agent-git
   gh_cmd=scripts/agent-gh
   ```
   Add `merge_policy`, `owner_merge_paths`, `scratch_dir` and the other keys as the project decides.
2. **Write one optional file per agent: `.engineering-team/agents/<agent>.md`.**
   ```markdown
   ---
   model:                      # per harness; wins over the installer's --config
     opencode: provider/model
   permissions:                # same format as the definitions; {{gh}}/{{git}} allowed
     - action: edit
       resource: "*.scratch/*"
       effect: deny
   opencode_permissions:       # OpenCode only, any permission name, such as MCP tools
     - action: notion_*
       resource: "*"
       effect: deny
     - action: notion_notion-fetch
       resource: "*"
       effect: allow
   ---
   Text for "## This project": the project's decision references, folders, checks.
   Use ### or deeper headings.
   ```
   The layer's rules come **after** the shared rules and the identity denies, so they win in both directions: they can narrow a shared allow, and they can loosen a shared deny. A layer adds to the shared rules; it doesn't replace them.
3. **Install at project scope**, from a checkout of the marketplace at `990b7e2`:
   ```bash
   node <marketplace>/scripts/install-agents.ts install --scope project --harness opencode \
     --agents architect --components agents --dry-run
   ```
   - `--components agents` avoids installing the plugin's skills and `team-resume` command next to the project's own `work-contract` skill. A same-named skill would be a conflict.
   - The installer never overwrites a file it doesn't manage. An existing hand-written `.opencode/agents/architect.md` is a conflict: move its rules and text into the layer first, then install.
   - Commit the generated agent file, `.engineering-team/installed.json` and the layer together.
4. **Keep it current.**
   - `install-agents.ts list --scope project` marks an agent `stale` after the layer, the config or the definitions change.
   - `update --scope project` rebuilds it. It never touches the layer file.
   - A hand-edited generated file stays a conflict.
5. **Agents can't change their own layer.** The worker may not edit `.engineering-team/`, the reviewer and architect edit almost nothing, and `.engineering-team/*` is in the default `owner_merge_paths`.

What other harnesses can't do: **Claude Code**'s plugin agents get no layer (use a project install), and it ignores `opencode_permissions`. **Codex** treats every per-agent rule as an instruction only. A `level: required` layer rule stops the Codex install, and the executive's Codex profile is global, so it gets no layer.

## Decided differently from R-0006

- **The layer adds to the shared rules; it doesn't replace them.** Shape C kept the project's frontmatter verbatim and took only the marketplace's text. Here the effective list is: shared rules, then the identity denies, then the layer. Reproducing today's exact rules may need layer rules that loosen a shared deny. Re-run `compare-shapes.sh` against an install from `990b7e2` before adopting anything.
- **Policies are recommended in the docs, not generated or installed.** The installer writes no `policies`.
- **The update check from R-0006 section 5 (is a marketplace update ever looser?) was not built.** `list` only reports `stale`. R-0006 decision 4 should still wait for that check.
- **Global installs warn instead of being blocked.** The owner chose this. It matches R-0006 decision 2: keep the agents uninstalled globally, and install at project scope.
- **The architect's `*scripts/*` allow was removed, not narrowed.** No new folder replaces it.
- **`*.scratch/*` is still allowed for the architect and reviewer by default.** R-0006 counted this as looser for a project whose scratch folder is outside the repository. A layer can deny it, and a reviewer that needs an outside scratch folder needs an `outside_project` allow in its layer.
- **Identity example rules:** besides the two requested fixes, the wrapper allows are now anchored. The same mention hole exists in any `opencode.jsonc` with `*scripts/agent-gh *` allows. Anchoring them (`scripts/agent-gh *`, `./scripts/agent-gh *`) closes it in `permissions`, independent of policies.
- **`--repo` (report fix 6) was confirmed from the `gh` v2.106.0 source, not by running it.** It matters more than R-0006 inferred: without `--repo`, `pr merge --delete-branch` can also run `git worktree remove` on the task worktree.
- **`team-status` falls back** instead of requiring a new wrapper. A wrapper copied before #7 still refuses `--prune`, and `team-status` says so.
- **Not addressed:** records in Notion (R-0006 section 7) and the executive's instructions.
