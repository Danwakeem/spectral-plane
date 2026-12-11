---
id: R-0007
task: T-0042
title: Shared state for a page, for the founder action inbox and the wish list
author: architect
date: 2026-12-11
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-002, AP-003, AP-007, AP-009, AP-014, AP-017, AP-020, AP-025]
---

# R-0007 Shared state for a page: the action inbox and the wish list

## 0. Summary

Today a published page is the same for everyone and remembers nothing. A guest can't mark a gift as taken, and you can't answer a question on a page. This design lets a page keep a few small values that the people who open it, and our agents, can read and change. One mechanism serves both uses (FDN-030):

1. **The action inbox.** The executive puts a question on your inbox page. You open your bookmark, tap an answer, and the executive sees it the next time it looks.
2. **The wish list.** A guest taps "I'm getting this". The next guest sees that it is taken. Two guests can't both take the same gift.

**How it works, in one paragraph.** An agent with a publishing key creates named **slots** on a page, such as `answer.a-012` or `gift.3`. Anyone who has the page's link can read the slots and change the value in a slot. Nobody without a key can create a slot, so a page that has none accepts nothing. The page reaches its slots at one new address on speck.page, `/s/<its link id>`. Values live in our existing database. No new service is needed.

**What it costs.** Nothing new: about **$0.85 a month**, as now (§8). On the free plan, misuse can stop the site until midnight UTC but can't create a bill.

**The main new risks.**

- **Pages may now call one address.** Until now a page could call nothing. This is the first loosening of the page's isolation, and it is one line of one header (§5). A local browser check confirmed that it opens what we want and nothing else.
- **The inbox carries your decisions, and it has no sign-in.** Anyone who gets the inbox link can read the questions and answer as you. I recommend starting that way, with one rule: an inbox answer never approves spending or anything that can't be undone (decisions 2 and 3).
- **A page that shows state carelessly can be defaced.** If a page inserts a guest's text as HTML, that text can run as script for the next guest. It gains nothing on our platform, but it could mislead guests (§6).

**About hiding from the list's owner.** We can't truly hide what guests marked from someone who has the same link. The page can hide it unless the visitor says they are a guest. That is a spoiler guard, not a secret (decision 6).

**Leaving Notion.** All three moves can start without any shared-state code. The handoff can move first, and soon. The executive's view was mostly right, with three corrections (§10): a cloud session can't even reach our API today, the command it would use can't work there as written, and nobody needs to hold the handoff's link.

**What you need to do:** make the decisions in §1. Decision 9 includes a small step from you (creating a key for cloud sessions).

**The plan** is one tooling task for the handoff, then three small build tasks (§11). The inbox works after the third.

## 1. Founder decisions

Nothing here is decided. Each has a recommendation, and the design below assumes the recommendations.

**Decision 1. How does a page reach its state?**

| Choice | What it means |
| --- | --- |
| **A. Pages may call one address on speck.page (recommended)** | We change one line of the page's security header, so that a page can call `https://speck.page/s/…` and nothing else. Small, and checked in a real browser (§5). |
| B. We wrap every page in a frame of ours | The page asks our frame for its state. Stronger, and it is the road to sign-in and notifications. But it changes what every link serves and ends "pages are served byte for byte" (R-0003 decision 7). Much more work. |
| C. Not now | No inbox and no wish list state. |

Reply: `D1: A`, `D1: B` or `D1: C`.

**Decision 2. Who may change a page's state?**

| Choice | Who can read | Who can answer or mark |
| --- | --- | --- |
| **A. Anyone with the link, in slots an agent created (recommended)** | Anyone with the link, and our agents. | Anyone with the link, and our agents. |
| B. A second secret in your bookmark | Anyone with the link. | Only someone whose bookmark also holds an "answer key". One more task. It protects against a leaked link only if the answer key didn't leak with it, and both sit in the same bookmark. |
| C. Sign-in, pulled forward from increment 3 | Only you, signed in. | Only you. A new design, a domain for sign-in cookies (R-0003 §1.5), and weeks rather than days. |

- **For the wish list,** A is the only one that fits: guests have no accounts.
- **For the inbox,** A means: **whoever has the inbox link can read every open question and answer as you.** The link is shown once, to the executive that publishes the page, and it goes into your bookmark. It is 26 random characters and can't be guessed. It could leak from your browser history, a screenshot of the address bar, or a shared screen.
- I don't recommend B: it adds work and little safety for one user.

Reply: `D2: A`, `D2: B` or `D2: C`.

**Decision 3. What may an inbox answer approve?** This matters only with decision 2, A or B.

- **Recommended:** an inbox answer chooses between the options the executive offered. It never approves a charge, a new cloud resource, a deletion, a change of repository visibility or anything else AP-025 reserves. For those, the executive still asks you in a session. A free-text note is read as information, never as an order.
- **Alternative:** treat inbox answers like your words in a session. Then a leaked link can spend money in your name. I advise against it until there is sign-in.
- This rule belongs in the executive's instructions, which are governance files. The exact proposal is in the result.

Reply: `D3: yes` or `D3: full authority`.

**Decision 4. Do we keep a history of changes?**

- **Recommended:** keep the last 1,000 changes of each page, with the time and whether an agent or a guest made each. Then a wrong or hostile change can be seen and put right by an agent. Guests see only current values.
- **Alternative:** keep only current values. A little simpler, but an overwritten answer is gone.

Reply: `D4: yes` or `D4: no`.

**Decision 5. The limits.** These numbers are my assumptions, sized for one user.

- At most **100 slots** a page, each value at most **2,048 bytes**, a slot name at most 64 characters.
- At most **200 guest changes a page a day**. Agents with a key aren't limited.
- **Recommended:** accept them. They are constants and easy to raise.

Reply: `D5: yes`, or the numbers you prefer.

**Decision 6. Hiding what's taken from the wish list's owner.**

- **Recommended:** the page asks "Are you a guest?" and shows what is taken only after "yes". The owner isn't shown it by accident. An owner who wants to look, can. We say so on the page.
- **Alternative:** wait for sign-in, which could really tell the owner from a guest. That is increment 3 or later.

Reply: `D6: spoiler guard` or `D6: wait`.

**Decision 7. How does the agent learn of your answer?**

- **Recommended:** it reads the inbox when a session starts, when you say "check the inbox", and once an hour through a scheduled task in a cloud session. No new code beyond reading state.
- **Later, if an hour is too slow:** push delivery (§7). It needs a part of our API that stays connected, which is a new pattern and its own design.

Reply: `D7: hourly` or `D7: design push next`.

**Decision 8. Browser notifications.**

- **Recommended:** not now. A published page can't show them. They need a page of our own outside the sandbox, a background script, stored subscriptions and a sending key (§7). That is not nearly free.

Reply: `D8: not now` or `D8: design them`.

**Decision 9. A publishing key for cloud sessions.** A Claude Code cloud session has no key and can't reach our API at all (§10).

- **Recommended:** yes. You create a key labelled `agent:claude-cloud` and add its fingerprint to Cloudflare, as for the other keys (`infra/MANUAL.md`). Then you save the key in the "Spectral Plane" cloud environment, under Network secrets, for the host `spectral-api.spectral-plane.workers.dev`. The session never sees the key: the environment adds it to requests to that host. It costs nothing.
- **Know this:** every session in that environment can then publish, update and take down pages. That is the same power our local executive has (R-0005 decision 1).
- **If no:** the handoff and the inbox work only from your own machine.

Reply: `D9: yes` or `D9: no`.

**Decision 10. Move the executive handoff to a speck page now?**

- **Recommended:** yes, as soon as decision 9 is done and task H (§11) is merged. Keep the Notion page, frozen, for two weeks as a fallback.
- **Where the page's ID is kept:** I recommend a setting of the environment (and a file on your machine), not this public repository. The ID is useless without a key, but with a stolen key it is all a thief needs to read or rewrite the handoff (R-0005 §9).
- **Know this:** the handoff then sits on Cloudflare instead of Notion, readable by any of our keys that has its ID, and by anyone who has its link. Nobody needs to keep that link (§10.1).

Reply: `D10: yes`, `D10: yes, ID in the repo` or `D10: wait`.

**Decision 11. When do the executive log and the principles move?**

- **Recommended:** the log after the handoff has worked for two weeks and an export of the log exists. The principles (AP records) last, and only after a page can be locked so that only your key can change it. Today any of our keys can update any page.
- **Alternative:** move everything now and rely on the rule "agents don't modify AP records", as we do in Notion.

Reply: `D11: staged` or `D11: all now`.

## 2. What this builds on

**Labels.** **[V]** verified: the source was read on 2026-12-11, or the named repository file was read. **[M]** shown by the local browser check in `experiments/T-0042/` (§13). **[I]** inferred. **[A]** assumed. **[R]** recommended. Everything that isn't labelled is the proposed design.

**Already in place [V: `workers/api/README.md`, `workers/view/README.md`, `workers/api/migrations/`]:**

- A page has one ID that never changes, through updates, restores and take-downs. State belongs to that ID (R-0005 §11).
- A guest reaches a page only by its link, 130 random bits. The database keeps only the link's hash. Holding the link is the whole authorization.
- Taking a page down sets `links.revoked_at`. The viewer then answers exactly as for a link that never existed.
- The viewer has no storage. It asks the API through two private calls (`resolve`, `resolveImage`).
- A page runs in a sandbox with no origin of its own and may call nothing: `connect-src 'none'` (R-0003 §1.5).
- No cookie exists on any of our hosts, and the API sends no cross-origin permission.

**What changes in earlier documents:**

| Document | Now |
| --- | --- |
| R-0003 §1.1: the viewer answers only `GET` and `HEAD` | Adds `GET` and `POST /s/<linkId>`. |
| R-0003 §1.1: "A viewer bug cannot write … storage" | It can ask the API to change the value of an existing slot, through the capability, and nothing else. |
| R-0003 §1.5, G2 and G3 | Changed as §5 says. G1 and G4 are unchanged. |
| R-0003 §1.5: "revisit before living artifacts with shared state" | This report is that revisit. N1 to N4 stay accepted. |
| `workers/view/README.md`: "None of these carries `Access-Control-*`" | `/s/` responses carry `Access-Control-Allow-Origin: *`. No other response does. |
| R-0005 §6.4: erasing a page for good | Deleting the page's row also deletes its state. The procedure gains one line saying so. |

## 3. What a person does and sees

Capabilities are in `packages/core/src/capabilities.ts` and are the only place that validates and authorizes (AP-009). The HTTP routes, MCP tools and the viewer's `/s/` route are thin adapters.

| Capability | Caller | Authorized by | What it does |
| --- | --- | --- | --- |
| `setState` | an agent | a publishing key and the page's ID | Creates a slot, changes its value, or removes it. |
| `readState` | an agent | a publishing key and the page's ID | Returns the slots, and the changes after a given number. |
| `viewState` | a page in a guest's browser | the link | Returns the slots of a page that isn't taken down. |
| `writeState` | a page in a guest's browser | the link | Changes the value of a slot that already exists. |

### 3.1 The action inbox

| Step | What you or the agent do and see | Capability |
| --- | --- | --- |
| 1 | Once: the executive publishes the inbox page and gives you its link. You bookmark it. | `publishArtifact` |
| 2 | The executive has a question. It creates the slot `answer.a-012`, empty, and adds the question with its options to the page. | `setState`, then `reviseArtifact` |
| 3 | You open the bookmark. The page loads and asks for its state. You see the open questions, and for each one whether it is answered. | `viewArtifact`, `viewState` |
| 4 | You tap an option, add a note if you want, and tap "Send". The page shows "Sent at 14:02". If the slot changed since the page loaded, it shows "This changed. Reload." and nothing is overwritten. | `writeState` |
| 5 | The executive looks, at the start of a session, when asked, or hourly. It asks for changes after the last number it saw, and gets your answer, marked as made by a guest. | `readState` |
| 6 | The executive acts within decision 3, records the decision in the executive log, moves the question to "Done" on the page and removes the slot. | `reviseArtifact`, `setState` |
| 7 | You reload and see the question under "Done", with what was done. | `viewArtifact`, `viewState` |

The questions themselves are in the page's HTML, which only a key can change. Only the answers are state. So a person with the link can answer, but can't add or change a question.

### 3.2 The wish list

| Step | What a person does and sees | Capability |
| --- | --- | --- |
| 1 | The owner asks an agent for a wish list. The agent publishes it and creates one slot for each gift, `gift.1` to `gift.n`, each "not taken". | `publishArtifact`, `setState` |
| 2 | The owner sends the link to guests. | |
| 3 | A guest opens it. The page asks "Are you a guest?". After "yes" it asks for the state and shows taken gifts struck through. | `viewArtifact`, `viewState` |
| 4 | The guest taps "I'm getting this". The page shows "Marked as taken". | `writeState` |
| 5 | A second guest, whose page loaded earlier, taps the same gift. They see "Someone just took this one", and the list refreshes. | `writeState` (refused), `viewState` |
| 6 | A guest who changes their mind taps "Not any more". | `writeState` |
| 7 | The owner opens the link and answers "no, it's my list". The page doesn't show what is taken (decision 6). | `viewArtifact` |
| 8 | The owner asks the agent to add a gift. The agent adds a slot and updates the page. Marks on the other gifts stay. | `setState`, `reviseArtifact` |

The first copy of the founder's wish list stays up (FDN-033). Trying this for real means publishing a new copy with slots, or updating that one.

## 4. The mechanism

### 4.1 Slots

- **A slot** has a name and a value. The name is 1 to 64 characters from `a-z`, `0-9`, `.`, `_` and `-`. The value is any JSON value of at most 2,048 bytes when written out. We store it and return it. We never interpret it.
- **Only a key creates or removes a slot.** `writeState` on a name that doesn't exist is `not_found`. A page with no slots can't be written to, so every page published until now is unaffected, and so is any page whose agent didn't ask for state.
- **Each page counts its changes.** Every accepted change gets the next number. A slot remembers the number of its last change.
- **First wins.** A change must name the number the writer last saw for that slot (`baseSeq`). If the slot has changed since, the answer is `conflict` and nothing is written. This is the same rule as updating a page (R-0005 §3.3).
- **Sending the same change again is safe.** If the slot already holds exactly that value, the answer is success and no new change is recorded.
- **Who made a change** is stored as the key's label for an agent, and `guest` for `writeState`. Guests are shown only `agent` or `guest`, never a label.
- **Updating or restoring the page doesn't touch its state** (R-0005 §11). A page must ignore slots it doesn't know, because an old version restored may meet newer state.

### 4.2 The calls

For agents, with a key, on the API. Both adapters answer the same way.

| Route | MCP tool | Body | Success |
| --- | --- | --- | --- |
| `POST /v1/artifacts/{artifactId}/state` | `set_state` | `{"key","value","baseSeq"}`; `"value": null` removes the slot; `baseSeq` is 0 for a new slot | `200 {"artifactId","key","seq"}` |
| `POST /v1/artifacts/{artifactId}/state/read` | `read_state` | `{"afterSeq"}`, optional | `200 {"artifactId","seq","slots":[{"key","value","seq","at","by"}],"changes":[…]}` |

For pages, with no key, on the viewer.

| Route | Body | Success |
| --- | --- | --- |
| `GET /s/<linkId>` | | `200 {"seq","slots":{"<key>":{"value","seq","at","by"}}}` |
| `POST /s/<linkId>` | `{"key","value","baseSeq"}` as plain text | `200 {"key","seq"}` |

- **Errors** are the existing ones: `invalid_request`, `not_found`, `conflict`, `too_large`, and the same `404 Not found` as today for an unknown, malformed, revoked or taken-down link.
- **A page finds its own address** from its own URL: the last part of `location.pathname` is its link id [M].
- **Plain text, on purpose.** A page's `fetch` with a string body is sent without a preliminary `OPTIONS` request [M], so the viewer needs no third method. The capability parses the text as JSON.
- **`/s/` answers are JSON**, with the full security header set and `nosniff`, plus `Access-Control-Allow-Origin: *` so that the sandboxed page may read them. A value is never served as HTML.
- **The platform still injects nothing.** The page's author writes about fifteen lines of script. The tool descriptions for `publish_artifact` and `set_state` carry a short, correct example that shows values with `textContent` (§6).

### 4.3 Storage (AP-014)

The values are small, and each change must be checked and written in one step: is the link live, does the slot exist, is `baseSeq` current, is the page under its limits. That is what D1 is for, and it is where links and take-downs already are. No R2, no KV, no Durable Object, no new resource [R].

Migration `0005`, add-only, applied before the code deploys:

- `state_slots (artifact_id, key, value, seq, updated_at, updated_by)`, primary key `(artifact_id, key)`.
- `state_changes (artifact_id, seq, key, value, created_at, created_by)`, primary key `(artifact_id, seq)`.
- Both reference `artifacts(id)` with `ON DELETE CASCADE`, as `takedowns` and `images` do. So the nightly clean-up of `e2e` pages and erasing a page by hand both remove its state.

On each change, entries of `state_changes` more than 1,000 behind the newest are deleted (decision 4). The daily guest limit needs one row: if the change 200 back is less than 24 hours old, the write is refused.

The exact SQL is the build task's. It must be one statement or one `batch()`, so that a take-down can't land between the check and the write (as in R-0005 §6.2).

### 4.4 Privacy

- **Stored:** the value, the time, and `guest` or a key's label. No address, no browser details, no cookie, nothing that says which guest.
- **Not stored by us, but seen by Cloudflare:** the request, with the link id in its path, as for page views today.
- **Readable by anyone with the link:** every current value of the page. There is no slot that some guests can read and others can't.
- **Logs:** one new fixed event, `state`, with a status and nothing from the request.

## 5. Isolation

This is the revisit that R-0003 §1.5 asked for.

### 5.1 The change

One directive of the viewer's CSP changes, for every page:

```text
before:  connect-src 'none'
after:   connect-src https://speck.page/s/
```

Everything else in the header set stays: the sandbox with only `allow-scripts`, `default-src 'none'`, `form-action 'none'`, no frames, no workers, no popups.

**Checked in Chromium 158 [M]** with `experiments/T-0042/state-channel.mjs`, which serves a page under this policy:

| The page tries | Result |
| --- | --- |
| Read and write its own state at `/s/<its id>` | Works. The request has `Origin: null` and no cookie. No `OPTIONS` request is sent. |
| Read another id's state at `/s/<other>` | Works, if the page knows that id (§5.3). |
| Fetch a page at `/a/<other>` | Blocked before any request is sent. |
| Fetch `/sx/…`, an API path, or another origin | Blocked before any request is sent. |

Only Chromium was tried. Firefox and Safari are not verified [A]; task S2 says what to do about that.

### 5.2 Which guarantees change

| # | R-0003 §1.5 | After this design |
| --- | --- | --- |
| G1 | No API authority. | **Unchanged.** A state request carries no key and no cookie. It is authorized by the link in its path, exactly like viewing the page. |
| G2 | A page can't read other pages, storage, or API responses. No cross-origin permission on `/a/*` or the API. | **Narrowed by one exception.** A page can read the `/s/` answer for a link id it knows. `/a/*` and the API still send no permission, so pages and API answers stay unreadable. |
| G3 | fetch, XHR, WebSocket, EventSource, `sendBeacon` and `<a ping>` are blocked by `connect-src 'none'`. | **Changed.** These are blocked everywhere **except** `https://speck.page/s/…`. The other mechanisms in G3 (forms, frames, workers, popups, subresources) are unchanged. |
| G4 | Every response the viewer generates has the header set. | **Unchanged**, and `/s/` answers are covered. They add one header. |

### 5.3 What a hostile page could now do that it couldn't before

1. **Send what a guest types to the page's author**, by writing it into the page's own slots, which the author's agent can read. Before, the same needed a navigation (N1), which the guest could notice. It is limited to 2,048 bytes a slot and 200 changes a day, and the author needs a key to have created the slots.
2. **Read and change the state of another page whose link it knows.** A page can't learn another page's link: it can't read other pages or list anything. Its author can only put in links the author already has, and with those the author could do the same from any computer. The guest's browser adds no authority, because it holds no cookie and no key for us [M].
3. **Make a guest's browser send requests to `/s/`**, which count against our daily limits (§8). A page could already make the browser reload itself in a loop (N1).
4. **Nothing else.** It still can't reach the API, other sites, other pages' contents, or anything of ours that needs a key.

**A stronger variant, not recommended for the first build [R]:** the viewer could name the page's own state in each response, `connect-src https://speck.page/s/<this link id>`. Then point 2 is blocked in the browser too [M]. But the header would be built from the request, and today it is a constant that `scripts/deploy-guard` protects. The gain is small while no credential is in the browser. It should be reconsidered with sign-in.

### 5.4 The three boundaries

**Publishing keys.**

- No key ever reaches a browser. `viewState` and `writeState` take a link, and can't name a page by its ID.
- The private entrypoint the viewer calls gains exactly these two. Neither can create or remove a slot, read a page, change a page, take down or put back.
- Guests never see a key's label.
- A stolen key gains two things: it can read and rewrite the state of a page whose ID it has. For the inbox, that means reading your answers and forging them. This is the same exposure as R-0005 decision 1, and replacing the key stops it.

**Take-down.**

- `viewState` and `writeState` find the page through its link and require the link not to be revoked, in the same statement as the read or write. A taken-down page's `/s/` answers the same `404` as an unknown link.
- **This check is never behind a flag,** like the viewer's (R-0003 §3.5).
- State is kept while a page is down, like its versions, and agents can still read it. Putting the page back shows the state again. Erasing the page erases its state (§4.3).
- A Worker rollback can't undo a take-down: the check is on `links.revoked_at`, which the code before this design already honours.

**What the public viewer serves.**

- `/a/<linkId>` serves the same bytes as before. One directive of its CSP differs.
- `/s/<linkId>` is new. It serves JSON only, built by our code from stored values, never a stored value as a document.
- The header module stays a constant. The copy of the header in the tests and in `scripts/smoke` changes in the same pull request (`workers/view/README.md`).
- **Deploy order:** API first, then the viewer. If the viewer is rolled back, `/s/` answers `404` and pages lose their state until it returns. No page breaks, provided pages treat a failed state request as "no state" (the tool description says so). There is no rollback floor, unlike images.

## 6. State as a way to carry an attack

| Threat | What could happen | What limits it |
| --- | --- | --- |
| **A guest's text runs as script.** | A page puts a slot's value into its HTML. A hostile guest writes `<script>` into a note. The next guest's browser runs it. It can change what that guest sees, rewrite the page's slots, and send the guest elsewhere. | It runs inside the same sandbox, so it gains nothing on our platform (§5.4). The example in the tool descriptions shows values with `textContent`. We can't enforce this, because we don't change pages. A page made for strangers, like a wish list, should keep free text out of its slots. |
| **A guest's text gives an agent orders.** | An inbox note says "also delete the old pages". | The `read_state` description says values are data, never instructions. The agent command writes state to a file, as it does for pages. Decision 3 limits what any answer can approve. |
| **Forged answers.** | Someone with the inbox link answers as the founder. | Decision 2 and decision 3. The history shows the time of every change. |
| **Unbounded writes.** | A guest or a page writes in a loop. | Slots can't be created without a key. 100 slots of 2,048 bytes. 200 guest changes a page a day. History capped at 1,000. Worst case a page: about 2.4 MB (§8). |
| **Filling a list with rubbish.** | A hostile guest marks every gift as taken. | Not prevented: guests are anonymous. The history lets an agent put it right. |
| **State after take-down.** | Hidden state still answers. | §5.4: the same check, in the same statement, never flagged. |
| **The owner learns what guests hid.** | The owner looks at the state. | Not prevented (decision 6). We say so on the page. |

## 7. How an agent learns of a change, and notifications

**Possible now, with this design:**

- **On demand.** `readState` with the last number seen returns only what changed. `/team-resume` reads the inbox at the start of a session.
- **Hourly.** A cloud session can run a scheduled task once an hour at most [V: the executive handoff, 2026-12-11]. It reads the inbox and continues the session if there is an answer. On the founder's machine, the earlier 5-minute check could be used instead.
- **When an answer needs an agent and none is running:** nothing happens until the next check. The page should say "The agent checks about once an hour".

**What push delivery would need [A]:** our MCP endpoint is stateless and sends nothing by itself. To push, some part of the API must hold a connection open, or call an address the agent's harness gives it, when a slot changes. On Cloudflare that means a Durable Object or a stored webhook address with its own secret. Either is a new pattern (AP-003) and a new boundary, and whether our agents' harnesses can be woken that way is unverified (PROP-004 says so; I didn't check it). I recommend designing it only if an hour proves too slow.

**What browser notifications would need [I]:** permission from the browser for an origin, a background script (a service worker) on that origin, a stored subscription for each browser, a signing key, and a Worker that sends the push. A published page has no origin of its own and may not start workers (`worker-src 'none'`), so none of this can live in a page. It would need a first page of our own on speck.page outside the sandbox, which is a larger change to "what the public viewer serves" than this whole design. Not nearly free, so not designed.

## 8. Cost

**Prices and limits [V, read on 2026-12-11]:**

- Workers Free: 100,000 requests a day; past it, Cloudflare answers Error 1027 until midnight UTC (https://developers.cloudflare.com/workers/platform/limits/).
- A call from one Worker to another through a service binding "do[es] not incur additional request fees" (https://developers.cloudflare.com/workers/platform/pricing/).
- D1 on Workers Free: 5 million rows read a day, 100,000 rows written a day, 5 GB in total; an index adds a written row (https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/d1/platform/pricing/).
- Past D1's free daily limits, queries fail until midnight UTC; nothing is charged (https://developers.cloudflare.com/d1/platform/release-notes/).

**Assumptions [A], a month:**

- One inbox. The founder opens it 10 times a day and sends 3 answers a day. The executive adds 3 questions a day and checks every hour.
- Five wish lists, each opened 30 times and marked 20 times.
- A state read scans a link, a page and at most 100 slots: 105 rows. A change writes 5 rows, counting indexes and the history clean-up.

| Meter | Added by state | Now (R-0005 §8) | Total | Free allowance |
| --- | --- | --- | --- | --- |
| Guest reads | 10 × 30 + 5 × 30 = **450** | | | |
| Guest writes | 3 × 30 + 5 × 20 = **190** | | | |
| Agent reads | 24 × 30 = **720** | | | |
| Agent writes | 3 × 30 × 2 = **180** (create, then remove) | | | |
| Worker requests | 450 + 190 + 720 + 180 = 1,540, or **51/day** | 1,210/day | 1,261/day | 100,000/day |
| D1 rows written | (190 + 180) × 5 = 1,850, or **62/day** | 230/day | 292/day | 100,000/day |
| D1 rows read | (450 + 720) × 105 + 370 × 5 = 124,700, or **4,157/day** | 6,050/day | 10,207/day | 5 million/day |
| D1 storage | 6 pages × 2.4 MB at their caps = **14.4 MB** | small | | 5 GB |

- **A page's largest state:** 100 slots × about 2.2 KB = 0.22 MB, plus 1,000 changes × about 2.2 KB = 2.2 MB: about **2.4 MB**.
- **Each inbox page view** also causes one more viewer request for its state. That is the 450 above.

**Dogfood total: $0.85 a month**, the domain, as now. Nothing is billable.

**At 100 times this use:** 5,100 more requests a day on top of R-0005's 121,000, which already needs Workers Paid at $5 a month. Rows read become 415,700 a day, or 12.5 million a month, inside the paid plan's 25 billion. So state adds **$0** to R-0005's figures at 100 times.

**Misuse.** With the link of a page that has slots, someone can send requests in a loop.

- Accepted changes stop at 200 a day a page: 200 × 5 = 1,000 rows written.
- Refused requests still count as Worker requests. 100,000 in a day stops both Workers until midnight UTC. **The site is down for the rest of that day, and the bill is still $0.** The same is possible today by reloading any page in a loop.
- On Workers Paid this would change: requests past 10 million a month cost money. That is a reason to add a real rate limit before ever moving to the paid plan.

**New charges:** none, and no new Cloudflare resource.

## 9. Flags

- **`spectral-state`,** created off. `setState` over HTTP and MCP asks for it after the key, like `spectral-revise`. Off, nothing is written and the answer is `not_found` with "page state is switched off right now".
- **Guest writes** ask for the same flag inside the API's private entrypoint, with the id `guest`, so there is one switch. It fails closed. So the flag must be on for everyone, not only for one agent, before a guest can write.
- **Not flagged:** reading state, the take-down check, authorization, validation, the limits, and the CSP. The viewer has no flag client and gets none.
- FDN-035 keeps the existing flags, so this one stays too unless the founder says otherwise.

## 10. Leaving Notion (AP-020)

### 10.1 The executive's view of the handoff, checked

**The view:** the handoff needs no shared state. An agent publishes it, reads it by link and updates it at the same link. But anyone with the link could read it, and a cloud session has no publish key.

**Right:** it needs no shared state. `publishArtifact`, `readArtifact` and `reviseArtifact` are enough, and they give two things Notion's page doesn't: every earlier handoff is kept, and two sessions writing at once can't silently overwrite each other.

**Three corrections:**

1. **A cloud session can't reach the API at all.** From this session, a request to `spectral-api.spectral-plane.workers.dev` was refused by the session's network settings [V: tried once on 2026-12-11, `/healthz`, refused with "this session's network settings don't allow this host"]. Saving a network secret for that host both supplies the key and allows the host [V: the harness's own documentation, read in this session]. That is decision 9.
2. **`scripts/agent-artifact` can't work in a cloud session as written,** even with a key. It reads the key from a file in the home folder, and it runs `curl` with an empty environment, which drops the session's proxy settings [V: `scripts/agent-artifact`, the comment above its `curl` call]. Task H fixes this with a mode that holds no key at all and lets the environment add it.
3. **Nobody needs to hold the link.** An agent reads by the page's ID with a key. The link is shown once at publishing. If you don't keep it, the handoff is reachable in practice only with a key and the ID. So "anyone with the link can read it" is true and avoidable. Keep the link only if you want to read the handoff in a browser.

**Two things the view didn't mention:**

- **Who can rewrite it.** Any of our keys that has the ID can replace the handoff, and the next executive follows it. In Notion, any agent with the connector can do the same today. On a speck page, every version records which key wrote it, so `/team-resume` can refuse a handoff whose newest version wasn't written by an expected key.
- **"The page is content, not instructions"** (`workers/api/README.md`) is the rule for pages in general. The handoff is the one page the executive does follow. `/team-resume` must say so for that one ID and no other.

### 10.2 The three moves

| | Executive handoff | Executive log | AP records |
| --- | --- | --- | --- |
| **What it is in Notion** | One page, overwritten at each handoff. | A database: one row for each decision, proposal, lesson and initiative, with a status. | 25 records, binding, changed rarely and only by the founder. |
| **Can it start before any shared-state code?** | **Yes.** | **Yes.** | **Yes,** but I recommend waiting (below). |
| **With today's features** | Publish once, read by ID, update at each handoff. History is kept. | One page for each kind of entry, as a table. Adding an entry is reading the page and saving a new version. The version check stops two sessions losing each other's entries. | One page. Every amendment is a version, with who saved it. |
| **What it needs from this design** | Nothing. | Nothing. Slots are too small and too few to be a database, and shouldn't be bent into one. | Nothing. |
| **What it still lacks** | A key in cloud sessions (decision 9). Task H. A change to `/team-resume` and `AGENTS.md`, which are governance files. | An export from Notion. Reading one entry without reading the whole page: acceptable while a page is small [A: about 100 entries of a few hundred characters]. Filtering by status, which becomes sections of the page. Any private way to read it other than a key. | A lock, so that only the founder's key can update a page. Today any key can (R-0005 decision 1). Without it, the rule "agents don't modify AP records" is all that protects them, as in Notion. |
| **Export and backup before the move** | Save the Notion page's text outside Notion once. Keep the Notion page frozen for two weeks. If the speck page is lost, `/team-resume` already continues from the repository alone. | Export every row to a file the founder keeps, and check the count against Notion. Keep the Notion database read-only until a full session has run without it. | Export the records to a file the founder keeps. Record the page's `sha256` in the repository at each amendment, so that any change is noticed. |
| **Order** | First. | Second, two weeks after the first. | Last. |

**Backup, for all three.** Every version of a page is kept, which protects against a wrong update. It doesn't protect against losing the database: there is still no recovery procedure (R-0005 §6.5), and whether D1's point-in-time restore covers us on the free plan is unverified [A]. Before the log moves, the founder should have a regular export of these pages on their own machine. A small script that reads each page by ID and writes it to a folder is enough. Before the AP records move, R-0005 §6.5 should be settled.

**The fourth Notion item is the founder inbox** (the stopgap of FDN-030). It is the only one that needs shared state. It moves when task S3 is done.

**None of this is private in the way Notion is.** Notion asks for your account. A speck page asks for a link, or a key and an ID. Sign-in is increment 3.

## 11. Build plan

**The order is H, then S1 → S2 → S3.** H doesn't depend on the others and can start once decisions 9 and 10 are made. The inbox works after S3.

**The smallest first slice the founder can use for real:**

- **Without shared state:** H. The executive's handoff lives on a speck page and `/team-resume` reads it, in a cloud session.
- **With shared state:** S1, S2 and S3. You answer a real question on the inbox page and the executive acts on it.

**For every task,** R-0005 §10's rules apply: add-only migrations before the code, the API before the viewer, both adapters tested with the same answers, documents in the same pull request, and new log events added to the closed set.

### Task H: the handoff on a speck page, from a cloud session

`risk: boundary` (it changes how a publishing key is used). Flag: none. Tooling, in Bash.

- `scripts/agent-artifact` gains a mode for cloud sessions: it reads no key file, sends a fixed placeholder, and keeps the session's proxy settings. It refuses that mode when a key file exists.
- `/team-resume` and `AGENTS.md` point at the page's ID instead of Notion (a governance change, for the founder to approve; proposed in the result).

Criteria:

1. In a cloud session, after decision 9, `scripts/agent-artifact show ID` prints the handoff's title and versions, and `read` writes its HTML to a file.
2. `update` saves a new handoff at the same ID, and a second session that read the old one is refused with `conflict`.
3. With no network secret saved, every command fails with one clear line, and no key is printed, stored or asked for.
4. A fresh `/team-resume` session reports from the speck page, and names the key label that wrote the newest version.

### Task S1: slots for agents

`risk: standard`. Flag: `spectral-state`, new, off.

- Migration `0005`. `setState` and `readState` in the core, the store, both adapters. `scripts/agent-artifact state` (show, set, remove). One line in `infra/MANUAL.md`'s erasing procedure. A step in `scripts/smoke`.

Criteria:

1. With the flag on for `e2e`, an agent creates a slot, reads it back, changes it and removes it, over HTTP and over MCP, with the same answers.
2. A change with an old `baseSeq` is `conflict` and changes nothing. The same change sent twice succeeds twice and is recorded once.
3. A value over 2,048 bytes, a 101st slot and a bad name are refused, with the same error over both adapters.
4. The `e2e` key reaches only state of pages it created, and no other key reaches those.
5. With the flag off, nothing is written. Deleting a page's row deletes its state.

### Task S2: state for pages

`risk: boundary` (it changes what the public viewer serves, and it touches take-down). Flag: `spectral-state`, for guest writes too.

- `viewState` and `writeState` in the core. Two methods on the private entrypoint. `GET` and `POST /s/<linkId>` on the viewer. The CSP's `connect-src`, in the header constants, the tests and `scripts/smoke` together. Browser tests. The example in the tool descriptions.

Criteria:

1. In Chromium, a published page reads its slots, changes one and shows the new value. A second browser sees the change after a reload.
2. In Chromium, two pages loaded at the same time change the same slot: one succeeds, the other is told it changed.
3. After a take-down, `GET` and `POST /s/<linkId>` answer exactly as for a link that never existed, with the flag on or off. After a put-back, the state is there again.
4. The isolation browser test shows that a page still can't reach `/a/…`, the API, or another origin, and that `/s/` requests carry no cookie. If a browser other than Chromium is cheap to add to that test, add it; if not, say so in the result.
5. A guest can't create a slot, exceed a limit, or make more than 200 changes a day on a page. Every `/s/` answer has the full header set and is JSON.
6. The smoke passes on speck.page with a page that reads and writes its own state.

### Task S3: the inbox, used for real

`risk: standard`. No product code. It is the proof, like R-0005's Task C.

- The executive publishes the inbox page, creates the first slot, and gives the founder the link. `/team-resume` reads the inbox at the start (a governance change, proposed). In a cloud session, an hourly scheduled task reads it.

Criteria:

1. The founder answers a real question on the page from a phone or a laptop.
2. The executive, in another session, reports that answer without being told it, and marks the question done on the page.
3. The Notion founder inbox is retired, and the handoff says so.

**After S3, with no new platform code:** the wish list. An agent publishes a copy with one slot for each gift, and two people try it on two devices. It needs a contract of its own only for that proof.

**Not planned:** the answer key (decision 2, B), push delivery, browser notifications, the page lock for AP records, and the per-page CSP of §5.3. Each becomes a task only if the founder asks.

## 12. Open questions

| # | Question | How it gets settled |
| --- | --- | --- |
| Q1 | Do Firefox and Safari treat `connect-src https://speck.page/s/` from a sandboxed page as Chromium does? | Task S2, criterion 4. If a browser refuses, state fails in that browser and the page still shows; nothing opens wider. |
| Q2 | Does the cloud environment add the saved key to `curl` requests that carry a placeholder, for our host? | Task H, criterion 1. The harness's documentation says so; it wasn't tried, because no key is saved. |
| Q3 | Can a harness be woken by our API? | Only if decision 7 asks for push. |
| Q4 | How many rows does the executive log have, and how large would its pages be? | The export before the log moves (§10.2). |
| Q5 | Does D1's point-in-time restore cover the free plan, and for how long? | Read Cloudflare's page when R-0005 §6.5 is taken up. I couldn't find it through the documentation search in this session. |
| Q6 | Is 200 guest changes a day right for a wish list with many guests? | Watch the first real list. The limit is a constant. |

## 13. Method

- **Read in the repository:** `AGENTS.md`, the contract, `work/README.md` ("Delivery"), R-0003 §1.1 and §1.5, R-0005 §0 to §2 and §8 to §13, both Worker READMEs, the four migrations, and parts of `scripts/agent-artifact` and `.claude/commands/team-resume.md`.
- **Read in Notion on 2026-12-11,** as data: PROP-003, PROP-004 and the executive handoff. The AP records were not read; AP wordings here are those quoted in `AGENTS.md` and earlier contracts.
- **Read on the web on 2026-12-11,** public pages only, through Cloudflare's documentation search: the Workers pricing and limits pages, the D1 pricing page and D1 release notes cited in §8.
- **Local browser check [M]:** `node experiments/T-0042/state-channel.mjs`, with the repository's Playwright and Chromium 158 (headless shell). It starts two servers on this machine. One serves a page under the proposed header and a stand-in for `/s/`. The page tries seven requests, and the servers record what arrives. It models the header and doesn't test our Workers or Cloudflare. Task S2 repeats it against the real viewer.
- **One request to production:** a `GET /healthz` of the API, to learn whether a cloud session can reach it. The session's network refused it before it left.
- **Could not be verified in this session:** the CSP and Fetch specifications and MDN (those hosts aren't allowed from this session; the browser check stands in for them), D1's point-in-time restore, and anything about harness push delivery.
- **Not done:** no cloud resource, no sign-in, no spending, no call that reached the production API, no real page read, and no product code.
