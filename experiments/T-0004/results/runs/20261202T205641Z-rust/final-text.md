Now the HTTP server by hand, with its data in a fresh directory under `target/`.
The manual check was denied too. I'll read the project's permission config to see what is allowed, so I'm not guessing. I won't change it.
Both servers behave correctly by hand. As a last step I'll build from a copy of the sources only, to confirm `build.sh` works from a clean checkout.
I built the artifact service in Rust. `bash build.sh && bash test.sh` succeeds with all 10 tests passing, and clippy reports nothing.

**What's there**
- **Core:** the four capabilities with validation, conflict handling and signed pagination cursors, with no HTTP or JSON-RPC types.
- **Storage:** each version is its own file under `DATA_DIR`, written to a temporary location and then renamed into place, so a killed process leaves no partial version.
- **Adapters:** the HTTP server and the MCP stdio server share the same argument parsing and error format.
- **Tests:** they cover validation limits, concurrent updates, pagination, both protocols, `SIGKILL` and restart, and data shared between HTTP and MCP.

**Checked by hand**
- **HTTP:** health check, publish, reading back after `kill -9`, ETag and 304 responses, the 400, 404, 409, 412 and 428 errors, and version listing. The 413 limits are covered only by the automated tests.
- **MCP:** initialize, tool listing, reading and listing data written over HTTP, a version conflict, an unknown tool and an unknown method.
- **Clean build:** `build.sh` also works from a copy containing only the sources and scripts.

**One choice to check:** the spec allows rejecting request bodies over 2 MiB, but I parse up to 8 MiB. A valid 1 MiB document can be about 6 MiB once JSON-escaped. This and the other judgement calls are in `NOTES.md`.

**Not done**
- It has only been run on macOS, not Linux.
- There are no request timeouts, connection limits or graceful shutdown.
- The one-process-per-`DATA_DIR` rule is assumed, not enforced.

**Sandbox notes**
- Two of my commands were denied. The first used the scratchpad outside this directory; the second passed `curl` a URL in a variable.
- I read `opencode.jsonc` and `.opencode/agents/bench.md` to see the rules, changed neither, and redid the checks within them.
- My first test runs created temporary data in the system temp directory, which the tests remove themselves. They now write under `target/`.
- `target/handcheck/` and `target/cleancheck/` are left over from the checks and are safe to delete.
