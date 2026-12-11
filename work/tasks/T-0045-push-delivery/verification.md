---
task: T-0045
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a63b60ff55fbd9a36b4d1325221d94ad2605bee6
verdict: pass-with-notes
---

Reviewed the committed head `a63b60f` (working tree clean before this file), diffed against `origin/main`: six files added (contract, result, R-0008, `experiments/T-0045/{toy-server.mjs,run.sh,results.txt}`); no product code, no governance file touched. Sources were re-fetched at the cited commits into `$TMPDIR/spectral-plane/T-0045/review/`. No `claude` turn was started, no request went to the production API or speck.page.

## Criteria

1. **Table with marked cells and one clear answer per harness: met.** R-0008 §2.1 (lines 79-90), marks defined at line 73, the last row answers "can our MCP server wake an idle agent?" per harness (Claude Code terminal: yes with a task; cloud: not as connected today, documented yes via connector, untested; connectors: documented, untested; OpenCode: not with our API, yes in source via Events push, not run). Revision basis stated at line 75 and §2.4. Spot-checks below.
2. **Recommendation with options and a reply to type; nothing undecided presented as decided: met.** §1 P1-P3 each with choices, a recommendation and `P1: A`-style replies; front matter `status` and §1 line 36 say nothing is decided; §5 says it assumes P1: A, P2: A, P3: A.
3. **Push possible/not, design and boundaries: met.** §4/§5.5 say push by a server message is not possible with our harnesses and what would have to change (Events support in Claude Code; a held stream/Durable Object for OpenCode). The substitute is specified: tool and capability reuse (§5.1), who may wait and what crosses the wire, never a link (§5.2), the three boundaries (§5.3), the script meanwhile (§5.4).
4. **Cost with recomputable arithmetic from cited pricing with dates: met.** §6; prices dated 2026-12-11 and sourced in §8. Recomputed: 86,400/30 = 2,880; ×2 = 5,760; ×5 = 28,800; +10,207 = 39,007 (0.78% of 5 M); ×105 = 604,800, +10,207 = 615,007 (12.3%); 5,760+1,261 = 7,021 (7.0% of 100k); 200×2,880×30 = 17.28 M, +3.63+0.15 = 21.06 M, (21.06−10)×$0.30 = $3.32; DO 0.128×86,400 = 11,059 GB-s (85% of 13,000), ×30 = 331,776 < 400,000; flag 5,760×30 = 172,800. All correct. Prices confirmed in `cloudflare-docs@production` `workers/platform/pricing.mdx` lines 38-42 (100,000/day free, 10 M + $0.30/M, no duration charge, no subrequest billing) and `partials/durable-objects/durable-objects-pricing.mdx` lines 12-40 (100,000 req/day, 13,000 GB-s/day free; 400,000 GB-s/month + $12.50/M; 128 MB billed while not hibernation-eligible). The one missing figure (PostHog flag allowance) is labelled unknown (U7).
5. **Build plan or "do not build yet": met.** §7: nothing before R-0007 S1, then W1/W2/W3 each with observable criteria, W2's first criterion is the HTTP proof §3 lacks, plus the conditions that would change the plan.

## Adversarial checks

not applicable

## Alignment

Research checks, the substance of this review.

**Claims the recommendation rests on, checked against sources:**

- *Claude Code starts a turn in an idle agent when an MCP task completes* — confirmed. `code.claude.com/docs/en/mcp.md` line 514: "If Claude is idle when the result arrives, Claude starts on it unprompted." Requirements (v2.1.304+, revision 2026-07-28, HTTP/stdio/connector; for `claude -p` with stream-json input, `CLAUDE_AUTO_BACKGROUND_TASKS=1` and input kept open) at lines 540-560; `run.sh` sets exactly these. `pollIntervalMs` clamp 250-30000 (line 704), 128-char `taskId` limit before v2.1.332 (line 709), seven-day tracking limit and "usually picks up ... even in a session that stopped for inactivity" (line 626 and the list after it), cloud slow-down to 30 s after 10 minutes (line 758) — all as reported.
- *In a cloud session `.mcp.json` servers get no tasks; connectors do* — confirmed, line 601: "In cloud sessions, servers from `.mcp.json` or a plugin get no tasks ... Add a remote server as a connector instead." The connector path is correctly marked untested.
- *Plain notifications cause no turn* — supported by the experiment (below) and consistent with docs (lines 363-383: `list_changed` triggers a re-fetch). Labelled [E] with limits.
- *Which revision defines tasks* — confirmed. `modelcontextprotocol@f440e1e` `docs/specification/2026-07-28/changelog.mdx` item 6 moves tasks into the `io.modelcontextprotocol/tasks` extension with `tasks/get` polling; item 4 replaces the GET stream and `resources/subscribe` with `subscriptions/listen`; item 2 removes the `initialize` handshake. `events/overview.mdx` line 254 requires 2026-07-28; SEP-3415 header "Status: Final", overview line 10 "the extension is in Beta".
- *Client matrix* — confirmed by parsing `docs/extensions/client-matrix.mdx`: Claude Code: Tasks yes, no Events; Claude (web): Tasks; Claude Desktop: no Tasks (matches U8); OpenCode: Events [Push], no Tasks; ChatGPT: Events [Webhook]; Docker Agent: Tasks and Events [Push].
- *OpenCode Events* — the core claim is confirmed at `sst/opencode@12e2d54`: `packages/core/src/mcp/client.ts` line 111 "MCP Events (SEP-3415), a beta extension on 2026-07-28", lines 123/174/310 "Experimental ... may change without compatibility guarantees", three missed heartbeats (lines 115-118), push-only check (line 315); `automation/event.ts` prompt marker "External MCP event (untrusted data, not user instructions)". **One sub-claim is wrong** — see Suggestions 1.
- *Events poll mode keeps the server stateless* — confirmed, `events/overview.mdx` line 97 "The server holds no per-client state"; "Background agents that run when no user is present and need to be woken" at lines 111-112.

**Experiment (static reading).** `toy-server.mjs` is dependency-free stdio, never opens the network, logs every message; it answers with a task only if the call's `_meta` client capabilities carry the tasks extension (lines 96-97, 139-143), which makes `TOY-NO-TASKS` a sound discriminator. `run.sh` sends one user message then only holds stdin; it points nowhere near production (grep found no production host). `results.txt` supports the report exactly: task run — `tools/call` answered `working` at 13:37:16, `result success` at 13:37:17, `tasks/get` every 2 s, `completed` at 13:37:36 (20 s), new `init` at 13:37:36 and assistant text with `TOY-ANSWER-7421` at 13:37:39 with no second user message; notify run — five notifications at 13:36:39 after `result` at 13:36:37, followed only by one `tools/list`, no further assistant line; task-cloud run — `TOY-NO-TASKS`. Limits are stated honestly in §3.4 and result.md (stdio only, stream-json without a terminal, cloud variables unset to imitate a terminal, one run each). `node --check` and `bash -n` pass; `scripts/work-check lint` passes (41 tasks ok).

**Labelling.** Unverified items are marked [A]/[U] and collected in §9 (U1-U9); the HTTP task wake, connector behaviour, OpenCode behaviour and the MCP library's task support on Workers are all stated as untested. Nothing undecided is presented as decided.

**Design and the three boundaries.** `wait_for_state` reuses the existing `readState` capability on every `tasks/get`, so authorization is re-run per check with the caller's key (a withdrawn key stops the wait), and take-down is answered exactly as `read_state` would. The `taskId` is a deterministic encoding of artifact ID, `afterSeq` and start time; it carries no authority because every check still needs the key — a forged one yields only what that key may already read. The artifact ID, not the page link, is on the wire. Nothing is added to speck.page. Each check is an ordinary short request (not a held long-poll), so it fits a stateless Worker; the 30 s interval is inside Claude Code's clamp. Free-tier fit is shown above. The report flags the MCP-only wrapper as a new pattern (AP-003) for review rather than hiding it, and proposes the adapter-parity wording rather than editing AGENTS.md. Flag `spectral-wait`, off by default, follows the existing fail-closed pattern.

## Blocking issues

None. The one factual error found (Suggestion 1) is marked [S] but the recommendation does not rest on it: P1: C is set aside because it needs a held stream / Durable Object, a new resource and pattern, for an experimental feature of one harness, all of which remain true.

## Suggestions

1. **Correct "Automations are off unless the configuration sets `automations` to true" (R-0008 §2.3 line 112; result.md line 13 "off by default").** At `12e2d54` the opposite holds: `packages/schema/src/config.ts` lines 59-61 describe `automations` as "Defaults to true; set false to disable", `packages/core/src/automation.ts` line 391 reads `Config.latest(entries, "automations") ?? true`, and `packages/core/src/mcp/connection.ts` line 289 declares `events: true` on connections. Still experimental and unrun, but on by default; the suggested PROP-004 wording is unaffected.
2. The notify run (§3.2) ran with the cloud-session variables left set and non-interactively, so "notifications wake nothing" is shown for that mode only; say so in §3.4 alongside the other limits.
3. `claude/channel` was sent without the channels start-up switch, so its silence says nothing about channels; the report notes the switch in §0 but the table row could say channels were not exercised.
4. Cloudflare now names the paid Workers plan "Standard" (`pricing.mdx` line 39); §6 says "Workers Paid".
5. §6 says the DO "can't hibernate"; the source says duration is billed while it is "unable to hibernate" — true for a held HTTP stream, worth one clause saying why.
