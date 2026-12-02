Clippy is clean. Next I'll apply formatting, rebuild, retest, and then start the HTTP server for the manual check.
`curl` was also denied. Before choosing another way to exercise the server, I'll read the project's permission config to see what is actually restricted, so I don't work around a rule by accident.
The policy allows `curl` to loopback only when the host is written literally. Mine was held in a `$B` variable, which the policy says stays denied. I'll write `127.0.0.1` out in full in each request.
All HTTP responses match the spec. Now I'll kill the server with `SIGKILL` and read the same data back over MCP.
That exit 137 is the `SIGKILL` I sent on purpose. The data it wrote was read back correctly over MCP. Last steps are writing the notes and doing a final run from a clean state.
I built the artifact service in Rust, and the "done when" condition holds. After deleting `target/` and `dist/`, `bash build.sh && bash test.sh` succeeds with 12 tests passing. Clippy was clean before I applied `cargo fmt`.

**What's there**
- **Core:** the four capabilities and all validation, with no HTTP or JSON-RPC types.
- **Storage:** a filesystem store with one file per version, written to a temporary file and then renamed into place.
- **Adapters:** an HTTP server and an MCP stdio server over the same core.
- **Tests:** they cover validation, error precedence, pagination, concurrent updates, both protocols, and `SIGKILL` during writes.
- **Scripts and notes:** `build.sh`, `start.sh`, `mcp.sh`, `test.sh` and `NOTES.md`.

**Checked by hand**
- **HTTP:** I saw the expected 200, 201, 304, 412, 413 and 428 responses. Of 30 parallel updates expecting the same version, one got 200 and 29 got 409.
- **MCP:** after killing the HTTP server with `SIGKILL`, the MCP server read the data it had written. The version conflict, unknown-tool and unknown-method errors were also correct.

**Left undone**
- Nothing required by the spec is missing.
- I only tested on macOS, not Linux.
- Power loss can lose recent writes because there is no fsync, which the spec allows.
- The main judgment calls, such as treating an explicit `null` as invalid, are recorded in `NOTES.md`.

**Permission denials**
- Two of my shell commands were denied. The first also put temporary files outside this directory, which the task doesn't allow.
- To find out what was restricted, I read `opencode.jsonc` and `.opencode/agents/bench.md`. The latter allows `curl` to loopback only with the address written literally, and I had put it in a variable.
- I then wrote `127.0.0.1` out in each request and kept test data under `target/`.
