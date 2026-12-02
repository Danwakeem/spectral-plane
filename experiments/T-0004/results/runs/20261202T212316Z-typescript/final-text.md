The MCP server now exits on its first request, probably because of my last edit. I'll check its stderr.
All 10 tests pass. My scan for invisible characters was mangled the same way, so I'll redo it using numeric code points.
The remaining one is harmless inside a string literal, but I'll make it explicit so it's visible. Then I'll check the running HTTP server by hand, with its data inside the project.
The hand-check command was denied too. Before trying anything else, I'll read the project's permission config, so I stay within the rules rather than guessing at a way around them.
I've built the artifact service in TypeScript. `bash build.sh && bash test.sh` succeeds with 10 of 10 tests passing, and I checked both the HTTP and MCP servers by hand.

**What's there**
- A core with the four capabilities, kept separate from the HTTP and MCP adapters, with no runtime dependencies (MCP is written directly, without an SDK).
- Filesystem storage with one file per version, written atomically, so only one of several concurrent updates can win.
- `build.sh`, `start.sh`, `mcp.sh`, `test.sh` and `NOTES.md`.

**What the checks covered**
- **Tests:** validation, conflicts, pagination, parallel updates, survival after `SIGKILL`, and HTTP and MCP reading each other's data.
- **HTTP by hand:** health check, publish, update, the 412, 409, 428, 304 and 413 responses, reading an old version and listing versions.
- **MCP by hand:** initialize, listing tools, reading the artifact written over HTTP, a version conflict and an unknown tool.

**Choices worth knowing** (the full list is in `NOTES.md`)
- The HTTP body limit is 8 MiB rather than 2 MiB, so valid HTML isn't rejected just because JSON escaping makes it larger.
- HTML or titles containing unpaired surrogates are rejected, because they can't be stored unchanged as UTF-8.

**Not done**
- It has only been run on macOS, not Linux.
- There's no authentication or `Origin` checking, so a web page open in a local browser could post to the HTTP server.

**During the session**
- Two of my shell commands were denied. I read the project's permission config, which showed that `curl` needs the loopback address written literally, and I had put it in a variable. I reran the checks in the permitted form.
- My first two test runs created temporary data in the system temp directory, outside this folder, with cleanup registered to remove it. The tests now keep their data inside `.test-build/`.
