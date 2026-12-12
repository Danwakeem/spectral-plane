---
id: R-0008
task: T-0045
title: Which agent harnesses an MCP server can wake, and how an agent learns of a state change without polling
author: architect
date: 2026-12-11
revision: 1
status: research and design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0008 Waking an agent when a page's state changes

## 0. Summary

You asked whether an agent can learn of an inbox answer without checking every hour, by events from our MCP server, and noted that it is unclear which harnesses support that. This report answers the second question first, because the answer decides the design.

**The short answer.** No harness we use starts a model turn because our server *sends* it a standard MCP notification. But two of them can be woken another way, and one of those ways needs nothing from us that holds a connection open:

1. **Claude Code wakes when a "task" on our server finishes.** An MCP tool may answer "I have started; ask me later" (the MCP tasks extension). Claude Code then asks our server about it every 2 to 30 seconds, by itself, with no model turn and no tokens spent. When our server says "done", an idle agent starts a turn with the result. I ran this here with Claude Code 2.1.345 and a toy server: the agent ended its turn, the toy server reported the task finished 20 seconds later, and a new turn began with nobody typing (§3.1).
2. **OpenCode has automations that an MCP event can trigger,** through a newer MCP extension called Events. This is what PROP-004 was pointing at, and it is real in OpenCode's source code. But it needs our server to hold a stream open, which our API can't do today, and it is marked experimental (§2.3).
3. **Ordinary MCP notifications wake nothing.** I sent Claude Code five of them while it was idle ("a resource changed", "the lists changed", a log message, and Claude's own channel message without its start-up switch). It fetched the tool list again and did nothing else (§3.2).

**What I recommend.** Don't build push. Build **a wait**: one new MCP tool, `wait_for_state`, answered as a task. The harness does the asking, so our API stays as it is: stateless, on the database we have, with no open connections, no outgoing calls and no new secret. It costs nothing new (§6). The delay is 30 seconds at most.

**The catch for cloud sessions.** In a Claude Code cloud session, a server listed in the repository's `.mcp.json`, as ours is, gets no tasks. Tasks there work only for servers added to your claude.ai account as a *connector*. So the cloud needs one step from you, and a key for it (decision P2). I couldn't test that path.

**Meanwhile, and at once after R-0007's task S1:** a small script that waits. An agent starts it in the background; it asks our API every 30 seconds and ends when something changed; the harness then continues the agent. No product code (§5.4).

**What you need to do:** make the three decisions in §1.

**What I could not verify** is listed in §9. The largest gaps: the task wake over HTTP (I tested it over a local pipe), anything about a connector in a cloud session, and OpenCode's behaviour when run (I read its source and didn't run it).

## 1. Founder decisions

Nothing here is decided. Each has a recommendation, and the design in §5 assumes the recommendations.

**Decision P1. How should an agent learn of a change to a page's state?**

| Choice | What it means |
| --- | --- |
| **A. A wait script now, then a wait tool (recommended)** | First a script an agent runs in the background (task W1). Then `wait_for_state` as an MCP task (task W2), so that Claude Code waits with no script and, through a connector, for up to seven days. No new Cloudflare resource, no new charge. |
| B. The wait script only | Task W1 and nothing in the API. Works wherever an agent can run a background command, for as long as its session lives. |
| C. True push for OpenCode | MCP Events with a stream held open by a Durable Object (§5.5). A new Cloudflare resource and a new pattern, for an experimental feature of one harness. I don't recommend it now. |
| D. Nothing | Hourly checks stay (R-0007 decision 7). |

Reply: `P1: A`, `P1: B`, `P1: C` or `P1: D`.

**Decision P2. May our API be added to your claude.ai account as a connector, with a key of its own?**

This is what lets a *cloud* session wait with the tool. You would add the address of our MCP endpoint under claude.ai's connector settings, with a new publishing key entered as a request header. The key is then held by Anthropic for your account, as the key saved in the cloud environment already is. It should be a new key with its own label, so that it can be withdrawn alone.

| Choice | What it means |
| --- | --- |
| **A. Yes, after task W2 has passed in a terminal session (recommended)** | Task W3 then proves it in a cloud session. Until then the cloud uses the script. |
| B. No | Cloud sessions use the script only. A wait ends when the session's machine is reclaimed. |

Reply: `P2: A` or `P2: B`.

**Decision P3. Should our API ever start an agent when none is running?**

Claude Code's cloud scheduled tasks can be started by an HTTP call with a token (§2.2). Our API could make that call when you answer. It is the only way I found to start an agent from nothing. It needs a token of your Anthropic account stored in Cloudflare and the first outgoing call our API would ever make, and anyone with the inbox link could cause sessions that use your subscription.

| Choice | What it means |
| --- | --- |
| **A. Not now (recommended)** | An answer waits for an agent that is waiting or for the next check. |
| B. Design it | A separate design task, with a threat model. |

Reply: `P3: A` or `P3: B`.

## 2. What each harness does

Marks: **[E]** my experiment here (§3). **[V]** read in the vendor's documentation or the MCP specification on 2026-12-11; URLs in §8. **[S]** read in source code, not run. **[M]** the MCP project's own table of clients, not checked further. **[D]** a tool description in this session, not called. **[A]** assumed. **[U]** unknown.

MCP revisions: "old" means 2025-11-25 and earlier, where a client subscribes to a resource with `resources/subscribe`. "New" means 2026-07-28, which removed that call and the standing GET stream, and replaced both with one long request, `subscriptions/listen` [V]. Tasks and Events are extensions to the new revision only [V].

### 2.1 The table (acceptance criterion 1)

| | Claude Code, terminal | Claude Code, cloud session | claude.ai chat and Claude Desktop (connectors) | OpenCode |
| --- | --- | --- | --- | --- |
| "A resource changed" (`notifications/resources/updated`) | Never subscribes; ignores it [E] | Same [E] | Not supported [V] | No handler [S] |
| "The lists changed" (`list_changed`) | Fetches the list again; no turn [E][V] | Same [E] | [U] | Fetches the list again [S] |
| Log messages, progress | A log message does nothing visible [E]. Progress only keeps a running call alive [V] | Same [A] | [U] | [U] |
| Sampling (the server asks the model) | Not offered by the client [E] | Not offered [E] | Not supported [V] | Not found [S] |
| Elicitation (the server asks the person) | Yes, during a call or a task [V][E: offered] | Only in some places [V] | Yes on the new revision [V] | Yes [S] |
| **Tasks** (new revision) | **Yes: a finished task starts a turn in an idle agent** [E][V] | **Only for claude.ai connectors, not for `.mcp.json` servers** [V]; not offered to my toy server [E] | Chats: yes in most new chats [V]. Desktop: the two sources disagree [V][M] | No [M] |
| **Events** (new revision, beta) | No [M] | No [M] | No [M] | **Push mode only, feeding automations; experimental** [S][M] |
| Claude's own channels | Yes, but local servers over stdio only, in research preview [V] | Not available [A] | No | No |
| Transports | stdio, Streamable HTTP, WebSocket, old SSE (deprecated) [V] | The same, through the session's proxy [A] | Streamable HTTP, old SSE [V] | stdio and remote HTTP [S] |
| **Can our MCP server wake an idle agent?** | **Yes, with a task. Verified over stdio; documented for HTTP.** | **Not as we connect today (verified). Documented yes through a connector; untested.** | Documented for chats; untested, and our agents don't run there. | **Not with our API as it is. In source, yes with an Events stream; not run.** |

Two others worth naming, from the MCP project's table only [M]: **ChatGPT** takes Events by webhook (it gives the server an address to call), and **Docker Agent** takes Events by push and supports tasks. I checked neither.

### 2.2 Claude Code

- **Tasks.** "If Claude is idle when the result arrives, Claude starts on it unprompted" [V]. Claude Code follows a task by sending `tasks/get` once per interval; outside the cloud the interval is the server's `pollIntervalMs`, held between 0.25 and 30 seconds [V]. A task on a remote server keeps running after you exit, and resuming the session follows it again [V]. Needs Claude Code 2.1.304 or later and a server on the new revision over HTTP or stdio [V].
- **In the cloud.** "In cloud sessions, servers from `.mcp.json` or a plugin get no tasks ... Add a remote server as a connector instead" [V]. For connectors: "You can leave while a task runs. When it completes or fails, Claude usually picks up the result unprompted, even in a session that stopped for inactivity", with a seven-day limit on following a task, and checks every 30 seconds once a task is ten minutes old [V]. Note the word "usually".
- **A connector may carry a fixed key.** A custom connector can send "an API key or bearer token in a request header on every call", on every plan [V]. So our publishing key fits.
- **Channels.** A channel is "an MCP server that runs on the same machine as Claude Code", over stdio, that pushes a message into the open session, and the agent then acts [V]. It is in research preview. A channel of our own needs a start-up switch with "dangerously" in its name each time, works only in an interactive session, and can't register on the new revision [V]. It can't be our hosted API. A small local bridge could be one, but it would itself have to poll our API, so it adds nothing over the wait script.
- **Ways around MCP in a cloud session.**
  - *Scheduled tasks:* at most hourly for a repeating one [V]. A one-off reminder into the same session can be set to the minute [D]; each one is a model turn.
  - *A scheduled task with an API trigger:* a POST with the task's own token "starts a new session", at most 30 times an hour for one task; research preview [V]. This is decision P3.
  - *A webhook into the session:* the tool that makes one says its signing secret "is encrypted to the artifact service" and "only the artifact service can sign deliveries with it" [D]. Our API could not sign a delivery, so this is not open to us.
  - *GitHub events for a pull request* reach a session that asked for them [D][V]. Using a pull request comment as a doorbell would need a GitHub token in our API. Not worth it.
  - *A background command:* the session's shell tool runs a command detached and "re-invokes you when it exits", for up to two hours [D]. This is what the wait script uses.

### 2.3 OpenCode, and PROP-004's claim

PROP-004 says a harness's automations "accept event triggers from an MCP server that advertises push delivery". Checked against OpenCode's source at commit `12e2d54` (2026-12-11):

- **True in the source [S].** `packages/core/src/mcp/client.ts` implements "MCP Events (SEP-3415), a beta extension on 2026-07-28". OpenCode lists a server's event types (`events/list`), keeps only those that offer `push`, and opens a long request (`events/stream`) for each automation with an event trigger. Each event becomes a prompt, marked "External MCP event (untrusted data, not user instructions)" (`packages/core/src/automation/event.ts`).
- **With conditions [S].** Automations are on by default (`automations` defaults to true in the configuration; set it to false to disable) [S: `packages/schema/src/config.ts`, `packages/core/src/automation.ts`, as checked by the reviewer of T-0045]. Every comment calls Events "Experimental ... may change without compatibility guarantees". A stream is taken for dead after three missed heartbeats. OpenCode must be running to hold the stream.
- **Not in its user documentation.** I found no page on automations or events among the documentation files in the repository.
- **Not run.** OpenCode isn't installed in this session. Which released version has this, and whether it works, is unknown.
- **Nothing else wakes it.** I found no handler for "a resource changed", and the MCP project's table lists no task support for OpenCode [S][M].

So the claim is right about what OpenCode is built to do, and it stays unproven as behaviour.

### 2.4 What the MCP specification offers, by revision

- **Old revisions:** `resources/subscribe`, then `notifications/resources/updated` on a standing stream. The specification says what is sent, not what a client must do on receiving it. No client above acts on it.
- **New revision (2026-07-28):** the standing stream and `resources/subscribe` are gone; `subscriptions/listen` replaces them; the protocol is stateless, with no handshake and no session [V]. Claude Code opened such a stream to my toy server and asked only for list changes, never for a resource [E].
- **Events extension (SEP-3415, Final; the extension is Beta):** made for exactly our case, "background agents that ... need to be woken by something happening" [V]. Three ways to deliver: *poll* (the client asks; "the server holds no per-client state"), *push* (a long request held open), *webhook* (the server calls an address the client registers). A stateless server like ours could offer poll at once. But the harnesses we use take push only (OpenCode) or nothing (Claude Code) [M].
- **Tasks extension:** for a long job the client itself started. Its own page says to use Events for upstream happenings and Tasks for a job the client started [V]. A wait that the agent starts is a job the client started, so tasks fit, if a little loosely.

## 3. The experiment

`experiments/T-0045/`: a toy MCP server written by hand over stdio (`toy-server.mjs`), a driver (`run.sh`), and what happened (`results.txt`). The driver starts Claude Code 2.1.345 without a terminal, with only the toy server, sends one message, keeps the input open and sends nothing more. A turn that begins after the first one ended is a wake. Three runs, one each, with the small model. No request left this machine except Claude Code's own to its model.

### 3.1 A finished task wakes an idle agent

New revision. The cloud-session markers were removed from the child's environment, so that it behaved as a terminal session would.

- 13:37:16: the agent calls `wait_for_answer`. The server answers with a task. Claude Code tells the model the call "started server-side task toy-1 ... you'll receive a notification with the result when it completes".
- 13:37:17: the agent says WAITING and its turn ends.
- 13:37:16 to 13:37:36: Claude Code sends `tasks/get` every 2 seconds, as the server asked. No model output.
- 13:37:36: the server answers `completed`. A new turn starts by itself, and at 13:37:39 the agent reports the result text.

### 3.2 Notifications wake nothing

Old revision (2025-11-25), the environment left as it is. Five seconds after the turn ended the server sent five notifications. Claude Code had never sent `resources/subscribe`. Its only reaction was one `tools/list`. No turn began in the 35 seconds the input stayed open.

### 3.3 In a cloud session, a `.mcp.json`-style server is offered no tasks

The same as 3.1 with the environment untouched. Claude Code used the new revision but its `tools/call` did not offer the tasks extension, so the server answered plainly. This matches the documentation in §2.2.

**Confirmed live (T-0053, 2026-12-12).** The same happened over HTTP: a Claude Code cloud session, with our server from `.mcp.json`, called `wait_for_state` and got the plain read at once. Claude Code's documentation ("MCP tasks in cloud sessions and claude.ai chats": "In cloud sessions, servers from `.mcp.json` or a plugin get no tasks") names this case; nothing in the server's task form is at fault. That documentation also fixes the form Claude Code follows over HTTP: revision 2026-07-28, the extension in each request's `_meta` `clientCapabilities`, a `tools/call` answer with `resultType: "task"`, then `tasks/get` only (`tasks/result` and `tasks/list` are not used), which is what `wait_for_state` does. The 2025-11-25 `params.task` form is not used by Claude Code. Waking a cloud session therefore needs the connector (task W3). `wait_for_state` now says what a client offered when it gets a plain read (field `waiting`).

### 3.4 What the experiment doesn't show

- It used stdio, not HTTP. Our API is HTTP.
- It used Claude Code's streaming mode without a terminal, not the interactive screen.
- "As a terminal session" was imitated inside a cloud container by removing five environment variables. A real terminal on your machine wasn't used.
- One run each. A silence of 35 seconds isn't proof that nothing would ever happen.

## 4. What follows for us

- **Holding a connection buys us nothing today.** The only harness that would use one is OpenCode, experimentally.
- **A wait fits what we have.** Each check by the harness is an ordinary request with the key. It is answered from the database and then forgotten.
- **It is not push.** The longest delay is one interval, 30 seconds. Nothing is sent to an agent that isn't waiting. For one person and one inbox that is the right size.
- **Nothing wakes an agent that isn't there.** Only decision P3 would, and it brings a secret and an outgoing call.

## 5. The design (assumes P1: A, P2: A, P3: A)

### 5.1 One tool: `wait_for_state`

It builds on R-0007 §4: slots, the page's change counter, and `readState` with `afterSeq`. It can't be built before R-0007's task S1.

| | |
| --- | --- |
| MCP tool | `wait_for_state` |
| Input | `{"artifactId", "afterSeq"}`: the page and the last change number the agent has seen |
| If something has changed already | An ordinary result at once: exactly what `read_state` returns |
| If nothing has changed and the caller follows tasks | A task: `status: "working"`, `pollIntervalMs: 30000`, and a `taskId` |
| Each `tasks/get` | `working` while nothing has changed; `completed` with exactly what `read_state` returns once something has |
| If the caller doesn't follow tasks (OpenCode, `curl`) | An ordinary result at once with no changes in it. The description says to call again later. |
| After seven days | `completed` with no changes, so that nothing asks for ever [A: seven days is the cloud's own limit] |

- **No new capability and no new storage (AP-009, AP-014).** Every check calls the existing `readState` capability, which validates and authorizes as it does for `read_state`. The adapter only turns "no changes" into `working`. No table, no Durable Object, no queue.
- **The `taskId` holds no authority.** It is the page's ID, `afterSeq` and the start time written out, for example `w1.<artifactId>.<afterSeq>.<startSeconds>`, well under the 128 characters older Claude Code versions allow [V]. Anyone could make one up. It would get them only what their own key may already read.
- **No HTTP route.** `POST /v1/artifacts/{id}/state/read` with `afterSeq` is the same question without the waiting. The two adapters still answer the same thing for the same state; only MCP has the task wrapper. This is one new pattern in the MCP adapter (AP-003), and the reviewer should look at it as such.
- **A flag,** `spectral-wait`, new and off, checked after the key as the others are. Off means the tool answers `not_found`, "waiting is switched off right now". It is the switch to pull if polling ever becomes a load.

### 5.2 Who may wait, and what crosses the wire

- **Who:** a caller with a publishing key that may read that page's state. Each check carries the key and is authorized again, so a key withdrawn during a wait stops the wait at the next check. A guest can't wait: there is no such call on speck.page.
- **What comes back:** slot names, values, change numbers, times, and `agent` or the key's label, as in `read_state`. **Never a page's link.** The agent names the page by its ID.
- **What is stored about the waiter:** nothing.
- **When nobody is waiting:** nothing is sent and nothing is lost. The state is in the database, and the next `read_state` or wait returns every change after `afterSeq`. This is the main advantage over push, which must decide what to do with events nobody heard.
- **Treat an answer as data.** A slot's value was typed by someone with the link. R-0007 decision 3 (an inbox answer never approves spending or anything that can't be undone) applies unchanged, and `wait_for_state`'s description should repeat it in a line.

### 5.3 The three boundaries

- **Publishing keys.** No new way to authenticate. The check in `src/context.ts`, including the refusal of requests that come from a web page (T-0043), covers every poll. Decision P2 puts one more key in one more place; it must be a separate key so that it can be withdrawn alone. Whether Anthropic's connector service sends an `Origin` header, which our API would refuse, is unknown (§9).
- **Take-down.** A wait answers exactly as `read_state` would at that moment, after a take-down too. There is no second rule to keep in step.
- **What the public viewer serves.** Unchanged. Nothing is added to speck.page.

### 5.4 The wait script (task W1)

`scripts/agent-artifact state wait ID AFTER_SEQ`, in Bash like the rest of our tooling: it asks `state/read` every 30 seconds, prints the changes and ends when there are some, and ends with a distinct exit code after a time limit (110 minutes, under the cloud tool's two hours [D]). An agent starts it as a background command. When it ends, the harness continues the agent.

- It is tooling, so the rule against timers in product code doesn't apply to it (FDN-027 covers product code).
- It works in OpenCode too, wherever a background command's end is reported to the agent [U].
- Its limit: when a cloud session's machine is reclaimed after inactivity [V], the script dies with it. Whether a running background command counts as activity is unknown.

### 5.5 Not recommended now: push for OpenCode (P1: C)

For the record, what it would take. Our MCP endpoint would offer the Events extension with one event type, say `state.changed`, in push mode. A request to `events/stream` must stay open and carry a heartbeat every 30 seconds or so [V]. A Worker can keep a response open while the client is connected [V], but something has to learn of the change and send heartbeats without a timer in product code. On Cloudflare that is a Durable Object with alarms, told of each change by the capability. It is a new resource, which needs your confirmation (AP-025) and OpenTofu (FDN-018), and a new pattern (AP-003). It would be for one harness's experimental feature. If OpenCode later takes Events by *poll*, our stateless API could offer that with no Durable Object, and this choice becomes cheap.

## 6. Cost (acceptance criterion 4)

**Prices and limits [V, read on 2026-12-11 in Cloudflare's documentation source, §8]:**

- Workers Free: 100,000 requests a day. Duration isn't charged. "Cloudflare does not bill for subrequests you make from your Worker."
- Workers Paid: $5 a month with 10 million requests, then $0.30 a million.
- D1 on Workers Free: 5 million rows read a day (as cited in R-0007 §8).
- Durable Objects on Workers Free (SQLite storage only): 100,000 requests a day and 13,000 GB-s of duration a day. Paid: 400,000 GB-s a month, then $12.50 a million GB-s. An object is billed for 128 MB while it is active and can't hibernate.

**Assumptions [A]:**

- Two waits are open around the clock: one terminal session and one cloud session. This is the most a single founder's agents would hold.
- A check that finds no change reads 5 rows (the key, the page and its counter). The build task measures this (W2, criterion 5). The worst case is R-0007's 105 rows for a full state read.
- The wait script asks at the same interval, so the same figures cover it.

| Meter | Added by waiting | Now, with R-0007 (its §8) | Total | Free allowance |
| --- | --- | --- | --- | --- |
| Checks a day for one wait | 86,400 s ÷ 30 s = **2,880** | | | |
| Worker requests | 2 × 2,880 = **5,760/day** | 1,261/day | 7,021/day | 100,000/day (7.0%) |
| D1 rows read | 5,760 × 5 = **28,800/day** | 10,207/day | 39,007/day | 5 million/day (0.8%) |
| D1 rows read, worst case | 5,760 × 105 = 604,800/day | 10,207/day | 615,007/day | 5 million/day (12.3%) |
| D1 rows written | **0** | 292/day | 292/day | 100,000/day |
| Storage | **0** | | | |

**Total: $0.85 a month, the domain, as now.** Nothing new is billable, and no new Cloudflare resource is made.

- **Misuse.** A check needs a publishing key, so a stranger can't cause any. A forgotten wait costs 2,880 requests a day until its seventh day.
- **One unknown in this arithmetic:** each check also asks for the `spectral-wait` flag. Flag answers are cached for 30 seconds, about one interval, so most checks may ask PostHog again: up to 5,760 × 30 = 172,800 flag requests a month. I didn't read PostHog's current free allowance in this session. Task W2 states the number and either stays inside it or caches the flag longer for this tool.
- **At 100 times this use** (200 waits): 200 × 2,880 = 576,000 requests a day, or 17.28 million a month. With R-0005's 3.63 million and R-0007's 0.15 million that is 21.06 million; less the 10 million included, 11.06 million × $0.30 = **$3.32 a month** on top of the $5 plan R-0005 already needs at that size. At that point a held connection becomes worth designing.

**For comparison, push with a Durable Object (§5.5):** one object holding the streams is active all day: 0.128 GB × 86,400 s = 11,059 GB-s a day, which is 85% of the free 13,000. Heartbeat alarms add 2,880 requests a day for each stream. It would fit the free plan with little room. On the free plan the object stops when the allowance is used; nothing is charged. On the paid plan, 11,059 × 30 = 331,776 GB-s a month is inside the 400,000 included.

**For comparison, starting a cloud session from our API (P3):** no Cloudflare charge. Each start uses your Claude subscription as a session does; how much is unknown.

## 7. Build plan (acceptance criterion 5)

**Build nothing before R-0007's task S1** (slots for agents): a wait has nothing to wait on until then. After it:

**The order is S1 → W1 → W2 → W3.** W1 can be part of R-0007's task S3 (the inbox used for real). W2 can be built beside S2. W3 needs decision P2.

### Task W1: the wait script

`risk: standard`. Tooling, in Bash. Depends on S1.

Criteria:

1. In a terminal session, an agent starts `scripts/agent-artifact state wait ID SEQ` in the background and ends its turn. A slot changed from elsewhere makes the agent continue within a minute and report the change, with nobody typing.
2. The same in a cloud session.
3. With nothing changed, it ends at its time limit with a distinct exit code and prints nothing that looks like a change. With no key, it fails with one clear line.
4. The result says how long a cloud session with only this script running stayed alive (the unknown in §5.4).

### Task W2: `wait_for_state`

`risk: standard`. Flag: `spectral-wait`, new, off. Depends on S1.

Criteria:

1. In a Claude Code terminal session connected to our API over HTTP, an agent calls `wait_for_state` and ends its turn. A change made from elsewhere starts a new turn within a minute that reports it. This is the proof over HTTP that §3 doesn't give.
2. A caller that doesn't offer tasks gets an ordinary answer at once, equal to `read_state`'s.
3. A check with no key, a withdrawn key, or the `e2e` key on another key's page is refused exactly as `read_state` is. With the flag off, the tool says it is switched off.
4. `scripts/smoke` gains one step: call the tool offering tasks, get `working`, change a slot, get `completed` with that change.
5. The result states the rows read and the PostHog requests made by one check that finds no change.

If our MCP library can't answer a tool call with a task on the Workers runtime, the task stops and reports. That is the main technical risk, and the first hour of the task settles it. The library we already use (`@modelcontextprotocol/server` 2.4.0) contains the new revision and the task messages [S]; I didn't try it.

### Task W3: waiting in a cloud session, through a connector

`risk: boundary` (a publishing key in a new place). No product code. Depends on W2 and on decision P2.

- You create a key with its own label and add our MCP address as a custom connector with that key as a request header.

Criteria:

1. In a cloud session, the executive calls the connector's `wait_for_state` and stops. You answer on the inbox page from your phone. The session continues without a message from you.
2. The same after the session has been idle for 30 minutes or more.
3. If the connector's requests are refused by our API (for example because they carry an `Origin` header), the result says so and nothing is loosened without a decision.
4. The handoff names the connector's key label and how to withdraw it.

**Not planned:** Events push for OpenCode (§5.5), starting sessions from our API (P3), a local channel bridge, browser notifications (R-0007 decision 8).

**What would change this plan:**

- OpenCode releases Events by poll, or documents automations as stable: offer Events from our API (cheap for poll, §5.5 for push).
- Claude Code adds Events: prefer Events over the task wrapper, since Events are made for this.
- W2's criterion 1 fails over HTTP: stay with the script (P1: B).

## 8. Sources

All read on 2026-12-11.

- Claude Code documentation: https://code.claude.com/docs/en/mcp (client runtimes, dynamic tool updates, channels, MCP tasks and "MCP tasks for server authors", connectors), https://code.claude.com/docs/en/channels, https://code.claude.com/docs/en/channels-reference, https://code.claude.com/docs/en/routines (cloud scheduled tasks, the API trigger, limits), https://code.claude.com/docs/en/scheduled-tasks (minimum intervals), https://code.claude.com/docs/en/claude-code-on-the-web (inactivity, auto-fix).
- Claude connectors: https://claude.com/docs/connectors/building ("Claude doesn't yet support ... Resource subscriptions, Sampling"), https://claude.com/docs/connectors/building/authentication (`static_headers`).
- MCP specification, repository https://github.com/modelcontextprotocol/modelcontextprotocol at commit `f440e1e` (2026-12-10): `docs/specification/2026-07-28/changelog.mdx`, `docs/specification/2026-07-28/server/resources.mdx`, `docs/extensions/events/overview.mdx`, `seps/3415-events-extension.md`, `docs/extensions/client-matrix.mdx`. The site modelcontextprotocol.io itself couldn't be reached from this session.
- OpenCode source, https://github.com/sst/opencode at commit `12e2d54` (2026-12-11): `packages/core/src/mcp/client.ts`, `packages/core/src/mcp/event-stream.ts`, `packages/core/src/automation.ts`, `packages/core/src/automation/event.ts`, `packages/core/src/tool/plugin/mcp-events.ts`. opencode.ai couldn't be reached.
- Cloudflare documentation source, https://github.com/cloudflare/cloudflare-docs, branch `production`: `src/content/docs/workers/platform/pricing.mdx`, `src/content/docs/workers/platform/limits.mdx`, `src/content/partials/durable-objects/durable-objects-pricing.mdx`, `src/content/partials/durable-objects/do-plans-note.mdx`. These are the sources of the pages under https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/durable-objects/platform/pricing/, which couldn't be reached directly.
- This session's tool descriptions [D]: the tools that make a webhook for the session, create and fire scheduled tasks, send a later message, subscribe to pull request activity, and run a background command. I called none of the first four kinds.

## 9. What I could not verify

| # | Unknown | How it gets settled |
| --- | --- | --- |
| U1 | Does a finished task wake Claude Code when the server is reached over HTTP with a key header, in the interactive terminal? | W2, criterion 1. One changelog line says a session moved to the background can't follow a task whose server "sets headers"; W2 should try that case too. |
| U2 | Does a connector's task wake a cloud session, also one stopped for inactivity? The documentation says "usually". | W3, criteria 1 and 2. |
| U3 | Do Anthropic's connector requests pass our API's checks (no `Origin` or `Sec-Fetch-Site` header, an accepted `User-Agent`)? | W3, criterion 3. |
| U4 | Can our MCP library answer a tool call with a task on Workers, statelessly? | The first hour of W2. |
| U5 | Does OpenCode, as released and run, start an automation from an MCP event? Which version? | Only if P1: C. Run OpenCode against a toy server like the one here. |
| U6 | Does a background command keep a cloud session's machine alive, and for how long? | W1, criterion 4. |
| U7 | PostHog's free allowance for flag requests. | W2, criterion 5. |
| U8 | Claude Desktop and tasks: Claude Code's documentation says local desktop sessions can have them; the MCP project's table lists none. | Not needed for our agents. |
| U9 | Whether an API trigger can continue an existing session instead of starting a new one. | Only if P3: B. |

## 10. Method

- **Read in the repository:** `AGENTS.md`, the contract, R-0007 §0, §4, §7, §8 and §11 to §13, `workers/api/README.md` (the MCP parts), `workers/api/src/mcp.ts` (which library and how it is called), the list of migrations.
- **Read on the web:** the pages in §8. Three hosts refused this session: modelcontextprotocol.io, opencode.ai and developers.cloudflare.com. For each I read the project's own repository on GitHub instead.
- **Experiment:** §3. Three runs of the local `claude` program against the toy server, three short model turns in all on the signed-in account. No cloud resource, no request to our production API or to speck.page.
- **Not read:** the AP records in Notion (the wordings used are those in `AGENTS.md` and the contract), PROP-004 itself (its claim is as quoted in the task), the full Events specification in its own repository (I read the proposal it came from and the overview).
- **Not done:** no product code, no change to governance files, no spending.
