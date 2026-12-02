Everything passes on the first run. Next I'll check both servers by hand, from a clean copy of the project.
Shell was denied again. I'll read the project's permission config to see what's allowed, so I don't keep guessing.
HTTP behaves as specified. The server was then killed with SIGKILL, so next I'll check MCP reads that data, and that HTTP sees MCP's write after a restart.
Last step: remove the temporary folder and run the finishing condition once more.
I built the artifact service in TypeScript, and `bash build.sh && bash test.sh` succeeds with all 19 tests passing.

**What's there**
- A core with the four capabilities and no transport types, over a storage interface with a filesystem implementation. Writes are published atomically, so only one of several competing updates can win.
- An HTTP server with ETags and preconditions, and a hand-written MCP stdio server. There are no runtime dependencies.
- Tests for validation, conflicts, parallel updates, paging, both adapters, and recovery after `SIGKILL` during concurrent writes.
- `build.sh`, `start.sh`, `mcp.sh`, `test.sh` and `NOTES.md`.

**Checked by hand**
- **HTTP:** health check, publish, update, the 409, 412, 428 and 413 errors, version paging and 304.
- **Across adapters:** after killing the HTTP server with `SIGKILL`, MCP read its data and wrote a new version. A restarted HTTP server returned that version.
- **MCP:** `initialize`, reading, updating and the unknown-tool error.

**Limitations (details in `NOTES.md`)**
- It has only been run on macOS, not Linux.
- `DATA_DIR` must be on a filesystem that supports hard links.
- There is no fsync, so data is not protected against power loss (the spec doesn't require it).
- There is no authentication, and no `Host` or `Origin` check. A web page in a local browser could send a `POST` to the server.

**Sandbox notes**
- Two of my hand-check commands were denied. The first used a scratch folder outside the project, and both passed the `curl` address in a shell variable.
- I then read the policy in `.opencode/agents/bench.md`, which requires the loopback address to be written out literally. I did that, kept the hand-check files inside the project, and removed them afterwards.
- The automated tests create temporary data folders in the system temp directory, outside the project, and delete them when they finish.
