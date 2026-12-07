---
task: T-0024
reviewer: reviewer
verdict: pass-with-notes
---

# Round 2: pass-with-notes (head `af59767`)

Scope, set by the executive: the four round 1 blockers, the changes since `8a159a1`, and regressions from them. Again run on Claude Opus, because the usual OpenAI reviewer hit its usage limit.

Only fake keys were used, and production was not called. The real-`curl` probes ran a scratch copy of the script with `KEY_DIR`, `URL`, the protocol and the timeout changed, a fake `HOME`, and a server on `127.0.0.1`.

## Criteria
1. **Key never in argv, environment, stdout or stderr: pass**, within the executive's decision that arbitrary encodings are out of scope.
2. **Cases covered, HTML unchanged: pass.** `agent-publish.test: 474 passed, 0 failed`.
3. **Planted defects: pass.** I re-ran `mutate.sh`: `60 caught, 0 missed`. My own are under B3.
4. **Dogfood page: pass.** The page is unchanged; `local-check.mjs` passes, including its new cut-off cases.
5. **`ci-local` and CI: pass.** `ci-local: PASS` (step 3 N/A). Both `work-check` runs on `af59767` are `SUCCESS`.

## Round 1 blockers
**B1, partial response: fixed.**
- Cut off after 63 key characters (201, 401, 500), and cut off by a timeout: exit 3, one request, no key characters printed. Example: `request failed (curl exit 18, HTTP 401)`.
- A complete response holding truncated JSON printed only `not published (HTTP 401)`.
- The message is withheld for the whole key, uppercase, a run of 16, base64, base64 of the key plus a newline, and a key split by a raw NUL. An ordinary message is still shown.
- As the rule allows, a run of 15 characters is shown, and so is base64 of `Bearer <key>`, which is aligned differently.

**B2, `iconv`: fixed.**
- 39 of 39 valid pages arrived identical. They include multi-byte characters across bytes 1024, 4096, 8192, 65536 and 131072, and a 1 MiB page of control characters. The slowest took 240 ms.
- 9 of 9 invalid sequences were refused with nothing sent, including `F4 90 80 80`.
- A FIFO, process substitution, `/dev/fd/3`, `/dev/zero` and `/proc/self/environ` were refused.
- `//dev/fd/3`, `/./dev/fd/3` and a symlink to `/dev/fd/3` get past the path check on macOS. This is harmless: an ordinary page arrives intact because it is read once, and a credential is refused by comparing its content.
- Credentials named directly, by symlink or by hard link were refused even under `bash -f`.
- The temporary directory is `drwx------` even with `umask 000`. Nothing was left after normal exits, `SIGTERM`, `SIGHUP` or `SIGINT` during the request. `SIGKILL` cannot be cleaned up after.

**B3, test gaps: fixed.** The six defects missed in round 1 that have an effect are now caught: URL from the environment, `--proxy`, `--verbose`, `--trace`, the key's last 12 characters, and dotfiles. Of five new ones, four were caught: partial body shown on failure, `curl`'s stderr shown, a second POST after a 503, and the key left in a temporary file. The fifth is N3.

**B4, `infra/MANUAL.md`: fixed.**
- I ran the equivalent of the executive's one-time block against scratch files: three 0600 files, with both key files 64 bytes and no newline. The `jq` check, extracted from `MANUAL.md`, printed `true`.
- The documented hash command on that `publish-key` gives the stored `agent:claude` hash, and the script accepts a key file without a newline.
- Replacing the agents' key later by the documented steps kept all three labels.
- The check printed `false` for a missing `e2e`, a kept `  -` and a malformed hash.
- The steps cover first use: every label's hash is created before anything is pasted, and the e2e steps then set `E2E_PUBLISH_KEY` and re-run the deploy. I did not exercise the dashboard, `gh secret set` or the deploy.

## Size and readability
Still reasonable: 152 lines, up from 119, against 224 for `agent-flags`. It reads top to bottom, and the comments say why each guard exists. Reading `FILE` once and comparing content is simpler to reason about than the old checks. The error-text filter (`mentions_key` and the `4xx` block) is the densest part and is about as far as it should go.

## Blocking issues
None.

## Suggestions
- **N1 (regression, worth fixing).** With `errexit` on (`bash -e scripts/agent-publish …`, or inherited through `SHELLOPTS`), a failed request ends the script at `scripts/agent-publish:117`, before `rc=$?`. It prints nothing and exits with `curl`'s code (18 and 52 in my runs), not 3 with "the outcome is unknown". Round 1's `|| unknown` did not have this problem. It is not blocking because the caller must turn the option on, nothing leaks, nothing is retried, and the normal invocation is correct. Fix: `set +e` beside the other resets, or `|| rc=$?`, plus a `bash -e` test with a failing `curl`.
- **N2.** A signal during the request also ends the script without the "unknown" message. Say in the README that an interrupted run has an unknown outcome.
- **N3.** Replacing `mktemp -d` with a fixed, shared directory is not caught by the suite. A check of the directory's mode during the request would catch it.

# Round 1: fail (head `8a159a1`)

This review ran on Claude Opus because the usual OpenAI reviewer hit its usage limit, so the reviewer may share blind spots with a Claude author.

Only fake keys were used. Probes ran against scratch copies of the script whose `KEY_DIR` and `URL` lines pointed at a fake folder and `127.0.0.1` (real `curl`, `http`, shorter timeout), or at a stubbed `curl`. The real key folder was not read and production was not called.

## Criteria
1. **Key never in argv, environment, stdout or stderr: fail.** A response cut off in the middle of an echoed key prints up to 63 of its 64 characters (B1). The other paths held: argv, environment, `bash -xv`, a hostile `PS4`, and inherited `SHELLOPTS` with `allexport`, `verbose` and `xtrace`.
2. **Cases covered, HTML unchanged: fail.** The listed cases have tests and pass (`agent-publish.test: 322 passed, 0 failed`). But on macOS some valid UTF-8 pages are refused (B2).
3. **Planted defects: met for the author's list, with gaps.** `mutate.sh`: `35 caught, 0 missed`. Of my 18, 11 were caught and 7 missed; one of the 7 changes nothing observable (B3, S3).
4. **Dogfood page: pass.** I re-ran `local-check.mjs`: published, served bytes equal, switch (click and keyboard), tabs and counter work, no console errors.
5. **`ci-local` and CI: pass.** I ran `scripts/ci-local` with a short `TMPDIR`: `ci-local: PASS` (step 3 N/A). Both `work-check` runs on the PR head are `SUCCESS`.

## Adversarial checks
**Responses that echo the key** (real `curl`, local server)

| Response | Result |
| --- | --- |
| Whole key in a 401 message, or split by a raw NUL | `[redacted]` |
| Connection closed after 63 key characters (401, 201, 500) | exit 3, **63 characters printed** |
| Same, then a timeout | exit 3, **63 characters printed** |
| Uppercase or base64 key in a complete 401 message | printed (S1) |

**Host and curl configuration**
- `.curlrc` files in `HOME` and `CURL_HOME` (trace, location, proxy), proxy variables, `XDG_CONFIG_HOME` and `SSLKEYLOGFILE` had no effect. No trace or key log was written.
- `URL`, `HOST`, `LINK`, `KEY_FILE` and `KEY_DIR` in the environment were ignored. No option changes the host.
- A caller who controls `PATH` can substitute `curl`. I treat that as the contract's out-of-scope same-user case; `agent-flags` has the same property.

**Outcomes**
- 302, 307, 308, a dropped connection, a truncated answer and a timeout each gave exit 3 and exactly one request.
- Exit 1 for `4xx` is right for this API: every `4xx` it returns for a publish is decided before anything is stored (`workers/api/src/http.ts`, `packages/core/src/capabilities.ts`).

**File refusal**

| FILE | Result |
| --- | --- |
| Relative path, symlink to a symlink, hard link, path through a linked folder | refused |
| Key file with `bash -f`, or swapped in between the check and the read | refused by the content check |
| Another credential with `bash -f`, or swapped in between the check and the read | **published** (to the fake server) |
| File in a subfolder of the credential folder, or a name starting with `..` | **published** (to the fake server) |
| `/dev/fd/3` open on a credential (macOS) | not refused, but empty HTML was sent |
| `/dev/stdin` with an ordinary page (macOS) | empty HTML was sent; the API refuses empty HTML |

The protection is proportionate. It is a few lines and stops the plain mistake or shortcut of naming a credential as `FILE`. The key itself is better protected than its neighbours, because the content check runs on the exact request that is sent. `result.md` honestly says it covers only files directly in the folder and is not a sandbox. The README's "refuses to publish a file from the credential folder" is broader than that (S2).

**Fidelity**
- Pages that got past the UTF-8 check arrived identical, including a 1 MiB page of control characters. The exception is invalid bytes that macOS `iconv` accepts (B2).

**Dogfood page**
- I viewed both screenshots. It is a clean, readable single column in light and dark, with good contrast, a styled switch, an underlined active tab and a bordered counter button. The switch is small and square-cornered. Nothing overlaps or is cut off at 1280 px; I did not check a phone width.
- Nothing private is in the page. Its claims match the viewer's CSP (`sandbox allow-scripts`, `connect-src 'none'`, SDK from the same origin).

**`infra/MANUAL.md` key steps**
- I ran the commands against scratch paths: mode 0600, 65 bytes, and the hash equals the hash of the key as sent. The first-time case does not work as written (B4).

## Alignment
The script serves the objective and follows `agent-flags` (AP-003). It is a thin client that leaves validation to the API (AP-009), and at 119 lines it is within the size limit. The additions beyond the contract are disclosed and justified.

## Blocking issues
**B1. A truncated echo leaks most of the key.** `scripts/agent-publish:97` passes all of `$out` to `unknown`, and after a `curl` failure that includes the partial response body. `redact` matches only the whole key:

```
agent-publish: request failed: curl: (18) transfer closed with 408 bytes remaining to read
{"error":{"message":"bad key a1f9c3d7…(63 of 64 characters of the fake key)
```

Today's API does not echo keys, so this needs a server fault. It is blocking because the contract says "any leak", and the body has no use on this path. Fix: never print the body when `curl` fails (for example, only `curl`'s exit code, or its stderr captured separately). Add a test whose stub emits a partial key and then fails.

**B2. Valid UTF-8 is refused on macOS, where the key will live.** `scripts/agent-publish:55` runs `iconv … >/dev/null`. macOS `iconv` fails when its output is `/dev/null` and a multi-byte character straddles byte 1024; the same input through a pipe succeeds. Through the script, with one `漢` in an ASCII page:

```
漢 at byte 1021: artifact: x-1
漢 at byte 1022: agent-publish: refused: FILE is not valid UTF-8
漢 at byte 1023: agent-publish: refused: FILE is not valid UTF-8
漢 at byte 1024: artifact: x-1
```

The same check also accepts bytes above U+10FFFF (`F4 90 80 80`), which `jq` then silently changes to U+FFFD. That is what the check exists to prevent. One fix for both is to compare the built request with the file (`jq -j .html "$request" | cmp -s - "$file"`). In my check it accepted the valid pages and rejected the invalid bytes.

Caution: on macOS, `/dev/fd/N` on a credential sends empty HTML only because `iconv` has already consumed the descriptor. If `iconv` goes, refuse `/dev/*` paths or the credential's content may be sent.

**B3. The suite does not fail when the host or curl's options are loosened.** These planted defects all passed the suite:
- `URL=${URL:-https://…}`: the host can be overridden from the environment.
- `--proxy evil.example:80` added to `curl`.
- `--verbose` in place of `--silent --show-error`, or `--trace FILE` added. With a real path, the trace would write the key to disk.

A changed host and tracing are in the threat model, and the contract makes "tests that don't fail on the defect" blocking. Fix: compare `curl`'s whole argument list with the expected one, instead of looking for a few options, and run once with `URL`, `LINK`, `KEY_DIR` and `KEY_FILE` exported.

**B4. The founder's steps fail the first time.** `infra/MANUAL.md` step 3 edits `publish-key-hashes.json` "keeping every other label", but nothing says how that file is first created, and the live secret cannot be read back. A founder who starts it with only `agent:claude` removes `e2e`. The smoke then gets 401 and the next deploy rolls back. Fix: say that if the file does not exist, it must first be given every current label's hash, and that if the `e2e` hash is not known, the e2e key is regenerated in the same change.

The section's last line also still says that adding an agent key is "steps 1–3" of the e2e procedure, which never saves the key to `publish-key`. Point it at the new steps.

## Suggestions
- **S1.** Redaction covers the key verbatim (including JSON escapes), not uppercase, base64 or other encodings. I read the contract's "echoes it" as verbatim, because it also requires showing the API's message and not every encoding can be matched. The script header and README say "redacted from everything printed"; state the limit.
- **S2.** Narrow the README to "a file directly in the credential folder", or cover subfolders and `..` names. Adding `set +f` would close the `bash -f` case. Copying `FILE` once, then checking and sending that copy, would narrow the swap window.
- **S3.** My other two missed defects matter less. Dropping the dotfile pattern is not caught: add a dotfile fixture. Printing only the key's last 12 characters is not caught, because the suite looks for the first 16. The `dump` export defect I also planted changes nothing observable, so I don't count it as a gap.
- **S4.** Say that `FILE` must be a regular file. `/dev/stdin` passes the check on macOS but sends an empty page, and the API's "html must be a non-empty string" is confusing there.
- **S5.** In MANUAL step 2, repeat that the trailing ` -` from `shasum` is not part of the hash, and suggest `jq -e . publish-key-hashes.json` before pasting, because malformed JSON stops everyone publishing.
