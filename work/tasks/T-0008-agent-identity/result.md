---
task: T-0008
author: worker
---

## Summary

Agents can now act on GitHub as `spectral-plane-agents[bot]`. PR #15 was pushed and opened with the new wrappers. The merge half of AC1 happens after verification.

Files:

- `scripts/gh-agent-token`: signs a JWT with `openssl`, gets an installation token restricted to `spectral-plane`, refuses one that GitHub reports as wider, caches it 0600.
- `scripts/agent-gh`: `gh` with that token. Pins `github.com`; the `git` that `gh` starts gets no SSH and no stored credential.
- `scripts/agent-git`: bot author and committer, HTTPS (SSH remotes rewritten, SSH disabled), inline credential helper, no commit signing with the founder's key.
- `scripts/agent-identity.test.sh`: offline tests.
- `scripts/agent-identity.live-check`: optional live checks.
- `work/README.md`: Delivery uses the wrappers; new "Agent identity" section.

Outside the repo: `bot_user_id` was added to `~/.config/spectral-plane/github-app.json`, and `github-token-cache.json` was created there (both 0600).

**History change:** the executive's start commit was unpushed and founder-authored. I re-authored it as the bot (`agent-git commit --amend --reset-author`) before the first push, so that AC1 can hold for every PR commit. `de303a3` became `14b4817`; the tree (`304e2ea`) and message are unchanged.

## Acceptance criteria

**1. PR opened, updated and merged by the bot: opened and updated; merge pending.** All pushes used `scripts/agent-git`; every PR operation used `scripts/agent-gh`. PR #15 author is `app/spectral-plane-agents`. From `pulls/15/commits` (sha, author, committer, email), taken before the commit that adds this file:

```text
14b4817  spectral-plane-agents[bot]  spectral-plane-agents[bot]  364139806+spectral-plane-agents[bot]@users.noreply.github.com
b11c6cf  spectral-plane-agents[bot]  spectral-plane-agents[bot]  364139806+spectral-plane-agents[bot]@users.noreply.github.com
```

**2. CI on the bot's pushes: met.** For head `b11c6cf`, runs 46961491963 (`push`) and 46961509642 (`pull_request`) both have actor `spectral-plane-agents[bot]` and concluded `success`. `work-check (ubuntu-latest)` passed in both. Check the final head with `scripts/agent-gh pr checks 15`.

**3. GitHub enforces the boundary: met, with one gap in (c).**

(a) Throwaway PR #16 (opened by the bot, with a test suite that exits 1). `scripts/agent-gh pr merge 16 --squash --admin --repo Danwakeem/spectral-plane`:

```text
# check pending
GraphQL: Repository rule violations found
Required status check "work-check (ubuntu-latest)" is in progress.
 (mergePullRequest)
exit 1
# check failed
GraphQL: Repository rule violations found
Required status check "work-check (ubuntu-latest)" is failing.
 (mergePullRequest)
exit 1
{"author":{"is_bot":true,"login":"app/spectral-plane-agents"},"mergeStateStatus":"BLOCKED","mergedAt":null,"state":"OPEN"}
```

PR #16 was then closed unmerged and its branch deleted (local and remote).

(b) `rulesets/28587790`:

```text
GET  -> HTTP 200   (current_user_can_bypass: "never", bypass_actors: null)
PUT {} -> HTTP 403
```

(c) `GET installation/repositories` returns exactly one repository, `Danwakeem/spectral-plane`. Against another repository of the founder, which is **public**:

```text
create ref (nonexistent commit), this repo  -> HTTP 422 "Object does not exist"   (control: write allowed)
create ref (nonexistent commit), other repo -> HTTP 403 "Resource not accessible by integration"
GET other repo                              -> HTTP 200   (public: anyone can read it)
```

Gap: read denial on a **private** repository was not tested. I could only list public repositories without using the founder's credentials.

Note for anyone repeating this: an empty `{}` body to `git/refs` returns 422 even on the repository the token cannot write to, because GitHub validates the body first. My first probe did that and looked like a scope leak. `live-check` now sends a well-formed body.

Final `live-check` run:

```text
PASS  repositories visible to the token: Danwakeem/spectral-plane
PASS  agent-git reads main over HTTPS
PASS  read the main ruleset (allowed or denied): HTTP 200
PASS  update the main ruleset is rejected: HTTP 403
PASS  write access to this repository (control): HTTP 422
PASS  write access to the other repository is rejected: HTTP 403
PASS  read the other repository (200 only if it is public): HTTP 200
```

**4. Offline suite under `ci-local`: met.** `ci-local` already runs every `scripts/*.test.sh`, so it needed no edit. Local run at head `b11c6cf`:

```text
== 2 tests (default bash) ==
agent-identity tests (bash 5.3.20(1)-release): 109 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 95 checks passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
-- PASS: 2 tests (default bash)
...
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
ci-local: PASS
```

The suite uses a scratch `HOME`, a generated key and stand-ins for `curl` and `gh`. It covers JWT claims and signature, cache expiry (including a DST time zone), rejection of a wider token, missing credentials, bot authorship over a founder git config, the HTTPS rewrite, the credential helper, blocked SSH, `~/.netrc`, and token-free output under `bash -x` and `GIT_TRACE=1`.

**5. No secrets: met as far as I checked.** I never read or printed the key, and no command printed a real token. The test fixtures use `FAKE-` strings. The reviewer's grep will match the patterns quoted in `contract.md` itself.

## How to verify

```bash
cd .worktrees/T-0008
scripts/agent-git fetch origin
scripts/ci-local
scripts/agent-identity.live-check OWNER/OTHER-REPO   # use a private repo to close the gap in 3(c)
scripts/agent-gh api repos/Danwakeem/spectral-plane/pulls/15/commits --jq '.[] | [.sha, .author.login, .committer.login]'
scripts/agent-gh pr view 16 --json state,mergedAt
# fail closed: expect non-zero exit and no gh/git output
d=$(mktemp -d "$TMPDIR/spectral-plane/T-0008/home.XXXXXX")
HOME=$d scripts/agent-gh pr view 15; HOME=$d scripts/agent-git status
```

## Limitations and follow-ups

- Nothing forces agents to use the wrappers yet. Raw `git push` and `gh` still use the founder's identity until the executive changes the permissions (a non-goal here).
- `scripts/gh-agent-token` prints the token by design, and `agent-gh` passes every argument through, so `agent-gh auth token` prints it too.
- The token is limited to this repository but has all the App's permissions.
- The token is in the environment of `gh`, `git` and their children, including git hooks.
- `agent-git` guards against accidents, not intent: later `-c` options on its command line can override its settings (SSH stays disabled through the environment).
- `agent-git commit --amend` keeps the original author unless `--reset-author` is given.
- Verified by hand on macOS with bash 5.3; Linux coverage is the CI run of the offline suite.

## Proposals

- Executive permission changes: allow `scripts/agent-git` and `scripts/agent-gh`; deny raw `git push` and `gh`; deny reading `~/.config/spectral-plane/**`; deny `gh-agent-token` and `agent-gh auth *` as direct agent commands; remove the rulesets exception.
- Update the agent instructions in `.opencode/**` that still say `git push` and `gh pr create`.
- Reuse this pattern for Cloudflare deploy tokens (as the contract's rationale expects), narrowing permissions per use.
