---
task: T-0020
---

# Result: increment-1 review follow-ups

## Files changed

- `packages/core/src/sdk.ts`: exact-file check under `_sdk/`; `sdkRefusal` returns `"reference"`, `"decode_limit"` or `null` (replaces `usesUnservedSdk`); header comment.
- `packages/core/src/capabilities.ts`: separate decode-limit message; the reference message names the exact-file rule.
- `workers/view/src/sdk-files.ts` moved to `packages/core/src/sdk-files.ts` (core cannot import from a Worker, and one list serves both). Updated `workers/view/src/index.ts`, `packages/core/package.json`, `scripts/vendor-sdk` (+ test), `scripts/deploy-guard` (its one exclusion path) and two tests' imports. The list's entries are unchanged.
- `scripts/smoke`: latency line.
- Tests: `workers/view/test/sdk.test.mjs`, `workers/view/test/view.test.mjs`, `workers/api/smoke-test/smoke.test.mjs`.
- `workers/view/README.md`, `docs/research/R-0003-init003-increment1-design.md` (revision 6.4).

## Acceptance criteria

1. **Exact paths.** The earlier checks are unchanged. After them, every `_sdk` followed by a separator is read to the end of its URL and passed to `new URL()`; the resulting `pathname` must be in `SDK_FILES`, the same comparison the viewer makes. Tests ("publish allows under /_sdk/ only the vendored files"), over HTTP and MCP: every vendored path accepted, one by one; `/_sdk/@ui-sdk/evil.js`, `..` routes to unlisted files, and changed, added, encoded or re-cased bytes refused. A function-level sweep changes, removes and inserts a byte at each position after `/_sdk/` in three listed files. Prefix-match mutations in both directions fail tests.
2. **Decode limit.** `html could not be checked for @ui-sdk/web references: percent-escapes or character references are still changing after the decode limit of 5 rounds. Encode that text less deeply.` Asserted exactly, over HTTP and MCP, for three inputs.
3. **Log test.** "across both publishes and both successful metadata reads: only the fixed lines" (`view.test.mjs`, real workerd output). A successful read logs **no** line, so the "expected log line" for each read is `[]`. `expect.assertions(10)` makes removing any assertion fail.
4. **Latency.** Printed directly after the e2e flag line: `smoke: healthz as e2e took N ms (includes flag evaluation)`. Fixtures: the line and its position, a 1.5 s delay on that request shows and passes, the same delay on guest `healthz` does not show.
5. **R-0003.** §8 decision 8 records `spectral-plane` (2026-12-03, delete-then-claim, DIS-009 dated 2026-12-04); Q3 marked closed (DIS-009, 2026-12-04).
6. **CI.** Local result below; GitHub results are on the PR.

## Flag timeout: recommendation

**Keep 300 ms for now.**

- The one miss (run 47443025632) was right after a deploy. A timeout there is the likely cause, but not proven.
- PostHog's typical answer (about 150 ms) leaves twice that as headroom.
- The timeout bounds what a slow PostHog adds to a request that evaluates a flag, and a miss fails closed. Only successful values are cached, so a longer timeout would also lengthen every request during an outage.

The new line measures the whole request from the CI runner, including DNS, TLS and network time, so it is an upper bound on flag evaluation, not a measure of it. **Revisit** if several deploys show e2e `off` together with a time near or above 300 ms while the flag is targeted; then consider 500 ms, or measuring evaluation inside the Worker.

## Verification

```bash
# in the worktree, with a PATH of symlinks to the needed tools only, env -i,
# in its own process group which is killed afterwards (LES-010)
bash scripts/ci-local
```

On `316697a` (base `82a3041`):

```
agent-flags.test: 432 passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 160 checks passed, 0 failed
deploy-guard.test: 417 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 32 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 98 passed, 0 failed
shadowing.test: 50 passed, 0 failed
vendor-sdk.test: 60 passed, 0 failed
      Tests  670 passed (670)
      Tests  43 passed (43)
ci-local: PASS
```

Mutations, one at a time in the worktree, restored afterwards, same restricted environment. All 20 were killed:

- exact match: listed-file-is-prefix, path-is-prefix, case folded, percent-decoded, slashes collapsed, no URL normalisation, check removed;
- parsing: delimiter references ending the path, encoded separator before `_sdk` allowed, over-long path accepted (survived at first; fixture added), JSON `\/` read in attributes;
- decode limit: reported as a reference, message changed;
- log test: read status assertion removed, each read's log assertion removed, expected line changed, a metadata read that logs;
- smoke: latency line dropped, wrong request timed.

No deploy, Cloudflare or PostHog calls. Notion was read for DIS-009.

## Behaviour changes (stricter)

- Under `_sdk/`, directory paths (for example an import-map entry ending `/browser/`) and unlisted files of the served version are now refused.
- The path's end is judged by what opens it (quote, `url(`, unquoted `=`, else whitespace or `<`), so prose such as `…/web.js.` or `(see …/web.js)` is refused.
- A percent-encoded form of a listed path is refused, because the viewer answers it 404.

## Limitations

- **Still a help, not a control.** HTML is not parsed; the end of a URL is inferred from the characters around it. URLs built by script and JavaScript or CSS escapes are out of scope, as before.
- **A change to the `/_sdk/` prefix itself** (for example `/_sdZ/…`) leaves a path that is not under `/_sdk/`, so the exact-file rule does not apply to it. The older package-version rule still applies.
- **Accepted although the viewer would answer 404:** a relative `_sdk/<listed>` or `/a/_sdk/<listed>` (a browser asks under `/a/`); a character reference inside `<script>` or `<style>`, where HTML does not decode it; `\/` in a quoted string that is not preceded by `=`, if that string is not really script.
- **Refused although it would work:** minified script writing `x="\/_sdk\/…"`; a character reference for a space before the closing quote.
- Absolute URLs on any host are held to the list, as the earlier rule did.
- Workers CPU time for large publishes is still not measured (non-goal). A local test keeps 1 MiB inputs full of references within seconds.

## Proposals

- The harness's text rule for the deploy command rejected a shell command here that only edited a document quoting it (as in T-0019). A narrower rule would help.
