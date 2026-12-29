---
id: T-0280
title: "A page shown in a chat can save changes to its data"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0280: a page shown in a chat saves changes to its data

## Objective

Since T-0279 a page shown in a chat reads its saved data; a save (`POST /s/…`) is answered "view only". The founder decided (FDN-123, 2026-12-29): pages may save changes from inside a chat too, limited to the page being shown and to people who can edit it, as in the app's page view (T-0157). Build that.

APs: AP-003 (reuse the app's shapes and rules; no competing pattern), AP-009 (the capability validates and authorizes), AP-017.

## Scope

- **Server.** The write goes through `preview_page`, the one tool the view already calls for the page it shows (a chat app may refuse an app-only tool it has not seen, T-0116): an optional argument carrying one change `{key, baseSeq, valueJson}` (the value as JSON text, as the app's route takes it), answered in the viewer's `/s/` write shape with its statuses (conflict, too large, invalid, refused). It writes only for a caller who may change the page's state today with `set_state` (the rule of revising: an edit role or the owner; a view-only grant, a stranger, a taken-down or unknown page get the existing refusals), with `setState`'s slot rules (0 creates, `null` removes, 2,048 bytes, 100 slots). Record who wrote as `set_state` by that caller would. Say in `result.md` what label that is.
- **`visitorsCanChange`** in the data-only answer is `true` exactly when that caller's write would be allowed (T-0250's meaning: about the person looking), else `false`.
- **The view.** A `POST /s/…` from the page's frame is sent as that argument for the page the view shows (the id in the address is still ignored), under T-0279's checks (own frame's window only, shape, 4,096-byte limit answered `413`, the 120-a-minute limit counting reads and writes together) and answered with the status and JSON `/s/` would give. A host error is `503`. No retry: if the host fails after the server wrote, the page's next read shows the truth.
- The model-only tools stay model-only; the view still calls nothing but `preview_page` and the comment tools; sandbox, policy, `_meta` and host messages unchanged. The tool's description says in a sentence that the interface may save the page's own data for a person who can edit it.
- **Stated limit** (as T-0157's threat 6), in the README: showing a page you can edit in a chat lets that page's script change that page's own data, as an agent with your connection already can. It reaches no other page.
- Docs: `workers/api/README.md`.

Out of scope: guests; live push; the viewer; the app.

## Acceptance criteria

1. In the browser test host, a page with a control that `POST`s to `/s/x` changes the slot when the caller can edit the page, and the page (and a read with a key) shows the new value; our `list` template's tick saves in the chat view.
2. A caller with a view-only role gets `403` and nothing is written; `visitorsCanChange` is `false` for them and `true` for an editor. Conflict (`409`), too large (`413`), invalid (`400`) come back as on the viewer.
3. A hostile page cannot write another page's data (forged ids in the address or body), cannot create more than the slot rules allow, and stays under the limit; messages from other windows are ignored.
4. Workers-project tests for the capability and the adapter: each refusal, each status, that the html never comes with a write answer, that nothing new is reachable over HTTP `/v1`.
5. Existing tests pass unchanged apart from expectations this task must change (say which and why: T-0279's "POST is answered 403 with no call" tests become the view-only case). `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, workers, view, smoke and the chat-view and page-state browser files pass.
6. Browser time added: under 15 s.

## Budget / stopping condition

Stop and report, without building, if the write cannot be done without a new tool, a change to the view's policy, sandbox or `_meta`, or without letting the view name a page other than the one it shows.

Review rounds: 0
