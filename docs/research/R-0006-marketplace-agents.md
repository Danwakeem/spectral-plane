# R-0006: Using the marketplace engineering team here

Task T-0031, 2026-12-08. This report recommends; the founder decides. Nothing here has been applied.

Compared: plugin `engineering-team` at `d117f87` of [ai-marketplace](https://github.com/Danwakeem/ai-marketplace), and this repository at `3d9e853`. Tested on OpenCode 2.4.3.

## Summary

**Can we use the marketplace agents without losing what is specific to this project? Yes, if we share their instructions and keep our own permissions.**

An agent has two parts: *instructions* (how to work) and *permissions* (what it is blocked from doing). The marketplace's instructions are a good general version of ours. Its permissions are written for any project, and some are looser than ours.

What we found by testing:

- **Installing the marketplace agents globally would weaken this project.** Our reviewer could then comment on GitHub under your name. Our project-wide block doesn't stop it, because OpenCode applies an agent's own rules after the project's.
- **The shape we first proposed has the same problem, and more.** If we commit the marketplace files and put our rules in `opencode.jsonc`, our rules load first and the marketplace's win. The architect could also edit our safety scripts.
- **Sharing only the instructions loses nothing.** The permissions OpenCode loads are identical to today's, rule for rule.
- **OpenCode has a stronger kind of block, called a policy, that no agent rule can undo.** We don't use it yet. It closes the raw GitHub problem whatever else we decide.

**Recommendation, in order:**

1. Add policies for the clearest of the things no agent may ever do. All our ordinary rules stay. Do this even if we adopt nothing else.
2. Take the marketplace's best idea, the *review gate*: a script that fails if anything changed after the review. It only helps once passing it is a required step before merging. Today we rely on agents following the procedure.
3. Share the instructions, one agent at a time, starting with the architect. Keep the executive ours while its records are in Notion.

**What we gain:** one place to improve how the team works, a safer merge, and instructions intended to be portable to Claude Code and Codex (not tested here). **What it costs:** one small script, one settings file, and a reviewed PR for each update we choose to take.

**When not to do step 3:** if the marketplace team will rarely change, or this will be its only serious user. Then keeping our four files, about 280 lines, is cheaper. Steps 1 and 2 are still worth doing.

**Decisions needed:** five, listed in [section 8](#8-founder-decisions).

## 1. What was tested, and how

The scripts are in `experiments/T-0031/`, and their full output is in `output.txt`. They start a private OpenCode server with a throwaway home folder. They read our real configuration and the plugin's real agent files, and ask OpenCode for its own decisions through its API. No model is called and nothing is installed.

```bash
M=<marketplace checkout at d117f87>; S="$TMPDIR/spectral-plane/T-0031"
bash experiments/T-0031/merge-order.sh "$S"             # how layers merge
bash experiments/T-0031/compare-shapes.sh "$M" "$S"     # each shape against today (about 3 minutes)
bash experiments/T-0031/policy-overlaps.sh "$S"         # where policies could change today's access
bash experiments/T-0031/check-update.test.sh "$M" "$S"  # the update check, with planted mistakes
```

Limits: the API decides on the text it is given. In real use OpenCode first splits a shell command into parts, and that step wasn't exercised. No agent was run with the shared instructions, so their effect on quality is **untested**.

## 2. How OpenCode merges agents

**Verified** (`merge-order.sh`). Rules load in this order, and the last match wins:

| Order | Source |
| --- | --- |
| 1 | OpenCode defaults |
| 2 | Top-level `permissions`: global config, then `opencode.jsonc`, then `.opencode/opencode.jsonc` |
| 3 | `agents.<name>` in the global config |
| 4 | The global agent file, `~/.config/opencode/agents/<name>.md` |
| 5 | `agents.<name>` in `opencode.jsonc`, then in `.opencode/opencode.jsonc` |
| 6 | **The project agent file, `.opencode/agents/<name>.md`** |

Consequences:

- **No project configuration loads after the project agent file.** A "thin layer applied last" can't live in `opencode.jsonc` if the agents are committed as files.
- **Any agent rule beats our top-level rules.** That includes rules in a globally installed file.
- A later prompt replaces an earlier one. **An agent file with no body sets the prompt to empty**; it doesn't keep the inherited one. So a file holding only permissions would erase the instructions.
- The model can be set in `opencode.jsonc` if the agent file doesn't name one.
- A project skill replaces a global skill with the same ID. Our `work-contract` wins over the one installed globally.
- **A `policies` deny beats an agent's allow.** Policies don't expand `~`: `read:~/x/*` silently does nothing. `read:*/x/*` works, but also matches inside projects. `read:{env:HOME}/x/*` matches only the home folder (tested on macOS with `/Users/…`, `/home/…` and `/root` paths).
- A session opened inside `.worktrees/T-NNNN/` loads the main checkout's configuration as well as the worktree's. `opencode debug agents` listed 236 reviewer rules there and 121 in the main checkout. Exact totals depend on the machine's setup; the near doubling is the point.

The documentation agrees on append order, last match and policies ([agents](https://opencode.ai/docs/agents/), [permissions](https://opencode.ai/docs/permissions/), [policies](https://opencode.ai/docs/policies/); retrieved 2026-12-08). It doesn't state the order of rows 5 and 6, or what an empty body does.

## 3. The shapes compared

**Verified** (`compare-shapes.sh`): 371 probes for each of 4 agents, 1,484 decisions per shape.

| Shape | Looser than today | Stricter | Result |
| --- | --- | --- | --- |
| A. Marketplace agents installed globally, our project unchanged | **13** | 47 | Unsafe |
| B. Marketplace files committed, our models and rules in `opencode.jsonc` (the proposed shape) | **22** | 47 | Unsafe |
| C. Our frontmatter with the marketplace's instructions (recommended) | 0 | 0 | Identical rule list, same order |
| D. Today, plus policies | 0 | 0 | No change in these probes. A targeted test finds the intended changes (section 5) |
| E. Shape A, plus policies | 0 | 47 | The policies close what A opened |

The counts are of probes, several per rule, so read them as "some" or "none". What became looser:

- **Reviewer, A and B:** raw `gh pr view`, `diff`, `checks`, `comment`, and `gh run view`, `list`. These use the founder's identity (FDN-007).
- **Architect, B:** editing `*scripts/*`, which includes `work-check`, `deploy-guard` and `infra-guard`; and `*.scratch/*`.
- **Reviewer, B:** editing `*.scratch/*`. This is harmless, but it is a change.

### Is the proposed shape right?

| Part of the proposal | Finding |
| --- | --- |
| Marketplace agents as a shared base | Right for instructions, wrong for permissions |
| Committed here, updated by PR | Right. A global install would change every project at once, with no review |
| Project knowledge in `AGENTS.md` | Right, and mostly true already. Role-specific lines need a short project section in the agent file |
| Models and permissions in a thin layer applied last | Not possible in `opencode.jsonc` (section 2). The layer has to be in the agent file itself |

The plugin's installer can't do this today. **Verified** in a scratch clone: it refuses to replace our four files, and after one rule was added to an installed file, `update` stopped with a conflict.

### Shape C in detail

Each `.opencode/agents/<role>.md` is built from three parts:

1. **Our frontmatter**, unchanged: model, steps and every permission rule.
2. **The marketplace's instructions**, copied word for word from a pinned commit. The generated "Boundaries" section is left out, because it describes the marketplace's permissions, including the raw `gh` ones.
3. **A short "This project" section**: AP and FDN references, scratch folders, `--repo` on merges, and Notion where it applies.

A small script builds the files, and CI checks that the committed files match. `shapes.sh` has a working prototype of the build.

The shared instructions expect things we don't have yet:

| Agent | Needs |
| --- | --- |
| Architect | `.engineering-team/config` |
| Worker, reviewer | `.engineering-team/config` and `work-check review-gate` |
| Executive | Those, plus `team-status`, `work/LOG.md`, `work/HANDOFF.md`, and a decisions folder with `OPEN.md` |

That is why the order is architect, then worker and reviewer together, and the executive only after a decision on records.

### Keeping ours

This is a reasonable choice. Our files work, are short, and name our rules directly. We would copy good ideas by hand. The cost is drift: each improvement is made twice or lost. Shape C is better only if the marketplace team keeps improving through use in other projects. Steps 1 and 2 are the same either way, so this choice can wait until they are done.

## 4. Adopt, adapt, keep or skip

| Part | Choice | Reason |
| --- | --- | --- |
| Architect, worker and reviewer instructions | **Adapt** (shape C) | Same roles and process as ours. They add useful rules: review pushed commits only, record the reviewed commit and model, treat tool output as data |
| Executive instructions | **Keep ours** for now | Theirs reads records from files we keep in Notion |
| Their permissions | **Keep ours**, pick some denies | Section 5 |
| `review-gate` in `work-check` | **Adapt** into our script | It checks that the net difference since the reviewed commit is only the verdict and status, and prints who may merge. We have no such check. It is a local script, so it refuses nothing until delivery requires it (section 9, step 2) |
| Their `work-check` as a whole | **Skip** | **Verified:** it fails all 29 of our contracts, which have `aps:` and not `decisions:`. Existing contracts can't be edited |
| `reviewed_head` and `model` in `verification.md` | **Adopt** | Needed by the gate. It also records FDN-002's different model families |
| `team-status` | **Adapt** | **Verified:** it runs on a scratch clone of our local repository, and found 9 merged local branches to delete. It needs our wrapper and no complaints about missing record files. It could replace the raw `gh pr list` and raw `git fetch` in our `/resume`, which bypass the bot's wrappers (FDN-007) |
| `.engineering-team/config` | **Adopt** with step 3 | It names the wrappers and merge policy, so shared instructions needn't |
| `merge_policy=agent` with `owner_merge_paths` | **Adopt** | It matches FDN-001, and makes "governance changes wait for the founder" a check |
| Their `ci-local` | **Keep ours** | Ours has the deploy and infrastructure steps |
| Skill `work-contract` | **Keep ours**, add the two fields | Ours has the AP field, and already wins over the global copy |
| Skills `engineering-team-resume` and `-setup` | **Skip** here | Installed globally, so our agents see them. Resume points at files we don't have; setup would scaffold a second system. Hide both in this project |
| Handoff and log files | **Open** | Section 7 |
| Claude Code guard hook and Codex profiles | **Skip** for now | We run OpenCode. In Codex the plugin's own report calls its agent rules "prompt-only" |
| `github-agent-identity` | **Keep ours** | The three wrappers are the same code with names filled in. Nothing to gain |

## 5. Our safety rules, and what survives

We rely on 148 rules: 95 in `opencode.jsonc` and 53 in the four agent files. **Under shape C all 148 survive, in the same order** (verified: identical lists). The other columns show what would happen otherwise.

### Project-wide rules (95)

| Group | Rules | Global install (A) | Proposed layer (B) | Also a policy |
| --- | --- | --- | --- | --- |
| Raw git: `push`, `commit`, `merge` (allowing `merge-base`, FDN-029), `rebase`, `cherry-pick`, `revert`, `tag` | 8 | kept | kept | 8, one an exception |
| **Raw `gh`** (FDN-007) | 1 | **weakened for the reviewer** | **weakened for the reviewer** | 1 |
| Wrappers allowed: `agent-git`, `agent-gh`, `agent-flags` | 3 | kept | kept | 0: not needed |
| No `--admin`; no push to `main` (3 forms) | 4 | kept | kept | 0: matches text in comments |
| Publishing denied (FDN-024) | 1 | kept | kept | 0: the executive may |
| Token script never run directly | 4 | kept | kept | 0: matches text in comments |
| App key and token cache unreadable | 4 | kept | kept | 2 (`read`, `edit`) |
| Deleting the home folder or disk (FDN-026) | 24 | kept | kept | 24 |
| `sudo` | 1 | kept | kept | 1 |
| Recursive `chmod` and `chown` (FDN-025) | 10 | kept | kept | 0: matches text in comments |
| `aws`, and Wrangler in all its forms | 10 | kept | kept | 4 that start with a program name |
| Wrangler credentials and `.dev.vars` | 4 | kept | kept | 3 (`read`) |
| Terraform, OpenTofu, Pulumi, CDK, SST, `npm publish` | 6 | kept | kept | 6 |
| Allowed OpenTofu checks (3), and the GitHub drift check (1) | 4 | kept | kept | 3 exceptions |
| 1Password CLI, `infra-plan`, `infra-apply` | 3 | kept | kept | 1 (`op`) |
| Cloudflare (2), browser, PostHog tools (FDN-023) | 4 | kept | kept | 0: the executive may |
| AWS tools | 1 | kept | kept | 1 |
| `.env` files, allowing `.env.example` | 3 | kept | kept | 3, one an exception |

### Which rules also become policies

**57 policies: 52 denies and 5 exceptions** (`git merge-base`, three OpenTofu checks, `.env.example`). They are copies: all 95 rules stay as they are. The other **38 stay ordinary rules only**:

- **30 shell denies that can match text inside a command.** 28 start with a wildcard, and 2 with `bash *` or `sh *`. Today the reviewer may post a comment that mentions `--admin`, because the reviewer's own allow wins. As a policy, that deny would block the comment.
- **4 external-tool denies** (Cloudflare twice, browser, PostHog). A policy applies to every agent, and the executive may use these.
- **4 allows for our scripts**, which the policies don't need.

A policy can change today's answer only where a later allow matches the same text. `policy-overlaps.sh` lists every such pair among our rules: 84 of the 86 shared denies have at least one, and there are 667 pairs. It builds one example per pair and asks OpenCode. 379 examples change from allow to deny, all of two intended kinds:

1. **A command that starts with a forbidden program and mentions an allowed script.** Example: `gh pr comment 1 --body "use scripts/agent-gh pr view"`. **This is a hole today:** our allow for the wrapper matches the mention, so the raw command is allowed. The policies close it.
2. **An edit inside the App key folder** whose path also matches something the architect or reviewer may edit, such as `…/docs/research/x`.

The 25 named cases in `policy-cases.txt` also behave as intended. They include a project's own `.wrangler` folder and a reviewer's comment containing `--admin`, which both stay allowed. This tests one example per pair and not every possible command, so the claim is: no other change in the cases we tested.

An agent's allow can still beat the ordinary-only denies, as it can today. The update check below guards those.

### Per-agent rules (53)

| Agent | Rules | Global install (A) | Proposed layer (B) |
| --- | --- | --- | --- |
| Architect (12) | No subagents; no questions | kept | kept |
| | Edits denied except research, experiments, `result.md`, `contract.md` (5) | kept | **weakened**: `*scripts/*` and `*.scratch/*` |
| | Notion read-only (4); nothing outside the project | kept | kept |
| Executive (10) | Only four named subagents (5) | kept | kept |
| | Cloudflare (2), PostHog and browser allowed (4 in all); publishing allowed | kept | kept |
| Reviewer (20) | No subagents; no questions | kept | kept |
| | Edits denied except `verification.md` (2) | kept | **weakened**: `*.scratch/*` |
| | `agent-gh` denied except six read or comment commands (7); no `agent-git` commit or push (2) | kept | kept |
| | No `git checkout`, `stash`, `restore` (3); Notion read-only (4) | kept | kept |
| Worker (11) | No subagents; no questions | kept | kept |
| | No edits to `AGENTS.md`, `opencode.jsonc`, `.opencode/`, `verification.md` (4) | kept | kept |
| | Notion read-only (4); nothing outside the project | kept | kept |

### Marketplace denies worth copying into ours

- **Reviewer:** `git reset`, `git switch`, `git clean`. Each can change or destroy the work under review.
- **Worker:** edits to `opencode.json`, `CLAUDE.md`, `.claude/`, `.codex/` and `.engineering-team/`. Without these, a worker can add a *second* configuration file beside the protected one. That is a gap today.
- **Not** the reviewer's "nothing outside the project". Our scratch folder is outside the project, and the reviewer uses it.

### The check to run before any update

`check-update.sh OLD_DIR NEW_DIR SCRATCH` works in two stages:

1. **Sources, fail closed.** It accepts only `opencode.jsonc` with five known settings, `.opencode/agents/*.md`, `.opencode/commands/` and `.opencode/skills/`. It rejects a sibling `opencode.json`, `.opencode/opencode.jsonc`, anything else in `.opencode/`, `.claude/`, `.agents/`, symlinks in the configuration, values read from other files, and configuration in subfolders. "Anything else" includes plugins and the older folder names, such as `agent/` and `mode/`, that [OpenCode still loads](https://opencode.ai/docs/migrate-v1/). The one exception is a subfolder's `opencode.jsonc` that is unchanged and holds no rules; `experiments/T-0004` has one. A changed command or skill also fails, for a person to read.
2. **Rules.** It loads both sides in the installed OpenCode. Every agent's new list must be the old list, in order, with nothing added except denies. Because the last match wins, such a list allows nothing the old one didn't. It also fails if instructions become empty, an agent appears or disappears, the default agent changes, or a policy is lost.

**What a pass means:** for the project sources above, the loaded rules are at least as strict as before. **What it doesn't cover:** global, managed and parent-folder configuration, `node_modules`, `AGENTS.md`, the wording of instructions, and what a permitted command does. `opencode debug agents` shows globally installed agents.

Its test passes 25 cases. They include the recommended shape (pass), the proposed shape (fail), lost, moved and added rules, an older-style file that loosens the executive, one that adds an agent, a sibling `opencode.json`, and this repository against itself (pass).

A deliberate loosening fails too. That is intended: it is the founder's decision, and the output names the rule. The check needs OpenCode, which CI doesn't have. It would run locally for PRs that change agent configuration, and after an OpenCode upgrade along with `merge-order.sh`.

## 6. Fixes worth making in the marketplace

Most useful first. All are for the marketplace repository, and none was made.

1. **Let a project add its own layer.** The installer should combine the shared instructions with a project file of rules and text, and write the "Boundaries" section from the result. It would then do what our small script does, for every project.
2. **Remove the reviewer's raw `gh` allows when a project uses the identity wrappers.** They undo the deny that the marketplace's own `github-agent-identity` plugin tells projects to add. *Verified.*
3. **Recommend `policies` for project-wide safety rules.** The setup skill says to put them in `permissions`, where an agent's allow beats them. *Verified.*
4. **Narrow the architect's `*scripts/*` edit permission.** It covers the scripts that enforce the process.
5. **Fix `team-status` with the identity wrapper.** It runs `fetch --prune`, which `agent-git` refuses, so it always reports stale state. *Verified with our wrapper, which is the same code.*
6. **Add `--repo` to the worker's merge command.** Without it `gh` also touches local git, which our `work/README.md` avoids. *Inferred, not tested.*
7. **Update the identity plugin's example rules.** They lack our `git merge-base` exception (FDN-029) and the `github-app.pem` deny. Its test script also has a function named `reset`, which hides a system command; we renamed ours.

## 7. Records: could its files help replace Notion?

Partly. The format is good: a short handoff that is overwritten, a log, one file per decision, and a list of open questions. `team-status` and the resume skill read it without Notion, from any tool. The obstacle is that **this repository is public**, and git history keeps anything committed by mistake.

| Option | For | Against |
| --- | --- | --- |
| 1. Stay in Notion | No work; private | Needs the Notion connection; state is in two places |
| 2. Split: public-safe handoff and decisions here, the rest in Notion | Most resumes work from git alone | Every entry needs a "is this public?" judgement, and one mistake is permanent |
| 3. A separate private repository for records | Private, versioned, readable by any tool | A second repository; the bot has access to this one only, so the founder would have to extend it |
| 4. Make this repository private | Simplest structure | Changes the project's public nature; founder only. Effects on GitHub limits and features weren't checked |

Nothing in steps 1 to 3 depends on this choice, except moving the executive to shared instructions. To settle it, take the last five handoffs and count how many lines could have been public.

## 8. Founder decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| 1 | Add a second, stronger lock: 57 policies copied from our rules, which all stay, plus the extra denies in section 5? | **Yes.** Three intended changes: forbidden programs such as raw `gh` stay blocked even when the command mentions an allowed script; so do all edits in the App key folder; and the extra denies. No other change in the cases we tested |
| 2 | Until then, keep the marketplace *agents* uninstalled on this computer? And hide its two global setup and resume skills in this project? | **Yes** to both |
| 3 | Add the review gate, and make passing it a required step before an agent merges? | **Yes** |
| 4 | Share the marketplace's instructions while keeping our permissions, starting with the architect? | **Yes, if you plan to keep improving the marketplace team.** Otherwise keep ours |
| 5 | Who makes the marketplace fixes? Our bot can't reach that repository | **You, or a separate session there**, starting with fixes 2 and 1 |

Moving records out of Notion (section 7) isn't needed now. I suggest deciding it separately.

## 9. Migration plan

Each step is one PR and can be undone by reverting it. Steps that touch `.opencode/`, `opencode.jsonc` or `AGENTS.md` need the founder's approval first.

| Step | Change | Done when | Way back |
| --- | --- | --- | --- |
| 1 | Policies, extra denies, hidden skills. Move `check-update.sh` to `scripts/` with its test | The check passes and lists only the intended new denies, and `policy-overlaps.sh` passes | Revert; the ordinary rules never moved |
| 2 | `review-gate`, with `reviewed_head` and `model` in `verification.md` for new tasks only. Require it in the merge step of `work/README.md` and the agents' instructions. An agent can still skip it unless CI runs it too | A changed file after review makes it fail; old tasks still lint; the merge step requires it | Revert |
| 3 | `.engineering-team/config`, the build script and the pinned copy. Architect only | `check-update` reports identical rules, and one real architect task goes as well as before | Restore one file |
| 4 | Worker and reviewer together | The same, over two or three tasks: no extra review rounds and no refused commands caused by the new text | Restore two files |
| 5 | Executive, only after the records decision | A fresh session resumes correctly | Restore one file |

**Stop after step 3** if the architect's "This project" section has to contradict the shared text, or grows to about half its length. That would show the instructions aren't really shared.

**Cost to maintain (assumptions, not measurements).** The build script should be about 60 lines of Bash. An update is one PR: change the pinned commit, rebuild, run the check, read the text diff. Reading matters, because instructions from another repository guide our agents and no permission check covers them. We choose when to update, and skipping one is safe.

## 10. Not tested

- How well agents work with the shared instructions. Step 3 tests that on a real task.
- OpenCode's splitting of compound shell commands, in combination with policies.
- The home-folder policies on a Linux machine. Linux paths were tested, but on macOS.
- The plugin in Claude Code or Codex.
- OpenCode versions other than 2.4.3.
