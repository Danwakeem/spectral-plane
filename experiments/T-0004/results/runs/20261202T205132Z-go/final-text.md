The one failure is a bug in the test. The cursor already starts with `AAAA` (the leading zero bytes), so my "tampered" cursor was identical to the real one.
That combined command was denied, so none of it ran. I'll split it into smaller steps and drop the unnecessary `rm -rf`, starting with the build and tests.
The test fix was part of the denied command, so I'll apply it with the edit tool.
The `curl` script was denied too. I'll read the project's permission config so I stay within what's allowed, rather than guessing.
HTTP behaves as specified. Next I'll SIGKILL the server I started, then check MCP against the same data directory.
That notice is the server exiting from my deliberate SIGKILL (exit 137), which is expected. MCP then read all three versions written over HTTP. Last step is `NOTES.md` and a final clean run.
The artifact service is built in Go using only the standard library. `bash build.sh && bash test.sh` succeeds, and I checked both the HTTP and MCP servers by hand.

**What's there**
- A core with the four capabilities, with durable filesystem storage under `DATA_DIR`.
- HTTP and MCP stdio adapters over that core.
- `build.sh`, `start.sh`, `mcp.sh`, `test.sh` and `NOTES.md`.

**Verification**
- **Automated tests:** they cover validation, conflicts, concurrent updates, pagination, the HTTP and MCP contracts, and data surviving SIGKILL and restart. An earlier run also passed three times under Go's race detector.
- **HTTP by hand:** health check, publish, update with `If-Match`, 412, 304, pagination and unknown path behaved as specified. Of 40 parallel updates to the same version, exactly one returned 200 and 39 returned 409.
- **MCP by hand:** after I SIGKILLed the HTTP server, MCP read the same data and returned all three versions. A stale update gave `version_conflict`.
- **Linux:** it cross-compiles for Linux, but I haven't run it there.

**Judgement calls worth checking** (all in `NOTES.md`)
- The HTTP body limit is 8 MiB rather than 2 MiB, so valid HTML still fits when heavily escaped.
- An explicit `null` for an optional field is rejected as `invalid_request`.
- Wrong methods on known paths return 404, not 405.
- Unexpected failures such as a full disk return 500 `internal_error`, which isn't one of the spec's error codes.
- "One process per `DATA_DIR`" is assumed, not enforced with a lock file.

**Permission denials:** two of my shell commands were denied during manual testing. I then read `opencode.jsonc` and `.opencode/agents/bench.md` to see the rules. For the second command, the cause was that `curl` is only allowed with the loopback address written out, and I had put it in a variable. I reran the checks in that permitted form. The first denied command used the same variable, so it was probably the same cause.

Nothing in the specification is left unfinished.
