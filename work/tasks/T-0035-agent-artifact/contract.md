---
id: T-0035
title: Give agents a command to show, read, update and restore a published page
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
---

## Objective
An agent running in this repository can find a published page by its link or ID, read any version's exact bytes into a file, save a new version at the same link, and restore an older version, all without ever seeing the publish key. This is Task C of `docs/research/R-0005-init003-increment2-design.md` (§10), the command-line counterpart of what T-0032 and T-0033 built in the API.

## Rationale
INIT-003's first milestone was met on 2026-12-09 (DIS-026): Claude Code, connected over MCP with its own key (`agent:claude-code`) and only the link, updated a page the executive had published, at the same link. Our own agents still have no safe way to do the same from the shell: `scripts/agent-publish` only creates pages. Task D (take down and put back) adds two subcommands to this script next, so its shape matters.

## Relevant decisions
- R-0005 §10 "Task C" is the design. Where this contract is silent, R-0005 decides. If they conflict, stop and report it.
- **R-0005 Task C criterion 4 (live proof with a second agent) is dropped:** DIS-026 already met it over MCP. Do not attempt any production proof; the worker never calls the live API.
- FDN-024 / FDN-031 decision 2: only the executive runs the command against production. The executive adds the harness rule (deny `*scripts/agent-artifact *` for every agent; allow `scripts/agent-artifact *` for the executive) in a separate governance PR, which merges **before** this one. It leaves `bash scripts/agent-artifact.test.sh` usable. Do not edit `opencode.jsonc` or `.opencode/**`.
- AP-009: the API is the one capability; the script is a thin client of the existing `/v1` routes (`workers/api/README.md`, "Publish API"). No Worker changes.
- AP-003: reuse `scripts/agent-publish`'s key handling rather than a second pattern. AP-017: tests exercise real behaviour (a local stub server or the API's local dev loop, not mocks of the script itself). AP-025: no new credentials, resources or charges.
- FDN-008: repository tooling is Bash 5 on Linux, POSIX utilities plus `git`, `jq` and `curl` (as `agent-publish` already uses); must also work with Homebrew bash on macOS.

## Scope
- `scripts/agent-artifact` with:
  - `show LINK_OR_ID`: prints the artifact's ID, title, current version, link state and version list (no HTML).
  - `read ID VERSION OUTPUT_FILE`: writes exactly that version's bytes; refuses to overwrite an existing file.
  - `update ID --base N [--title T] FILE`
  - `restore ID --base N --from M`
- Move the key handling (reading `~/.config/spectral-plane/publish-key`, refusing credential files, keeping the key out of arguments, environment and output) into one file that both `agent-publish` and `agent-artifact` source.
- `scripts/agent-artifact.test.sh`, run by `scripts/ci-local` and CI like the other script tests.
- Docs: `workers/api/README.md` (the agent command section next to `agent-publish`); `infra/MANUAL.md`: add the fourth label in use, `agent:claude-code` (key file `publish-key-claude-code`, used by Claude Code over MCP, set up by the founder), to "Labels in use" and the file list.
- Root `README.md`: the status paragraph says the first milestone works (publish, view, and a different agent updating at the same link, shown on 2026-12-09), and drops "has not yet been shown with a second agent" and the "behind a feature flag" wording (`spectral-revise` is at 100%; the flag itself is removed in Task F, so say updating is on).

## Non-goals
No take-down or put-back (Task D), no preview images, no Worker or API changes, no new key or label, no harness or governance edits, no calls to production.

## Threat model
The script handles a live publish key on the founder's machine and is run by agents. In scope: the key leaking through arguments, environment, `ps`, error output, a redirect, a response body or a written file; an agent pointing `FILE` or `OUTPUT_FILE` at a credential file or a device; `read` overwriting an existing file or following a symlink into one; a lost or ambiguous response leading an agent to save twice or to believe a failed update succeeded; a conflict being reported as success. Out of scope: a malicious local user with the founder's account, and the API's own rules (already tested in T-0032 and T-0033).

## Acceptance criteria
1. The existing `agent-publish` tests pass unchanged. The new script has the same protections: the key never in arguments, environment or output; no redirects followed; credential files refused as input; no response body printed.
2. `read` writes exactly the page's bytes and prints none of them, for the pages of R-0005 Task A criterion 1 (leading byte order mark, non-ASCII text, with and without a trailing newline). It refuses an existing `OUTPUT_FILE`, including a symlink, and leaves it unchanged.
3. Exit codes: 0 saved (or shown/read); 1 refused, this request saved nothing; 2 usage; 3 unknown outcome, with the message "run the same command again; if it is refused, run `show` to see whether the first one was saved". If someone else updated the page first, the exit code is 1, with the API's conflict message.
4. `update` and `restore` print the saved version, the current version and whether the link is live, and nothing from the page.
5. `scripts/ci-local` passes and CI is green. The work-check job's time doesn't grow by more than 30 seconds (it is already 8 to 14 minutes against a 15-minute limit); report the before and after times in `result.md`.
6. Docs as in Scope, and they describe what the code does.

## Dependencies
The executive's harness PR (deny for every agent, allow for the executive) merges before this PR. Ask the executive if it hasn't when you're ready to merge.

## Reviewer definition of done
Work through the threat model: try to make the key appear anywhere an agent can see it, make `read` overwrite or follow a link, or get exit code 0 for an update that wasn't saved, or 1 for one that was. Blocking: any of these or an unmet criterion. Outside the threat model is a note.

## Budget / stopping condition
One PR, at most three review rounds. Stop and report if a criterion needs a Worker change, a new credential or a call to production.

## Changes
none
