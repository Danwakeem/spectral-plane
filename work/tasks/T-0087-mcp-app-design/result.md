---
task: T-0087
author: architect
---

## Summary
`docs/research/R-0015-pages-in-the-chat.md` designs "pages in the chat" as an MCP App.

- **Recommendation:** a tool `show_page` points at one interface resource (`ui://speck/page-preview-1`, plain HTML and script). The interface asks an app-only tool, `preview_page`, for the page's HTML through the chat app and shows it in its own `<iframe sandbox="allow-scripts">`, with `<base href="https://speck.page/">` and the viewer's own policy as a `<meta>` first. No header of the viewer changes; no new charge; one flag, `spectral-chat-preview`.
- **Hosts:** Claude web, Desktop and mobile apps draw interfaces, also for custom connectors; nested frames of other sites (way A) are not available to custom connectors in most organisations [read]. Claude Code shows text [read]. ChatGPT implements the standard, with `ui/message` [read]; plans and developer mode not read. OpenCode desktop draws them since v2.5.0 (PR #68890, merged 2026-12-08, which closed issue #10884), behind an experimental switch off in releases, desktop only, and refuses `ui/message` and `ui/update-model-context` [read in the PR and its code].
- **Prototype:** a scratch Worker in workerd plus a test host built on the official AppBridge (ext-apps 2.0.4), in Claude's shape (sandbox proxy) and OpenCode's (one opaque frame): 51 of 51 checks pass in Chromium, including a hostile page that cannot reach the tools, the chat or the interface.
- **Confidence:** high for the spec, OpenCode and our side (read and tried); medium for Claude and ChatGPT internals (documentation only; the founder's checks in R-0015 §8 cover them).

## Acceptance criteria
1. R-0015 exists in the shape of R-0012 and R-0014 → summary first, "Decisions for you" (P1 to P6, with a one-line reply), §11 Sources, §12 "What I could not read or verify"; every outside claim is marked [read: …], [inferred] or [tried].
2. Three ways compared against the three boundaries, with the attacks → R-0015 §3 (ways A, B, C; a table of ten attacks on way B), §5 and §7 (keys, take-down, suspension, revoke), and the statement that no viewer header changes.
3. A prototype was run locally → `prototype/` (worker, interface, hostile page, two host shapes, runner); output in `prototype/run-output.txt`; R-0015 §9 says what it proved and what it did not try.
4. Build tasks and the founder's checks → R-0015 §8: four tasks in order, each with risk, flag, founder steps and acceptance criteria testable in workerd and Chromium; step-by-step checks for Claude, ChatGPT, OpenCode desktop and Claude Code.
5. `scripts/work-check lint` passes.

## How to verify
```sh
cd .worktrees/T-0087 && npm ci
node work/tasks/T-0087-mcp-app-design/prototype/run.mjs   # expect 51 PASS lines, exit 0; compare with prototype/run-output.txt
scripts/work-check lint
git diff --stat 576ddf6 HEAD                                # only R-0015 and this task's folder
```
The runner fetches `@modelcontextprotocol/ext-apps@2.0.4` and `@modelcontextprotocol/client@2.4.0` from npm into `$TMPDIR/spectral-plane/T-0087/` on first run, and starts `wrangler dev --local` (no account, no deploy).

## Limitations and follow-ups
- No real chat app was tried: this sandbox cannot sign in to Claude or reach chatgpt.com, and OpenCode desktop is a desktop app. Claude's and ChatGPT's host code is not public; that they ignore messages from a frame nested in the interface is inferred (the reference proxy, AppBridge and OpenCode's code do, read).
- The prototype's interface rewrites the whole document to edit text in place; R-0015 §6.3 proposes a `replaceText` capability instead before that ships.
- 1 MiB of HTML in a tool result took about 6.3 ms to serialise and parse in Node; the Free plan's 10 ms is checked by a smoke step in build task 1.
- Outside pages were read through a fetch tool that summarises with quotations; the ext-apps package, the reference proxy and the OpenCode files were read directly.

## Proposals
- Founder decisions P1 to P6 (R-0015, first screen). Recommended reply: "P1 a. P2 b. P3 a. P4 a. P5 a. P6 a."
- Build task 1 adds `@modelcontextprotocol/ext-apps` as an exact-pinned dev dependency, for the browser test's host only.
- The OAuth flag `spectral-oauth-connectors` must be on before the Claude and ChatGPT checks can run.
