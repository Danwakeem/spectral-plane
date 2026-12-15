---
task: T-0093
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f0d445afeb9df0459731ae71e0e5a9ead1425d97
verdict: pass-with-notes
---

## Round 1 (revision 1, head 0681672), in short

Verdict: pass with notes, nothing blocking.

What I checked:
- **Sources.** Eleven claims marked [read] were checked against their sources on 2026-12-15, and all matched:
  - the `claude-artifacts` tool descriptions `read_comments`, `read_all_comments`, `reply_comment`, `resolve_comment` and `watch`;
  - Notion's `set-discussion-resolved` and `create-comment`;
  - code.claude.com artifacts;
  - Hypothesis "fuzzy anchoring" and "unanchored";
  - Google Docs help 65129;
  - D1 pricing.
- **Sketch.** The sketch reproduced its saved output.

Findings:
- "It never jumps to the wrong part" was false: with identical rows the comment moved to the wrong row.
- Context could split an emoji into half a character.
- The person/agent `role` could not be backed by the server, and HTTP could not match it.
- Forged or stored comments could be acted on with no person in the loop.
- Writes on a taken-down page were not decided.
- C1 and bidi control characters were not refused.
- Comment bytes were not counted toward storage.

Round 1 gave nine corrections. Their status is in "Round 1 corrections" below.

## Round 2: revision 2 (Amendment 1), head f0d445a

Scope: `git diff 0681672..f0d445a` changes R-0016, both sketches with their outputs, and `result.md`, nothing else. `git diff --name-only origin/main...HEAD` is still only R-0016 and the task folder. `scripts/work-check lint` passes: "87 task(s) ok".

### Criteria (re-judged)

1. **Read, tried and inferred are separated**: pass. New outside claims are the W3C `CssSelector`/`refinedBy`/"alternatives" wording and Claude's `asked_in`. `asked_in` matches the `resolve_comment` and `reply_comment` descriptions I read in round 1. One claim is wrong, and §16 already marks it as inferred: that the grant's client name comes with the token check. See R2-3.
2. **Every scope bullet answered, with an anchoring rule and its failure case**: pass. §4 is rewritten as layers. The failure cases are counted and named. The founder's two inputs are answered: anchors on any element, with coordinates refuted as an anchor; and labels by credential.
3. **Decisions and build tasks**: pass. C1 to C11, with a reply line, and five ordered tasks with risk, acceptance and founder steps.
4. **What could not be verified**: pass (§16, extended).
5. **Lint**: pass.

### The sketches

- `node anchor-sketch.mjs` and `node anchor-layers-sketch.mjs` both exit 0, and each output is byte-identical to its committed `-output.txt`.
- **The three "wrong part" cases are described honestly**, and the output matches the tallies: with ids, 49 right, 3 wrong, 2 rightly not attached, 1 false orphan; without ids, 45, 1, 3, 6. The cases are:
  - `id="summary"` moved to the risks section (layer 1);
  - the photo replaced under the same `id` (layer 1), called debatable, fairly;
  - identical rows, one deleted and one appended (layer 2).
- Round 1's cases are now handled as revision 2 says:
  - row 3 after an insertion: right, by `nth` of `of`;
  - the commented row deleted: not attached;
  - the step-3 exception: implemented;
  - emoji: the prefix is well formed.
- **A worse case, found (R2-1):**
  - The id layer accepts any unique element with the stored `id` and never checks that the element still "looks the same". The path layer does check this.
  - Agents often number ids by position (`s1`, `s2`, …). Take three sections `s1`–`s3`, comment on `s2` ("Costs"), then add a section at the top and renumber. **Every id-anchored comment on the page moves at once, with confidence, to the section above its own** (tried: the comment on "Costs" lands on "Summary").
  - The snapshot shows what the comment was about, but the bubble and the list position are wrong, and no "Not on this version" appears.
  - The architect's "id put on a different part" is the one-off form of this. Renumbering is the systematic form, and the C9 wording ("never give an old id to a different part") is the only defence.
  - **A cheap cross-check fixes both id cases on the samples.** On layer 1, if the id's element no longer has the stored fingerprint and exactly one *other* element does, follow that element, or treat the id as unsure. I tried it on the renumbering, the sketch's moved-id case, and an ordinary text edit under its id. It gave right, right, and right (the edit stays on its id, because no other element has the old look). Script: `$TMPDIR/spectral-plane/T-0093-review/ids.mjs`.
- Still true, and stated: the counts come from made-up samples and a toy parser, not `DOMParser` or rendered pages.

### Security with C10 (three tools, each callable by the model and the interface)

- **What a hostile page or breached bridge can do, compared with revision 1: the same.**
  - In revision 1 the interface could already call `list_comments`, `add_comment` and `set_comment_resolved` (app only), and revision 2 exposes the same three operations.
  - A breach can still read comments, add comments, and resolve or reopen threads on pages the grant reaches. It cannot touch keys, content, take-downs or deletion.
  - What changes is the label. A forged comment now reads "via Claude", like the person's own notes typed in the chat. Revision 1 gave it the false "person" label.
  - The defence is now one rule only: §7.1, adopted from my round-1 correction 4. The agent changes the page only for comments named in the person's own chat message, and never acts outside the page.
  - Comments stay at most an unwanted revision away from harm, which the founder can restore.
- **Hostile page without a breach: unchanged.**
  - The interface acts only on messages from `window.parent`, and accepts two inert frame messages that never save.
  - The page receives only `{n, from, steps, fx, fy}` for its own elements.
  - Anchors are computed from the stored HTML, so the page's script cannot move where the list says a comment is.
- **Consistency with T-0087 correction 2: yes, and I accept an interface-callable write here.**
  - Correction 2 requires every existing tool to stay `["model"]` and allows "the specific app tools of tasks 3 and 4". Correction 3 makes any task that exposes such a write `risk: boundary`.
  - These three tools are narrow. Each is bounded by `mayActOn` and "page live", counted in the daily limit and in storage, and reaches only comment rows on pages the grant may already act on.
  - The worst a breach can do is persistent text plus hide/show of threads. Correction 4 turns that text into something the agent may read but not act on.
  - Task 1 is correctly `boundary`. Deletion stays out until its own `boundary` task (§13 task 4).
- **A smaller gap (R2-4).** `addComment` accepts an `anchor` from any caller: the model, HTTP or a breach. The core validates it for shape only. So an anchor's `snapshot`, shown as "from the page, version N", can be text the page never had. The interface also uses `anchor.id` and `path` to mark elements in the frame.
- **Escaping.**
  - The interface uses `textContent` with bidi isolated. Tool results are JSON. The app is server-rendered with escaping.
  - Notes refuse C0/C1 controls, lone surrogates and bidi controls.
  - `via_name` from a grant is a stranger's text. It must be escaped in the app view too (R2-5).
- **Take-down and suspension:** C7 a now refuses comment writes while any take-down is in force, the founder's included, checked in the same batch as the write. Reads by key and by the founder still work. Suspension refuses keys, grants and sessions. Good.
- **Viewer and boundaries:** no change to `workers/view`, its header set, or what `speck.page` serves. No key appears in any answer.

### Is "via <client name>" available where tokens are checked? **Refuted for grants; true for keys.**

- `workers/api/src/oauth.ts:149-153`: `findGrant` calls the library's `validateToken`, then returns `{accountId: grant.userId, clientId: grant.clientId}`.
- In `@cloudflare/workers-oauth-provider` 1.4.2, `ValidatedAccessToken` is `{props, audience, expiresAt, scope, userId, clientId}` (`dist/*.d.ts:1204`). The grant's `metadata` is not in it.
- `workers/api/src/app.ts:645-650` stores `metadata: {clientName}` on the grant with `props: {}`. So the client's name is not in the token check at all. Today it is reached only through `listUserGrants` (a KV list per account, `oauth.ts:110`), which would be too costly per request.
- What is in the lookup is `clientId`. For our CIMD-only server that is the URL of the client's metadata document, so its host ("claude.ai", "chatgpt.com") is a label the client cannot choose freely, unlike `clientName`.
- Options for the build:
  - (a) label grants by `clientId`'s host;
  - (b) put `clientName` into `props` at `completeAuthorization`, so it comes back from `validateToken`. Grants made before the change keep `props: {}` and show a fallback until they reconnect;
  - (c) both.
- Keys are as claimed. `findAccountKey` (`workers/api/src/store.ts:233`) already reads the `account_keys` row in one query, so adding `name` to its `SELECT` is the "same lookup". `authenticate` and `AgentPrincipal` must also carry it (`packages/core/src/auth.ts`).

### The `app.speck.page` comments view (C11, task 3)

- **Header set:** kept if it is server-rendered like Keys. The app's CSP is `default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`, with `Referrer-Policy: no-referrer` (`app.ts:65-67`). It needs no script, which fits plain forms for Reply, Resolve, Reopen and a whole-page comment. Task 3's acceptance names the session, `csrf` and `Origin` checks and escaping.
- **One form rule collides (R2-2).**
  - App forms are refused above `MAX_FORM_BYTES = 2048` (`app.ts:53`, `:361`, `:473`).
  - A note may be 4,000 characters and 16 KB, so a form-encoded note can need several times that (up to about 48 KB for non-ASCII).
  - Either the comments form gets its own, larger, stated bound, or notes from the app are limited to what fits in 2 KB. R-0016 does not say which. This is a deliberate change to an existing form rule, so the contract must state it.
- C11 b (the page itself on the app's origin) is correctly deferred as its own boundary decision.

### Round 1 corrections: carried?

| # | Round 1 correction | Revision 2 |
| --- | --- | --- |
| 1 | identical repeats: `nth`, row 3 stays, deleted row comes loose | **Carried**: text-layer `nth`/`of`, path twin count, and task 2 acceptance. The delete-plus-add twin case remains and is stated |
| 2 | one text function; context in code points; tests | **Carried** (§4.3, sketch), but the tests sit in task 2 while task 1 already stores anchors (R2-6) |
| 3 | role is a label; HTTP mirrors MCP; text-only listing | **Answered differently, and better**: `role` dropped (C10); three tools for all; HTTP the same; a text-only `tools/list` check in task 1 |
| 4 | act only on comments the person pointed to; quote labelled as page text | **Carried** (§7.1, C4 narrowed, snapshot and quote labelled "from the page") |
| 5 | founder check extended to the comment tools; spec does not require source filtering | **Carried** (§10.1, §10.3, task 1 founder steps) |
| 6 | writes on a taken-down page | **Carried**: refused for every caller (C7 a, task 1 acceptance) |
| 7 | C0/C1/bidi/lone surrogates; no `innerHTML` for markers | **Carried** (§10.2, §10.1, task 1 acceptance) |
| 8 | comment bytes count toward storage | **Carried** (C8 a, §11, task 1 acceptance) |
| 9 | next free migration number; a change row for resolve and reopen | **Carried** (§3 `comment_changes`) |

## Blocking issues

None. Every acceptance criterion holds. The amendment opens no boundary and breaks no existing behaviour. R2-1 to R2-6 are corrections for the build contracts.

## Suggestions

- In §4.4 and C2, name renumbered ids as the systematic form of "id put on a different part" (R2-1). Better, adopt the cross-check, which removes 2 of the 3 wrong-part cases on the samples.
- In §5.2 and §16, replace "the client's name, in the same lookup" with the finding above (R2-3).
- The C9 wording could add "do not number ids by position (`s1`, `s2`); name what the part is".
- Show the snapshot as "what the comment was about, as recorded", not as a claim of page origin, unless the interface re-derives it (R2-4).

## Corrections the build contracts must carry (revision 2)

1. **Task 2, layer 1 is checked too.** If the element with the stored `id` no longer has the stored fingerprint and exactly one other element does, the comment follows that element (or is listed as not attached). Acceptance adds two cases: sections whose ids are renumbered after an insertion (every comment stays on its own content), and an `id` moved to another part. An ordinary text edit under a kept `id` stays attached.
2. **Task 3, form size.** The comments form gets its own stated body bound, large enough for a 4,000-character note form-encoded. Alternatively, notes written in the app are limited, and the form says so. Every other app form keeps `MAX_FORM_BYTES = 2048`. Acceptance adds a note at the maximum that is saved, one byte over that is refused and changes nothing, and the Keys forms still refused above 2 KB.
3. **Task 1, the grant's label.** `validateToken` returns `userId`, `clientId` and `props`, not the grant's `metadata`. The contract chooses one:
   - label grants by `clientId`'s host;
   - or carry `clientName` in `props` at `completeAuthorization` (`app.ts`), with a stated fallback ("An agent") for grants made before the change;
   - but never call `listUserGrants` per request.
   Key labels add `name` to `findAccountKey`'s query and to `AgentPrincipal`. Acceptance shows each credential's label: key, grant made before the change, grant made after, session.
4. **Task 1, the anchor is untrusted input.**
   - The core validates every field of §4.2 to its grammar and limits: `tag` and the path step pattern, `id` length, `fx`/`fy` within 0 to 1, `twins` and `nth`/`of` whole numbers, `snapshot` plain text under the same refused-character rules as notes, 2 KB in all.
   - The interface and marker script resolve `id` with `getElementById` and the path step by step over children, never by building a CSS selector or HTML from stored strings.
   - The snapshot is shown as recorded with the comment ("was about: …"), not as verified page text, unless the interface recomputes it.
5. **Task 1, keep correction 4 testable.** The founder step already sends "Tell the agent" for one of two comments. The contract adds a third comment written through `add_comment` by another client, labelled "via key …" (a stand-in for a forged one). Pass means the agent mentions it in the chat and does not change the page for it.
6. **Task 1, the text function's cases.** The anchor is computed and stored from task 1, so task 1's acceptance (workerd or Chromium) already covers emoji at the 32nd code point, right-to-left text, `<br>`, nested lists and an inline `<style>` in the picked element. Task 2 then tests only re-finding.
7. **Task 3, escaping and labels.** The acceptance's escaping test includes `via_name` (a client name with `<script>` and a bidi override), the snapshot and the note. The view has no script and keeps the app's CSP and `Referrer-Policy` unchanged.
8. **Carry over unchanged from round 1**, now part of R-0016:
   - writes refused while the page is down (any take-down);
   - comment bytes in storage;
   - C0/C1/bidi/lone-surrogate refusal;
   - the hostile-page founder check over the three comment tools;
   - the next free migration number;
   - every existing tool stays `["model"]`, and only `preview_page` and the three comment tools include `"app"`.

## What I could not verify

- The layers on rendered pages or with `DOMParser`. My cases, like the architect's, use the toy parser.
- Whether agents keep ids when asked (C9), or number them by position.
- How Claude, ChatGPT and OpenCode filter frame messages by source, and what they do with tool visibility. These remain founder checks.
- What `clientId` looks like for each real connector. I read that our server accepts client metadata documents only (`oauth.ts:71`), so it is a URL, but I did not see a live grant.
- I did not re-read the outside sources from round 1. Only `asked_in` was new, and it matches the descriptions read then.
