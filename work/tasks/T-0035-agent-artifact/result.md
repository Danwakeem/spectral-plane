# T-0035 result

## Files changed

- `scripts/agent-key.lib` (new): the key handling both scripts source: `KEY_DIR`/`KEY_FILE`, `die`, `load_key`, `mentions_key`, `refuse_credential` and `parse_api_error`. All moved out of `agent-publish`.
- `scripts/agent-publish`: sources the library; behaviour, messages and curl arguments unchanged.
- `scripts/agent-artifact` (new): `show`, `read`, `update`, `restore`.
- `scripts/agent-artifact.test.sh` (new): 393 checks against a stubbed `curl`. `ci-local` picks it up through its `scripts/*.test.sh` loop.
- Docs: `workers/api/README.md` (agent command section), `infra/MANUAL.md` (label `agent:claude-code`, `publish-key-claude-code`, key-file readers), `README.md` (status).

## Criteria

1. `scripts/agent-publish.test.sh` is unmodified and passes (478 passed). `agent-artifact` has the same protections, tested: key only on curl's stdin (never argv, env, output, child records); curl runs under `env -i` with no redirect following; credential files refused for `FILE`; no body printed. Tests also cover tracing (`-x -v -a`, `SHELLOPTS`), exported variable names and a hostile environment.
2. `read` writes the exact bytes (BOM + non-ASCII with and without trailing newline, NUL, CR, 1 MB, empty) and prints only version, byte count and file name. It refuses an existing file, symlink (live, dangling, to `/dev/null`, to the key file), directory, `/dev`, `/proc` and the credential folder (also through a symlinked directory), before any request. The page goes into a private file next to `OUTPUT_FILE` and is hard-linked into place, so a name is never replaced. A page containing the key is not written.
3. Exit codes: 0 done; 1 refused (script refusal, any 4xx including 409 with the API's message, and any non-200 for `show`/`read`); 2 usage; 3 unknown (timeout, 5xx, redirect, unreadable status, 201 that doesn't say version = base+1, a 4xx cut off by curl failure) with the required message. Tested, including that a conflict cut off by a timeout is 3, not 1.
4. `update`/`restore` print `saved`, `current` and the link state (live or revoked) only.
5. `scripts/ci-local --no-merge` passes locally (all steps PASS). CI timing: see below.
6. Docs as listed. The root README no longer says "feature flag" or "not yet shown with a second agent".

## Verification

```
bash scripts/agent-artifact.test.sh   # agent-artifact.test: 393 passed, 0 failed
bash scripts/agent-publish.test.sh    # agent-publish.test: 478 passed, 0 failed
shellcheck scripts/*                  # clean
scripts/ci-local --no-merge           # ci-local: PASS (steps 1,2,4 to 10 PASS, 3 N/A)
```

I also mutated the script five ways (a 4xx treated as success, `--location` added, version check loosened, `jq -r` instead of `-j`, and `cp` for `ln`). The first four fail the suite; `cp` for `ln` does not, because the existence check runs first and the difference is only a race.

## Timing

- New test: about 18 s on this Mac (the existing publish test takes 28 s here).
- Baseline work-check job on recent runs: 519 to 741 s (T-0034 branch, main). After: see the PR's CI run; I'll add it to the PR comment.

## Limitations and notes

- The tests stub `curl`; no call was made to production or the real key file (HOME points into a temp directory). The first real run is the executive's.
- Between the existence check and the hard link a directory could be created at `OUTPUT_FILE`'s name; the link would then land inside it. Nothing is overwritten. Only a local user acting during the run could do it (out of scope).
- `read` doesn't verify the bytes against the stored sha256 (it is in `show`'s list, not in the read answer).
- Not tested here: `bash 3.2`; the file is Bash 5 as the other tooling.
- The sandbox shell denies any command containing the text `scripts/agent-artifact ` (harness rule). I used the edit tool for the docs.
- Task D adds its two subcommands to the same `case` and reuses `request`, `refusal` and `unknown`.

## Round 3 fix (B3 only) and known limitations

- **B3:** a 201 whose numbers are not plain non-negative integers as written (`+3`, `03`, `3.0`, `3e0`, `0.3e1`) is exit 3: the raw body is scanned outside its strings before jq reads it. Tests cover these in `version` and `currentVersion`; the retry and restore cases still exit 0.
- **Known limitation (accepted by the founder):** `read` changes into the validated directory and checks `pwd -P` once. If that directory is renamed and replaced after the check, by a hostile process running as the same user, the file lands in the renamed original directory, not in the replacement. The threat model excludes such a process, and the code is unchanged.

## Round 2 fixes (verdict: fail)

- **B1:** `update` refuses a credential `FILE` by content before copying it (the copy is judged again afterwards); the signal traps were already installed before the copy. Test: no `cat` runs for three credential inputs.
- **B2:** `read` now `cd`s once into the validated directory, refuses unless `pwd -P` is unchanged, and uses only relative names; it links with `ln -n` (never through a symlink), and the trap also removes a link that landed in a directory made at the name. Tests: the directory swapped for a symlink (exit 1, nothing written), `ln -n` and relative names in use.
- **B3:** the 201 check now also requires that no event is nested, then types and `version` = base + 1. NUL bytes become a control character in curl's output, so they are no longer dropped by the shell: exit 3. Tests: nested duplicate, nested extra field, array id, NUL body.
- Test suite: 464 checks, about 22 s here. Each of four new checks was shown to fail when its fix is removed.

## Round 1 fixes (verdict: fail)

- **B1:** no answer is written to disk any more: `request` keeps curl's output in memory, and `read` judges the page there, so a page holding the key makes no file. `update` checks the key in FILE's copy before the request file is built. INT, TERM and HUP now end the run through the EXIT trap (exit 130, 143, 129), which removes the private directory and any partial file. Not detected, as ruled: a key in another encoding inside page content.
- **B2:** the private file is made in the resolved directory and linked in place; afterwards the final name must be a regular file that is the same file (`-ef`), else the stray link is removed and the run exits 1. Tests: a late regular file, symlink to a file, dangling symlink, directory symlink and directory (each: exit 1, nothing left or changed). Removing the check makes 7 of them fail.
- **B3:** after a believed 201 the output is written with errors ignored and SIGPIPE ignored, then `exit 0`. The 201 must now hold exactly `artifactId`, `version`, `currentVersion` and `live`, each once (jq `--stream`), so a repeated field is exit 3. Tests: unwritable stdout for update, restore and read; four duplicate-field bodies, an extra field and a nested value.
- **B4:** the 1 MB answer goes to the stub through a file (`STUB_BODY_FILE`), not the environment. No other large value is passed in argv or environment.
- Test count 438 (about 20 s here); `agent-publish.test.sh` still unchanged and passing. Merged `origin/main` (harness PR #58). CI times: see the PR comment after the run.
