---
task: T-0017
author: worker
---

## Summary

`infra/MANUAL.md` and `scripts/infra-drift-github` are added, and the T-0014 tooling follow-ups are closed, except that the direct-execution ENOENT could not be reproduced (documented with a workaround). No GitHub, Cloudflare or PostHog setting was changed. The only live requests were reads of the GitHub environment.

## Files changed

- `infra/MANUAL.md` (new).
- `scripts/infra-drift-github`, `scripts/infra-drift-github.test.sh` (new).
- `scripts/shadowing.test.sh` (new): the shadowing check, now over every shell file under `scripts/`. It replaces the three-file check in `scripts/agent-flags.test.sh`.
- `scripts/agent-flags.test.sh`: records and checks `jq`'s argv.
- Renames only: `code` → `uncommented` (`scripts/deploy-guard`); `reset` → `reset_state` (`scripts/agent-identity.test.sh`); `reset` → `reset_stubs`, `expect` → `assert_that` (`scripts/deploy-rollback.test.sh`).
- `work/README.md`, `workers/api/README.md`.

## Criteria

### 1. Manual

`infra/MANUAL.md` covers the workers.dev subdomain, resource tags, the $1 budget alert, `spectral-prod-deploy` with 90-day rotation steps, `PUBLISH_KEY_HASHES` and the e2e key steps, D1, R2, the `production` environment (branch rule and secret names), the PostHog key and billing limits, and flags. Sources: R-0003 §2, §3, §6, §8; R-0004; T-0012 and T-0014 results; `wrangler.jsonc`; and executive-log entries DIS-009 and DIS-010 (D1 Write; key scope and expiry "Never"). It holds no secret value: only names, the public D1 id and PostHog project number already in the repository.

The executive then supplied facts that no record I could read held: the deploy token's creation date and expiry, both budget alerts, the PostHog free plan with no subscription, the domain's registration and expiry dates, and the PostHog key check. **Still unknown, and marked so:** `speck.page` auto-renew.

### 2. Drift check

Live run from the worktree:

```text
$ scripts/infra-drift-github
secret names: NOT CHECKED (requires Environments read, HTTP 401; founder check, see --help)
infra-drift-github: no drift in environment, branch policy and reviewers; secret names NOT CHECKED
rc=3
```

- It follows R-0004 §2.3: exactly one environment, custom policy, exactly the branch `main`, no required reviewers, and exactly the secret names `deploy.yml` references (derived from the file).
- It sends only unauthenticated GETs and handles no credential. Exit 0 no drift; 1 drift or unreadable; 2 usage; **3 no drift, names NOT CHECKED**.
- The agents' bot also cannot list the names (HTTP 403), so agents will always get 3. `--secrets FILE|-` takes the API's names listing, so the founder can complete the check with `gh` without giving the script a token. This option is my addition to R-0004's wording. The executive accepted it, and exit 3.
- It needs the network, so it is on demand. Its offline test runs in `ci-local` step 2.
- Fixtures: environment missing or renamed, extra environment, no or protected-branches policy, reviewer added, extra branch rule, tag rule, `main` as a tag rule, wildcard, no rules, each secret missing, extra secret, a new name in `deploy.yml`; also empty, malformed, multi-document and truncated-list answers, HTTP errors, and unreadable names.

**The founder's names check has not been run**, so "no drift" is established for everything except the secret names.

### 3(a), 3(b)

Mutants, each caught (scratch copies):

```text
CAUGHT  key in jq argv (flag_id / list / create confirm): FAIL: key in jq-argv of: …
CAUGHT  helper named code again: functions that shadow commands: deploy-guard: code
CAUGHT  helper 'function say': functions that shadow commands: smoke: say
CAUGHT  scan: no name() form / no function form / line start only / no fixed list / .sh suffix only
CAUGHT  drift (11): extra env, missing env, any policy setting, reviewers, extra rules, rule type,
        missing secret, extra secret, NOT CHECKED silent, NOT CHECKED exits 0, incomplete lists
```

`shadowing.test.sh` passes with lookups on this Mac's full PATH, so no helper in `scripts/` shadows a command there. CI repeats this with the Linux runner's PATH.

Deleting `infra-drift-github` one line at a time: 168 killed, 37 survived. Survivors are help text, `set -u`/`pipefail`, `local` declarations, early `return`s after a failure is already recorded, the missing-tool preflight and similar; none turns a failing check into a pass.

### 3(c) ENOENT: not reproduced; cause not found in the repository

Evidence (only `--help`, which reads no key):

- Direct execution **works** from this agent session, in both the worktree and the main checkout, through zsh, `/bin/bash`, `/bin/sh`, a raw `execve` and `env -i`.
- Repository causes ruled out: shebang is `#!/usr/bin/env bash` with LF (`git ls-files --eol`: `i/lf w/lf`), no BOM, no `.gitattributes` or `core.autocrlf`, index mode `100755`.
- `com.apple.provenance` is on every script, including ones that execute, with the same value on both checkouts of `agent-flags`.
- Mode 0700 (main checkout) against 0755 (worktree): the owner can execute both. Inference: it reflects the umask of the process that updated that checkout.
- One way to get that error text: `env: bash: No such file or directory` when `PATH` has no `bash`. It does not explain a shell where `bash scripts/agent-flags` works, unless the two commands ran with different environments.
- Another: a relative path run from a directory other than the repository root, or before the checkout had the file. I have no record of the failing command, so this is speculation.

Workaround, documented in `workers/api/README.md` and the manual: `bash scripts/agent-flags …`. If it recurs, capture the exact command, full error, `pwd` and `echo $PATH`.

### 5. CI

`scripts/ci-local` output and the GitHub checks are reported on the PR.

## Verification

Suites were run with a stub-only `PATH` (a directory of listed tools plus a failing `say` stub), each in its own process group that was killed afterwards. `say` was never called and no process was left.

```sh
for s in scripts/*.test.sh; do bash "$s"; done
shellcheck scripts/*
scripts/infra-drift-github
scripts/ci-local
```

```text
agent-flags.test: 432 passed, 0 failed
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 155 checks passed, 0 failed
deploy-guard.test: 269 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 98 passed, 0 failed
shadowing.test: 37 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
```

## Limitations

- The shadowing scan reads text. It does not see definitions built at run time, a definition directly after a quote (for example `bash -c 'x() {…'`), or names split across lines. It can over-report names in strings and here-documents.
- A command that exists only on some other machine and is not on the fixed list is not caught.
- The drift check depends on the repository staying public and on GitHub's unauthenticated rate limit (60 requests an hour; it uses three). A rate-limited run fails rather than passes.
- `scripts/work-check.test.sh` uses bare `mktemp -d`, which on macOS ignores `TMPDIR` (unchanged; outside this task).

## Proposals

- Founder: run the secret-names check once, check `speck.page` auto-renew, and set the PostHog key's expiry.

## Round 2 (after the round 1 verdict `fail`, criterion 3(b))

Round 1 missed definitions in `if` and `while` conditions. Per the executive's ruling the regular expression is gone: **Bash parses each script** (`bash --pretty-print`), and every line of its rendering that ends in ` () ` names a definition. Each name is then checked with `command -v` in a clean shell (so builtins and keywords count too), plus the fixed list. The primary LES-010 control remains the stub-only `PATH` at runtime; this scan is defence in depth. This section supersedes the round 1 description of the scan, its mutants and its limitations.

- **Bash versions:** CI `ubuntu-latest` 5.3.9(1) (run 47382742677 log); the Mac's Homebrew bash 5.3.20(1). `--pretty-print` needs 5.2 or later, so `shadowing.test.sh` does not work under stock macOS bash 3.2 (not a target, FDN-008).
- **Nothing is executed:** checked by hand and by the fixture `parsing a script ran it` (commands at top level, in substitutions, backquotes, a process substitution, a redirect, a trap and a default value; none ran). `BASH_ENV` is removed.
- **Fails closed:** a file Bash cannot parse is reported (`cannot parse`).
- **Fixtures:** both reviewer cases; both forms after other code on one line; `until`, `elif`, `&&`, `||`, `!`, groups, pipelines, subshells, `case`, loops, nested functions, both substitutions, redirections; a builtin name.

Mutations of a scratch copy of `scripts/smoke`, each caught by `shadowing.test.sh`: the reviewer's `if` and `while` lines, `x=1; say() { :; }`, `: && function open { :; }`, and an unterminated function.

```text
shadowing.test: 50 passed, 0 failed
ci-local: PASS   (--no-merge, stub-only PATH plus curl; say never called)
```

**Limitations:** code held in strings (`eval`, `bash -c`, `trap '…'`), backquotes and here-documents (including generated stubs, which round 1's text scan did read) is data and is not scanned. A multi-line string with a line ending in ` () ` would be over-reported. A command that exists only on another machine and is not on the fixed list is not caught.
