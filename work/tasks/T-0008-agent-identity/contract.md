---
id: T-0008
title: Make agents act on GitHub as the spectral-plane-agents App instead of the founder
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-025, AP-024, AP-019, AP-005, AP-007, AP-017]
---

## Objective
Agent pushes, PRs, comments and merges happen as the GitHub App `spectral-plane-agents[bot]` (app id 6031015, installed only on this repo), using short-lived installation tokens. GitHub itself, not only harness rules, then prevents agents from bypassing `main`'s protections, and the public history shows which actions were agents' and which were the founder's.

## Rationale
FDN-007 (accepted 2026-12-02). Today every agent action uses the founder's identity: `gh` is logged in as the founder, and `origin` is SSH with the founder's key. The founder-only ruleset bypass is therefore available to agents and blocked only by harness rules. This is also the credential-scoping pattern we'll reuse for Cloudflare deploy tokens.

## Relevant decisions
- AP-025: broad operational autonomy within financial and destructive-change boundaries; credential scoping must be designed before unattended privileged access.
- AP-024: agents implement, verify, merge and deploy autonomously; confidence comes from automated checks.
- AP-019: the founder keeps authority over governing decisions. Branch protection is the founder's alone (FDN-005).
- AP-005: don't reimplement sensitive primitives. Use `openssl` for RS256 signing; no hand-rolled crypto.
- AP-007, AP-017: explicit deterministic tools, actionable errors, meaningful tests.

## Scope
- **Credentials (already exist; don't recreate or print them):** `~/.config/spectral-plane/github-app.json` (app_id, slug) and `~/.config/spectral-plane/github-app.pem` (0600). **Never print, log, copy or commit the private key or any token.**
- `scripts/gh-agent-token`: mints an installation access token for `Danwakeem/spectral-plane`. It builds an RS256 JWT with `openssl` (iat −60 s, exp ≤ 9 min), finds the installation via `GET /repos/Danwakeem/spectral-plane/installation`, and requests a token restricted to this repository. It prints only the token to stdout and caches it in a 0600 file under `~/.config/spectral-plane/` until 5 minutes before expiry. `curl` and `jq` are allowed (both present locally and on ubuntu runners); `openssl` is required.
- `scripts/agent-gh`: runs `gh` with `GH_TOKEN` from gh-agent-token (all arguments passed through).
- `scripts/agent-git`: runs `git` so that commits are authored and committed as the bot (`spectral-plane-agents[bot]` with its noreply email; look up the bot user id via the API once and cache it in github-app.json), and pushes go over **HTTPS** to `https://github.com/Danwakeem/spectral-plane.git` using `GIT_ASKPASS` (or a credential helper defined inline), never the founder's SSH key, and never with the token in a URL or command line.
- `work/README.md` → Delivery: agents use `scripts/agent-git` for commit and push and `scripts/agent-gh` for every `gh` call. The founder's own tools are unchanged.
- Behavioural tests (`scripts/agent-identity.test.sh`) that don't need the network: JWT structure and claims (decode header and payload; verify the signature with `openssl` against the public key derived from a **test** key you generate in scratch, never the real one); cache expiry logic; that agent-git sets author/committer and the HTTPS remote; that no token appears in stdout or stderr of the wrappers' own logging. Live checks are documented as a manual or CI-optional script, `scripts/agent-identity.live-check`.

## Non-goals
- Changing harness permissions or governance files. The executive applies the permission changes after verification: route agents' `git push` and `gh` through the wrappers; deny reading the key; remove the executive's rulesets exception.
- Changing the founder's own `gh` login, git config or SSH remote.
- Cloudflare credentials.

## Acceptance criteria
1. This task's own PR is opened, updated and **merged** using only `scripts/agent-git` and `scripts/agent-gh`. On GitHub, its commits show `spectral-plane-agents[bot]` as author and committer, and the PR is opened and merged by `spectral-plane-agents[bot]`.
2. CI runs on the bot's pushes (App-token pushes must trigger workflows), and the required check `work-check (ubuntu-latest)` passes.
3. **GitHub enforces the boundary for the bot** (live, evidence in result.md): (a) `scripts/agent-gh pr merge <n> --admin` on a PR with a failing or pending required check is rejected; use a throwaway PR with a deliberately failing check, then close it and delete its branch. (b) `scripts/agent-gh api --method GET repos/Danwakeem/spectral-plane/rulesets/28587790` succeeds or is denied, but a PUT to it is rejected (403/404). (c) The installation token can't access another repo the founder owns (pick any; report only the HTTP status).
4. The offline test suite passes under `scripts/ci-local` (add it to the suites ci-local runs).
5. No private key or token material appears in the repo, commits, PR comments, result.md or command output. The reviewer will grep for `-----BEGIN`, `ghs_`, `eyJ`.

## Threat model
- **In scope:** token or key leakage (logs, argv, URLs, files with loose permissions, commits); a fallback to the founder's identity (SSH remote, founder's gh login) when the wrappers fail; a token scoped wider than this repo; the bot being able to bypass rulesets or modify them.
- **Out of scope:** a malicious local process running as the founder's user (it could read the key directly; that's inherent to keeping a key on this machine); GitHub-side compromise.

## Reviewer definition of done
Pass if AC1–5 hold with your own evidence: inspect the PR's commits and events on GitHub; rerun the offline suite; grep the diff and PR for secrets; check that the wrappers fail closed, not falling back to the founder identity, when the key or json is missing (test with `HOME` pointed at an empty scratch dir). Findings outside the threat model are suggestions.

## Dependencies
- The App is created and installed on `spectral-plane` only (founder, 2026-12-02).

## Budget / stopping condition
At most 100 agent steps. Stop and report if GitHub rejects an App permission you need. Don't widen permissions yourself.

## Changes
None.
