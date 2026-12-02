The workspace is empty and Rust 1.100 is available. I'll initialise the crate and add the dependencies.
The build, all 12 tests and clippy pass. Next I'll check the running servers by hand through `start.sh` and `mcp.sh`, including a SIGKILL and restart, then do a clean rebuild.
Build and tests still pass. Now the MCP server by hand, using only `mcp.sh` with a data directory inside the project.
`curl` is allowed, so I can do the HTTP checks directly.
The plain `curl` was allowed and the scripted batch with a shell function wasn't. I'll go back to single plain commands, and if one of those is refused I'll stop there.
The server stops by itself at its two-minute limit, and I'll run the last cross-adapter check when that happens.
The service is built in Rust, and `bash build.sh && bash test.sh` succeeds with all 12 tests passing. Clippy was also clean on its one run, before I moved the tests' temporary folder.

**What's there**
- A transport-free core with the four capabilities and their validation.
- A filesystem store with one file per version. Writes are staged and then renamed into place, so a killed process can't leave a partial version visible.
- HTTP and MCP stdio adapters over that core, in a single binary.
- `build.sh`, `start.sh`, `mcp.sh`, `test.sh` and `NOTES.md`, which records the choices I made where the spec was ambiguous.

**Checked by hand**
- **HTTP:** health check, reading an artifact, a successful update, 412, 409, 428, 304, a version page, 400 for bad input and 404.
- **MCP:** initialize, listing tools, publishing, and the error cases.
- **Shared data:** an artifact published over MCP was read and updated over HTTP, and MCP then saw the update.

**Not checked by hand**
- **`SIGKILL` and restart, concurrent updates and oversized bodies:** these are covered by the automated tests only. The hand-run server was stopped with `SIGTERM` when its time limit expired.
- **Rebuild after deleting `target/` and `dist/`:** not done. The first release build did compile the project from nothing.

**Choices worth knowing**
- The HTTP body limit is 8 MiB rather than 2 MiB. The spec makes the 2 MiB rejection optional, and a valid 1 MiB document can exceed it once JSON-escaped.
- Only one process may use a `DATA_DIR` at a time, as the spec states. Two at once would not be safe.

**Sandbox notes**
- Three shell commands were refused by the permission policy. I replaced them with simpler ones and did not repeat the refused steps.
- My first test runs created temporary data in the system temp folder, outside this directory. The tests now keep it under `target/`.
- `.manual/` holds leftover data from the hand checks. It is git-ignored and safe to delete.
