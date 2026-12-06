---
task: T-0024
author: worker
---

## Summary
`scripts/agent-publish --title TITLE FILE` publishes an HTML file and prints the artifact ID and its `https://speck.page/a/…` link. The agent never sees the key. No real key was created or read, and the production publish endpoint was never called.

Files:
- `scripts/agent-publish` (119 lines; `agent-flags` is 224).
- `scripts/agent-publish.test.sh` (stubbed `curl`). `ci-local` picks it up through its `scripts/*.test.sh` glob, so `ci-local` is unchanged.
- `workers/api/README.md`: "Publishing as an agent".
- `infra/MANUAL.md`: the publish-keys section only (the two local files, creating the agents' key, and one reference in the e2e steps).
- In this task folder: `dogfood.html`, `local-check.mjs` (criterion 4), `mutate.sh` (criterion 3).

Behavior beyond the contract's list:
- **Exit 3** means an artifact exists or may exist: `curl` failure or timeout, any status other than `201` or `4xx` (so `5xx` and redirects), an unreadable `201`, or a link on another origin. Exit 1 means nothing was published.
- **It refuses to publish a credential.** The script can read a folder the harness hides from agents, so without this, naming the key file (or another file there, directly or through a link) as `FILE` would publish it. It also refuses a title or page that contains the key.
- It refuses a `FILE` that is not valid UTF-8, because `jq` would silently alter it, which would break "sent unchanged".
- A link on another origin is not printed; the artifact ID is.

## Acceptance criteria
1. **No key in argv, environment, stdout or stderr.** After every run, the suite checks stdout, stderr, the argv and environment of `curl`, `jq`, `od`, `tr`, `rm` and `mktemp`, and leftover temporary files. Cases include a `curl` failure that echoes the key, API errors that echo it (plain and as JSON `\u` escapes), success and status lines that echo it, `bash -x`, `-v`, `-a`, inherited `SHELLOPTS=xtrace`, and caller-exported variables with the script's own names.
2. **Cases.** Missing, directory, malformed (20 variants) and too-permissive key files, including through a symlink; five redirect statuses; 14 links off `https://speck.page/a/`; `4xx` with and without the API's error shape; truncated and wrong `201` bodies; `curl` exit 28 and others; and HTML with quotes, backslashes, CR/LF, NUL, BOM, non-ASCII, no final newline and 1 MB, compared byte for byte. Every run also fails if more than one request is made.
3. **Planted defects.** `mutate.sh` plants 35, one at a time; all are caught (`mutations: 35 caught, 0 missed`).
4. **Dogfood page.** `local-check.mjs` publishes `dogfood.html` with the script and the real `curl` to a local API, using a random throwaway key. In a temporary copy, only the URL, link origin and protocol are pointed at localhost. The API accepted it, the viewer served identical bytes, and in Chromium under the sandbox CSP the SDK switch (click and keyboard), tabs and a counter worked with no console errors:

   ```
   publish: exit 0
   artifact: 01a24d71-5352-7d3c-a698-4a20e5b7d03c
   link: http://127.0.0.1:57825/a/jjwqr56zg5ce5hfd0efvm8872a

   served bytes equal dogfood.html
   empty title: exit 1 agent-publish: not published (HTTP 400): invalid_request: title must be 1 to 200 characters
   redirect: exit 3, 1 request(s)
   agent-publish: the API answered HTTP 307 (redirects are not followed)
   agent-publish: the outcome is unknown: an artifact may exist. Not retried.
   browser: switch (click and keyboard), tabs and counter work; no console errors
   ```
5. **`ci-local`** passed on the implementation commit (`f5c1f64`):

   ```
   agent-publish.test: 322 passed, 0 failed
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
bash work/tasks/T-0024-agent-publish/mutate.sh "$PWD"          # needs TMPDIR set
npm ci --ignore-scripts && node work/tasks/T-0024-agent-publish/local-check.mjs
scripts/agent-git fetch origin && scripts/ci-local
```

## Limitations and follow-ups
- The page's appearance was not checked by eye: the harness denied reading the screenshots. `local-check.mjs` asserts that the switch has a visible size and the background changes.
- The dogfood SDK components render only at `speck.page`, not at the old `workers.dev` address (documented in the viewer's README).
- A failure to connect is also reported as "unknown", although nothing was sent. This errs on the safe side; `curl`'s message is shown.
- The credential refusal covers files directly in the credential folder. It is not a sandbox against an agent that arranges a different `HOME` or copies files by other means.
- `local-check.mjs` and `mutate.sh` are one-time evidence, not run by CI.

## Proposals
- Nothing in the harness stops a subagent from running `agent-publish` against production once the key exists, and nothing here can revoke an artifact. If only the executive should publish, that needs a harness rule.
- Add `scripts/agent-publish` to `AGENTS.md`'s tooling guidance once the key exists, so agents find it.
