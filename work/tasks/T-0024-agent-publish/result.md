---
task: T-0024
author: worker
---

## Summary
`scripts/agent-publish --title TITLE FILE` publishes an HTML file and prints the artifact ID and its `https://speck.page/a/…` link. The agent never sees the key. No real key was created or read, and the production publish endpoint was never called.

Files:
- `scripts/agent-publish` (152 lines; `agent-flags` is 224).
- `scripts/agent-publish.test.sh` (stubbed `curl`). `ci-local` picks it up through its `scripts/*.test.sh` glob, so `ci-local` is unchanged.
- `workers/api/README.md`: "Publishing as an agent".
- `infra/MANUAL.md`: the publish-keys section only.
- In this task folder: `dogfood.html`, `local-check.mjs` (end-to-end), `mutate.sh` (criterion 3).

Behavior beyond the contract's list:
- **Exit 3** means an artifact exists or may exist: `curl` failure or timeout, any status other than `201` or `4xx`, an unreadable `201`, or an unusable link. Exit 1 means nothing was published.
- **It refuses to publish a credential.** The script can read a folder the harness hides from agents. A `FILE` whose bytes equal a file directly in that folder, or a title or page containing the key, is refused.
- `FILE` is copied once and every check and the publish use the copy. A page that would not arrive byte for byte (not valid UTF-8) is refused.

## Review round 1 (fail at `8a159a1`)

| Blocker | Change | Evidence |
| --- | --- | --- |
| B1 partial response printed | No response body is ever printed. A `curl` failure gives a fixed message with the exit code and HTTP status; `curl`'s stderr is discarded. An ID and link are printed only in their exact formats. Error `code` and `message` come only from one whole JSON document in the documented shape; the message is withheld if it holds the key in any case, 16 characters of it in a row or its base64 form, and the code must be `[a-z_]+` and pass the same check. | Suite: exact-output assertions over six `curl` exits × four statuses with 63 key characters in body and stderr. `local-check.mjs`, real `curl`: `cut off (401): exit 3 … request failed (curl exit 18, HTTP 401)`. |
| B2 macOS `iconv` | `iconv` removed. The HTML decoded from the built request is compared with the copy. `/dev/*`, `/proc/*` and non-regular files are refused. | Suite: multi-byte characters at bytes 1020–1024, 4095 and 65535 accepted unchanged; eleven invalid sequences including `F4 90 80 80` refused (on macOS here, and on Linux in CI). |
| B3 test gaps | `curl`'s whole argument list is compared; one run exports every script constant and the usual curl, TLS and proxy variables with hostile values. | `mutate.sh`: "URL from the environment", `--proxy`, `--verbose`, `--trace` all caught. |
| B4 first use of the hash file | Three local files described; "Changing the secret" requires every label in use, regenerating any unknown hash, and a `jq` check; the ` -` from `shasum` is noted; the stale "steps 1–3" line is gone. | The `jq` filter, taken from the file, gives `true` for three good labels and fails for: no `e2e`, uppercase, 63 characters, kept ` -`, trailing newline, non-string, array, two documents, malformed, empty. |

Suggestions: S1 and S2 are stated in the README (other encodings not detected; only files directly in the folder). `set +f`, the single copy, dotfile and `..name` tests, a whole-key-fragment leak check (any 12 characters) and the regular-file note are in.

## After the round 2 verdict (not independently re-reviewed)
Round 2 passed with notes at `af59767`. The reviewer's three follow-ups were made afterwards, in `7b2427e`. **No reviewer has verified that commit**; the executive said it will check the diff.

- **N1, inherited `errexit`:** `set +e` at the top. Tests run a failing `curl` under `bash -e` and under `SHELLOPTS=errexit`; without the line both fail (`exit 18`, `exit 52`, no message).
- **N2:** the API README says an interrupted run has an unknown outcome.
- **N3, private temporary folder:** a test, with `umask 000`, requires the request's folder to be mode 700, under `TMPDIR` and different between runs. A planted fixed folder fails it, with or without mode 700.

`agent-publish.test: 478 passed, 0 failed`. The three planted defects above were run by hand; `mutate.sh` was not changed or re-run, so its figure below is for `af59767`. The script is now 153 lines. CI status for the final head is on the PR.

## Acceptance criteria
1. **No key in argv, environment, stdout or stderr.** After every run, the suite looks for any 12 characters of the key, in any case, and its base64 form, in stdout, stderr, the argv and environment of `curl`, `jq`, `od`, `tr`, `rm`, `mktemp`, `cat` and `cmp`, and checks for leftover temporary files. Cases include `bash -x`, `-v`, `-a`, inherited `SHELLOPTS=xtrace`, and exported variables with the script's own names.
2. **Cases.** Missing, directory, malformed and too-permissive key files; redirects; links off the exact format; `4xx` in and out of the API's shape; truncated and wrong `201` bodies; `curl` timeouts and other failures; HTML with quotes, backslashes, CR/LF, NUL, BOM, non-ASCII, no final newline and 1 MB, compared byte for byte. Any run with more than one request fails.
3. **Planted defects.** `mutate.sh`: `mutations: 60 caught, 0 missed`. A first run of the round-2 list missed three, each a weak test (stderr only on failure; a fake key whose last 16 characters have no case; an inherited `GLOBIGNORE`, which bash ignores anyway). The tests were fixed, and the useless `unset GLOBIGNORE` line removed.
4. **Dogfood page.** `local-check.mjs` publishes `dogfood.html` with the script and real `curl` to a local API with a random throwaway key; only the URL, link origin and protocol are repointed in a temporary copy. The API accepted it, the viewer served identical bytes, and in Chromium the switch (click and keyboard), tabs and counter worked with no console errors.
5. **`ci-local`** passed on `5582297`:

   ```
   agent-publish.test: 474 passed, 0 failed
   shadowing.test: 50 passed, 0 failed
   PASS 1 lint, 2 tests, 4 shellcheck, 5 contract-diff, 6 deploy guard,
        7 node (713 tests, 45 browser tests), 8 workflow YAML, 9 infra guard, 10 OpenTofu
   N/A  3 (/bin/bash 3.x, opt-in)
   ci-local: PASS
   ```
   CI status is on the PR.

## How to verify
From the worktree:

```sh
bash scripts/agent-publish.test.sh
bash work/tasks/T-0024-agent-publish/mutate.sh "$PWD"    # needs TMPDIR set; about 30 minutes
npm ci --ignore-scripts && node work/tasks/T-0024-agent-publish/local-check.mjs
scripts/agent-git fetch origin && scripts/ci-local
```

## Limitations and follow-ups
- Encodings of the key other than letter case, 16-character runs and base64 are not detected in the API's error message.
- The credential refusal covers files directly in the credential folder. It is not a sandbox against an agent that arranges a different `HOME` or alters a copy of a file.
- A failure to connect is also reported as "unknown", although nothing was sent.
- `curl`'s own error text is no longer shown; the exit code identifies the failure.
- The suite now takes about 30 seconds.
- The author did not view the page (the harness denied reading screenshots); the reviewer did in round 1.
- The dogfood SDK components render only at `speck.page`.
- `local-check.mjs` and `mutate.sh` are one-time evidence, not run by CI.

## Proposals
- Nothing in the harness stops a subagent from running `agent-publish` against production once the key exists, and nothing here can revoke an artifact. If only the executive should publish, that needs a harness rule.
- Add `scripts/agent-publish` to `AGENTS.md`'s tooling guidance once the key exists, so agents find it.
