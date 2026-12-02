The spec is clear and needs only the Go standard library. One trap to design around: macOS filesystems are usually case-insensitive, so I'll use lowercase hex IDs.
Build and tests pass. Next, the by-hand check of the running HTTP and MCP servers through the real scripts, including a `SIGKILL` restart.
A second command was denied too, so I won't keep rewording it. I'll read the project's permission config to see what is actually allowed. I won't change it.
Both adapters check out. I'll remove only the temporary hand-check files I created.
The artifact service is built in Go using only the standard library. `bash build.sh && bash test.sh` succeeds, and I checked both the HTTP and MCP servers by hand.

**What's there**
- **Core:** the four capabilities, validation and the storage interface are in `internal/core`.
- **Storage:** the filesystem store writes each version to a temporary file and renames it into place, so a killed process can't leave a partial version.
- **Adapters:** the HTTP and MCP servers share the code that turns JSON into typed inputs, so both report type errors the same way.
- **Tests:** they cover validation, error precedence, pagination, concurrent updates, `SIGKILL` and restart, data shared between HTTP and MCP, and both protocols. They use the race detector where available.

**Hand check**
- HTTP gave the expected 201, 200, 304, 400, 404, 409, 412 and 428 responses.
- Of 30 parallel updates against the same version, one got 200 and 29 got 409.
- After a `kill -9`, MCP read the data HTTP had written, and a restarted HTTP server read an artifact published through MCP.

**Choices you might want to change** (all recorded in `NOTES.md`)
- The HTTP body limit is 8 MiB rather than 2 MiB, because a valid 1 MiB document can exceed 2 MiB once JSON-escaped.
- An explicit `null` in any field is rejected as `invalid_request`.
- Storage failures return `internal_error` over HTTP, a code that isn't in the spec's list.

**Not done:** I haven't tested on Linux, only macOS.

**Denied commands:** two of my hand-check commands were refused. I then read `opencode.jsonc` and `.opencode/agents/bench.md` to find out why, and changed neither. The policy allows `curl` only with the loopback address written out, and mine used a shell variable. The first command also put its data in a scratch folder outside this directory. The rerun used literal `127.0.0.1` URLs and kept its data in the project, and I removed those temporary files afterwards.
