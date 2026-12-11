---
id: T-0043
title: Refuse a publish key that arrives in a request made by a web page
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
A web page must never be able to act with a publish key. Since 2026-12-11 a Claude Code cloud environment adds the key to every HTTPS request its session makes to the API host, including requests made by any page open in a session browser. The T-0042 review showed a headless Chromium page publishing-capable: a cross-origin `no-cors` POST to `/v1/artifacts/lookup` was answered as a keyed request. R-0003 §1.5 G1 assumed browsers never attach a key; the API must now enforce it.

## Scope
- On `/v1/*` and `/mcp` tool calls, a request that carries an `Origin` header or a `Sec-Fetch-Site` header is treated exactly as a request with no key: the same status, headers and body as a missing key today. Browsers add these headers themselves and a page cannot remove them; `curl`, Node and MCP clients send neither.
- One place decides this for both adapters (`workers/api/src/context.ts`, where the key is read today), so HTTP and MCP answer the same way. AP-009: authorization stays in the capabilities; the adapter only decides that no key was presented.
- Never behind a feature flag: this is authorization.
- `/healthz`, MCP `initialize` and `tools/list` need no key and stay as they are. The viewer (`speck.page`) is untouched.
- Document the rule in `workers/api/README.md` and add a line to R-0003 §1.5's history table.
- Out: CORS headers (none are added), rate limits, any change to how keys are stored or made.
- AP-017 / FDN-034: prove it end to end. Start from `workers/api/src/context.ts`, `http.ts`, `mcp.ts`, `workers/view/browser-test/`, `scripts/smoke`.

## Acceptance criteria
1. A real browser page (Chromium, in `workers/view/browser-test/` or beside it) that sends a `no-cors` POST with a valid key attached to the request cannot publish, take down or look up: the local stack shows no new artifact, no take-down, and the answer a keyless caller gets.
2. The same requests from a non-browser client with the same key still work: the existing workerd, smoke and browser suites pass unchanged in meaning.
3. `scripts/smoke` gains one step against production: a keyed lookup sent with an `Origin` header is answered as keyless (and its failing case in `workers/api/smoke-test/smoke.test.mjs`).
4. An MCP tool call with a valid key and an `Origin` header gets the same refusal as one with no key.
5. `workers/api/README.md` states the rule where it describes the key.

## Threat model
The attacker controls a web page that some browser inside a session opens (a previewed artifact outside the viewer, an experiment page, any site). The network adds a valid key to the page's requests. The page can choose method, body and safelisted headers, can use `no-cors`, forms, images and navigation, and cannot set or remove `Origin`, `Sec-Fetch-*` or `Authorization`. It must not publish, revise, take down, put back, add an image, or read anything a keyless caller cannot. Out of scope: non-browser code running in the session (it can already call the API), old browsers that send neither header, and attackers who hold the key itself.

## Budget / stopping condition
About 50 tool steps. If a legitimate client turns out to send `Origin` or `Sec-Fetch-Site`, stop and report instead of weakening the rule.
Review rounds: 1
