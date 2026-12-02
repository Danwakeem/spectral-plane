---
task: T-0008
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

- **Round 1 blocker 1 — resolved.** With the real Git HTTPS client pointed through a loopback TLS fixture, I planted a repository-specific Authorization header, global and local credential helpers, and an `include` header. The raw `git ls-remote` control sent the planted Authorization header. With the identical Git config, `agent-git push`, `fetch`, and `ls-remote` each sent no Authorization on the first request and only the synthetic App credential after a 401 challenge. Neither inherited helper ran. A separate positive control activated `includeIf.gitdir:<scratch repo>/`; `git config --includes` saw its header in the source repo, while the isolated HTTPS transport reported `inherited header absent`. `scripts/agent-git:113–124` supplies the isolated Git directory, home, and config.
- **Round 1 blocker 2 — resolved.** In the TLS fixture I also planted `remote.origin.pushurl`, `url.*.insteadOf`, and `url.*.pushInsteadOf`. All three wrapper commands connected only to `github.com:443` and requested `/Danwakeem/spectral-plane.git/info/refs`, with `git-receive-pack` for push and `git-upload-pack` for fetch and ls-remote. The fixture returned 403 after authentication, so no ref changed. The offline suite exercises the three rewrite settings independently (`scripts/agent-identity.test.sh:336–352`).
- **Delivery flow — compatible.** On a fresh scratch repo with an SSH `origin`, live `agent-git fetch -q origin` followed by `agent-git ls-remote --exit-code origin refs/heads/main` resolved `cedeb4a…` both locally and remotely. `git worktree add ... -b review origin/main` followed by `agent-git commit --allow-empty` produced bot author and committer. The offline tests confirm that `push -u` sets the upstream and updates the tracking ref (`scripts/agent-identity.test.sh:302–308`). PR #15 is same-repo and `CLEAN` (`scripts/agent-gh pr view 15 --repo Danwakeem/spectral-plane --json state,mergeStateStatus,isCrossRepository`). The [installed gh version's merge implementation](https://github.com/cli/cli/blob/v2.106.0/pkg/cmd/pr/merge/merge.go) sets `CanDeleteLocalBranch` false with `--repo` and deletes the remote branch through the API. The updated instructions at `work/README.md:40–50,58` do not depend on `pull` or `clone`; I did not merge as reviewer.
- **AC1/AC2 — bot attribution and green CI; merge pending.** `gh pr view 15 --json commits,author,headRefOid,state,mergedAt` returned the bot opener, head `9beb210`, and `OPEN`/`null`. The GitHub PR commits API returned bot author and committer on all six commits. `gh pr checks 15` showed both copies of `work-check (ubuntu-latest)` passing. The Actions API identified `46963821360` as `push` and `46963836297` as `pull_request`, both at `9beb210`, triggered by the bot and successful.
- **AC3 — round 1 evidence stands.** No changes to token minting or ruleset probes in `git diff --name-only 1c3447b..HEAD`. The published [round 1 record](verification-r1.md#criteria) explains why the singleton installation grant and denied cross-repo write suffice for token scope, but not for a claim that private read denial was directly tested.
- **AC4 — pass.** With `TMPDIR` redirected under the review scratch root, `bash scripts/agent-identity.test.sh` reported 203 passed, 0 failed. `scripts/ci-local` returned `ci-local: PASS` at `9beb210` (lint, tests, ShellCheck and contract diff).
- **AC5 — no material found.** The same five-marker scan returned zero hits in `git diff 1c3447b..HEAD`, new commit messages, `result.md`, and the one PR comment before this review. Inline review comments and review bodies were empty. `gh pr diff 15` matched only the contract's search instructions. `stat` still reported mode `600` on the cache; I did not read it. The TLS fixture logged only credential classifications and request destinations, not credentials.

## Adversarial checks

- The loopback HTTPS control used real Git and a scratch certificate; a Git shim added only that CA. The local proxy never forwarded requests. The exact CONNECT host and request path above were observed on the wire even with all three destination overrides present.
- With the same fixture, `agent-git pull origin main` and `agent-git clone <canonical URL> <scratch path>` failed with `transport 'https' not allowed` and generated zero proxy events.
- With an empty scratch `HOME` and sentinel `gh`, `git` and `ssh` in `PATH`, both wrappers exited 1 on missing JSON without calling the sentinels.

## Alignment

The isolated transport now enforces the repo destination without relying on an expanding list of Git config overrides. This addresses the founder-credential and branch-protection risks under AP-019/AP-025 while preserving the tested delivery path (AP-024) and adding regression cases (AP-017). `git pull --ff-only` was up to date and `git diff --check origin/main` was clean.

## Blocking issues

None in round 2. The bot merge is the remaining AC1 delivery gate; it is not recorded as complete.

## Suggestions

- Consider documenting that isolated fetch tracks branches only and does not prune removed refs (`scripts/agent-git:140–145`); neither behavior is needed by the current delivery procedure.
