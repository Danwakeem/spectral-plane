---
task: T-0048
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 338039bd0fdf3ebe78088aa751e93254477cd081
verdict: pass-with-notes
---

## Criteria

I reviewed head `571225d989d2fbcad50563a08c8191187d34a84a` (`git rev-parse HEAD`), branch `t-0048-proxy-opt-in`. `git status --short` was empty before I wrote this file. `git diff origin/main...HEAD --stat`: 8 files, +145/−5 (`scripts/agent-key.lib`, `scripts/agent-artifact`, `scripts/agent-publish`, both suites, `workers/api/README.md`, the contract and `result.md`). `scripts/agent-flags` is untouched (`git diff --quiet origin/main...HEAD -- scripts/agent-flags`: exit 0). I read the contract before `result.md`. Nothing was run against the production API: every real-curl run below went to a dead proxy at `127.0.0.1:9`.

Commands run in the worktree:

```
PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null 2>&1 | tail -2
  -> agent-artifact.test: 1020 passed, 0 failed
PATH=/usr/bin:/bin bash scripts/agent-publish.test.sh </dev/null 2>&1 | tail -2
  -> agent-publish.test: 486 passed, 0 failed
PATH=/usr/bin:/bin bash scripts/shadowing.test.sh </dev/null 2>&1 | tail -2
  -> shadowing.test: 50 passed, 0 failed
shellcheck scripts/agent-artifact scripts/agent-publish scripts/agent-key.lib scripts/agent-artifact.test.sh scripts/agent-publish.test.sh
  -> no output, exit 0
```

I also ran the origin/main and HEAD copies of `agent-artifact`, `agent-publish` and `agent-key.lib` side by side in `/tmp/spectral-plane/T-0048/rev.5HTzDR/` against my own stub `curl` (logs `env | sort`, argv and stdin to files at a fixed path, answers 500), with `HOME` pointing at a scratch home holding the README's placeholder key (`printf '%064d\n' 0`, mode 600). Results are quoted as "stub".

1. **Without the variable, curl's environment is what it is today; existing tests pass unchanged: met.** Stub, `agent-artifact show ID`: origin/main and HEAD gave identical env (`LC_ALL=C`, `PATH`, plus `PWD SHLVL _` that bash adds itself), identical argv and identical stdin (`diff`: no output). The same with `SPECTRAL_AGENT_PROXY=` (empty) and `HTTPS_PROXY=http://user:secret@127.0.0.1:9` in the caller: identical, no proxy variable reached curl. `agent-publish --title T page.html`: env identical; argv differs only in the random `mktemp` path of `--data-binary @…/request`. The existing tests in both suites are unchanged by the diff (only additions) and pass.
2. **With `session`, curl gets the proxy and the CA bundle and nothing else inherited; key on stdin only: met.** Stub, with `SPECTRAL_AGENT_PROXY=session HTTPS_PROXY=http://user:secret@127.0.0.1:9 https_proxy=… CURL_CA_BUNDLE=/ca.crt NO_PROXY no_proxy ALL_PROXY HTTP_PROXY http_proxy CURL_HOME SSL_CERT_FILE SSL_CERT_DIR` all set: curl's env was exactly `CURL_CA_BUNDLE=/ca.crt`, `HTTPS_PROXY=http://user:secret@127.0.0.1:9`, `LC_ALL=C`, `PATH` (plus bash's `PWD SHLVL _`). Argv byte-identical to the default run (`--proto =https`, `-q --config -`, `--max-time`, `--max-filesize`, no `--location`/`--retry`). Stdin: `header = "Authorization: Bearer <64 hex>"` only. With only lowercase `https_proxy` set, curl got `HTTPS_PROXY=<that value>` and no `CURL_CA_BUNDLE` (not set by caller). `agent-publish` in session mode: the same four names.
   **Credentials never printed.** Real curl, `SPECTRAL_AGENT_PROXY=session HTTPS_PROXY=http://user:secret@127.0.0.1:9`: `show`, `read`, `state`, `state --after`, `update`, `restore`, `take-down`, `put-back`, `image`, `state set`, `state remove`, `state ID wait 1 --limit 1` and `agent-publish` all failed with curl exit 7; every message is of the form `agent-artifact: … failed (curl exit 7, HTTP 000)` plus the existing "outcome unknown" lines. No output contained `secret` or `user:`. The refusal messages never echo the proxy either.
3. **Any other non-empty value fails with one line and sends nothing: met.** Stub: `' session'`, `'session '`, `SESSION`, `Session`, `$'session\n'`, `session=1`, `true`, `1` each gave exit 1 and exactly `agent-artifact: SPECTRAL_AGENT_PROXY must be exactly 'session' (or unset)`; `agent-publish` with `bad` the same with its own prefix; the stub recorded 0 curl calls across all refusals. `session` with neither `HTTPS_PROXY` nor `https_proxy`: exit 1, `…: SPECTRAL_AGENT_PROXY=session but this session has no HTTPS_PROXY`, nothing sent (both scripts) — sensible. Case variants of the variable's name (`spectral_agent_proxy=session`, `Spectral_Agent_Proxy=session`) are ignored: curl got no proxy variable.
4. **Shellcheck clean, suites pass: met** (see above).
5. Not checked here: the executive's, after merge in a cloud session.

**README.** The new bullet in `workers/api/README.md` matches the code: opt-in only on exactly `session`; `HTTPS_PROXY` (or `https_proxy`) and `CURL_CA_BUNDLE` only; other values refused before sending; the proxy address never printed. The placeholder command `printf '%064d\n' 0 > …/publish-key` then `chmod 600` yields 64 zeros and a newline, which `load_key` accepts (my stub runs used exactly that file and reached curl). The safety statement (the placeholder opens nothing; the session's proxy supplies the real key to this one host) is accurate provided the environment's credential is saved for the API host, which is the executive's setup step.

## Adversarial checks

- The opt-in cannot be turned on by accident: exact string comparison, no case folding (`nocasematch` is already unset at the top of both scripts), no trimming; a lookalike value is refused rather than silently ignored.
- `CURL_ENV` is a Bash array rebuilt from scratch in `setup_curl_env`; arrays are not exported, so the caller's environment cannot pre-seed it.
- The key path is unchanged: still `printf … | env -i … curl --config -`, never argv or env.

## Alignment

- **AP-003:** one shared function in `agent-key.lib`, used by both scripts; no second pattern.
- **AP-017:** tooling with main-path tests in the existing suites; the suites' per-run leak check covers the new runs.
- **Scope:** `agent-flags`, the API, the viewer, `scripts/smoke` and `.claude/**` untouched; key loading untouched.

## Blocking issues

None. Default behaviour is byte-for-byte unchanged, the opt-in passes exactly the two variables, the publish key stays on stdin, and no reachable message prints the proxy credentials.

## Suggestions

- **The proxy value is in `env`'s argv** (the worker's own note). Not blocking: it is the session's proxy address, not the publish key; it is visible only to same-user processes for the instant `env` runs, and those processes can already read the caller's `/proc/<pid>/environ`, where the same value lives. Exporting it in a subshell before `env -i` would not help either, since `env -i` drops it; leave as is.
- **`agent-artifact --help` is refused when the variable is bad** (`agent-publish --help` still works, because its check runs after the help branch). Not blocking: the refusal line names the fix. Moving `setup_curl_env` below the help/usage handling in `agent-artifact` would make the two scripts consistent.
- **Precedence when both proxies are set:** the script prefers `HTTPS_PROXY` over `https_proxy`; curl itself prefers lowercase `https_proxy`. Only matters if the two differ, which a cloud session does not do.
- **README:** the placeholder command assumes `~/.config/spectral-plane` exists; a `mkdir -p` (mode 700) in front would make it copy-pasteable in a fresh session.
- The two long comment lines edited in `agent-artifact` and `agent-publish` now exceed the surrounding wrap width (cosmetic).

## Round 2 (merge of main and a browser-test fix)

Head `338039bd0fdf3ebe78088aa751e93254477cd081` (`git rev-parse HEAD`). Round 1 above reviewed `571225d`; two commits came after the round-1 verification commit `b0cdb3f`.

- **Merge `5378574` (parents `b0cdb3f`, origin/main `51b348a`): clean, no hand edits.** `git merge-tree --write-tree b0cdb3f 51b348a` gives tree `6a00d72c…`, identical to `git rev-parse 5378574^{tree}`. `git show --stat 5378574` lists only `vitest.config.ts`, brought in from main. `git diff origin/main...HEAD --stat`: T-0048's 5 scripts/tests, `workers/api/README.md`, its 3 task files, and `workers/view/browser-test/state.test.mjs` (+2/−1). Nothing else.
- **`338039b` (test fix): the race is real, and the fix is sound.** In the page script the click handler runs `document.title = "answered " + response.status` and only then `await show()`, which on a 404 sets `#shown` to "no state". Waiting only for the title and then reading `#shown` can read the old `"free" by agent`, which is the CI failure. The new `waitForFunction` waits for `#shown === "no state"`, so the read is no longer racy. Nothing is weaker: the wait for the title "answered 404" stays, and it proves the write got the plain 404. The new wait fails on timeout if the re-read never gives "no state". The post-put-back check (`value: "free", by: "e2e"`, so the 404 write did not land) is unchanged.

Commands:

```
npm run test:browser 2>&1 | grep -a "Test Files\|Tests \|FAIL"
  -> Test Files  7 passed (7) / Tests  66 passed (66)
PATH=/usr/bin:/bin bash scripts/agent-artifact.test.sh </dev/null 2>&1 | tail -1
  -> agent-artifact.test: 1020 passed, 0 failed
```

Verdict: **pass-with-notes** (unchanged; the round-1 suggestions still apply). Nothing is blocking.
