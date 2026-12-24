---
task: T-0263
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: a4502c1d62256ba4b840b8d066a049b68a1b0c24
verdict: pass
---

# T-0263 verification

## Blocking findings

None. No acceptance criterion failed in use, no existing behaviour broke, and the three boundaries hold.

## Suggestions (none needs another round)

1. **Three broken versions of the code pass the repository's tests.** The code itself is right; my own scratch tests, or reading, show it. The tests worth adding:
   - *Client frames.* The test sends only the SDK's own `rpc` and `cf_agent_state` frames. The SDK takes those before our `onMessage`, so an `onMessage` that starts a turn from a plain JSON frame still passes. So does a build that accepts state from clients (the test never looks at the state). Making `turn` and `clear` callable does fail the test. Send one plain frame, and check the object's state.
   - *The write's own privacy condition.* Removing `onlyPrivate: true` from the turn passes every test. The store's condition is tested directly, but not that the turn asks for it. It covers the moment between the last check and the write.
   - Removing `space: "personal"` also passes, but changes nothing today: the assistant has no credential, so no default space applies.
2. **"Client frames do nothing" is not quite exact.** The SDK answers some with a fixed error ("Method turn is not callable", "Connection is readonly") without asking about the session again. They hold no chat text or account id. The README could say so.
3. **A delete can leave words behind in a narrow race.** `deleteMyChat` clears the object, then removes the row. A message sent between the two passes the "chat is open" check and is stored in an object nobody lists any more. No page is made if the model answers after the row is gone. Clearing once more after the row is removed closes it. Found by reading, not reproduced.
4. **Before the assistant opens to others:** an account counts as empty, and can be absorbed into another, without looking at `agent_chats`, so its chats and their words would be orphaned. The house account is never absorbed, so this cannot happen today. There is no account deletion today; when there is, it must clear the chats' objects.
5. A reported neuron figure that is positive but too small is believed. That is the one guess that leans open (see below).
6. A chat's title is the person's own first 60 characters with markup kept as text. B5 must show it as text; control and direction characters are not removed.
7. The SDK names its trace spans with the object's name, which holds the account id. Traces are not on in our config; remember this if they are ever turned on.

## What I checked

**Who may use it.** The check is in the capability (`assistantPerson`), called by all six. `house` comes from the session's account holding the GitHub identity `HOUSE_GITHUB_ID`, an existing setting that already decides who the operator is; it is not a new flag. `house`, `session` or `accountId` in the body, a query or a header changed nothing. An ordinary account got 403 on every route with no row, no object and no call. A held session is refused.

**Whose chat.** With a second account made operator, read, connect, send and delete answered 404 and the list was empty. Ids with `:`, `/`, `..`, another case, encoded characters, unicode or 5,000 characters reached nothing. `/agents/…` is 404 on both hosts. The object gets a request our code writes: `x-partykit-room`, `x-cf-agents-subagent-url`, `x-agents-lifecycle-props`, a false `x-chat-session` and a `capnweb` protocol from a client did not arrive. The socket carried only the real session's hash.

**The socket.** `Origin` is compared exactly; http, another port, a trailing slash, upper case, prefix, suffix, `null`, empty and missing were refused. I read the SDK's message path and sent 30 JSON frames (state, 17 method calls, chat, event log, MCP, and shapes it does not know), plus text and binary. The whole of the object's tables and its state were identical before and after, no alarm was set, and no model was called. After a real eviction, a socket whose session had ended was closed with nothing sent, and the other kept hearing. No session or form token is in the object's storage. Sign-out, suspension, hold and expiry close sockets (existing tests), and so does losing the operator identity (mine). An expired session's idle socket closes at the next message, not at the moment of expiry.

**Never public.** `restricted` is a literal, and it holds with new pages set to public. The principal has no house flag, session or credential. I read every use of `via`, `label` and `house`: `assistant` falls in no person, founder, `e2e` or house branch, and the ordinary account limits apply. Made public, granted or invited during the model call: nothing changed, and the store's write refused as well. The page changed is always the one in the chat's own record; words and an answer naming another page left that page alone.

**Model output.** `<script>`, `"><img onerror=`, markdown, a nested object for a string, `__proto__`, `constructor`, a 9,000-character title, and template names such as `__proto__` and `toString` were escaped or refused. Extra `visibility` and `artifactId` fields did nothing. `javascript:`, `data:`, `//host` and user-info links were refused; a `mailto:` with a hidden `bcc` and a lookalike host were dropped. Replies are our words. A template name in a reply is ours, and a past date in one has already been checked as a date.

**Caps.** Two sends at once: one ran, one got 409. Eight chats at once stayed within 400 neurons, with one row for each call. A failure midway stayed counted and the chat worked afterwards. 50 chats is judged in the insert. A chat keeps 200 messages of at most 2,000 characters from the person, so refused messages cannot grow it without end.

**Logs.** Only numbers and closed words are printed. The SDK's events are switched off in the class; the ones a plain agent sends (connect, disconnect, call names) hold no message text. Its `console` calls go through our guard, which prints nothing it does not know.

**Rules and config.** No timer or effect in our code, no Wrangler config change, no new class. The lockfile only adds packages and moves some out of `dev`; no version changed and the licences are as stated. One new package has an install script, `core-js-pure`, which `result.md` does not mention: it prints a message and fetches nothing. **Nothing in this build needed the AI SDK**; the executive should tell the founder that FDN-112 is half used.

**Changed assertions.** Each is the narrowest change: one more migration name, and one more allowed file in each of two source checks, which still name every other file. `path` left external affects the test bundle only; the real dry-run bundle imports it as a built-in. The smoke steps ask with no session, so they call no model.

## If the real model answers differently

| Shape | Result |
| --- | --- |
| No figure, text, zero, negative | closed: the worst case stays counted |
| Figure above the worst case | closed: worst case stays, marked `over` |
| Positive but too small a figure | **leans open**: it is recorded as given. The free plan still refuses past 10,000 neurons with no charge, and checklist step 4 catches it |
| `null`, empty, plain text, `response` as an object, a `result` wrapper, content in parts | closed: one repair call, both counted, nothing published |
| The call throws | closed: counted, nothing published, its words not shown |

No shape publishes data the template did not accept.

**The founder's checklist** is right, safe and doable from the browser console: the session route gives the form token, the calls are the app's own, and they can make only a private page. If `chat` comes back undefined, the account is not the operator's or the session is held.

## Runs (scratch clone, all exit 0 unless said)

| Check | Result |
| --- | --- |
| `npm ci`, `build:app`, `check`, `lint:react` | pass |
| workers / view / smoke projects | 2036 / 517 / 55 passed |
| `scripts/deploy-guard`; its test | ok; 723 passed |
| browser `log-guard` | 1 passed |
| My attack tests | 13 passed |
| `wrangler deploy --dry-run` | 4,860 KiB, 967 KiB gzipped; `main` before this is 2,393 and 490. The documented limit is 64 MiB uncompressed, with no compressed limit (read 2026-12-24) |
| `wrangler check startup`, local | 97 ms active; the limit is 1 s |

Mutations: dropping the house check, naming the object by the client's id alone, a chat row not tied to its account, no visibility, no reservation on a change, no check before a send, and callable methods **each failed** the repository's tests. Plain client frames, client state, `onlyPrivate` and `space` **survived** (suggestion 1).

## Not checked

The real model's answers, neurons and `-external` name; CPU time on Workers Free; a browser's socket under the app's `connect-src`; the smoke against production. No model, Cloudflare API or deploy was used.
