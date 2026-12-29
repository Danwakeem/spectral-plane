---
id: T-0282
title: "The chat view loads through a tool marked read-only (a trial for Grok)"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

# T-0282: load through a tool marked read-only

## Objective

Grok lets the chat view call a tool only after a press inside the view, so a page there needs the Load the page button (T-0281). Grok's own guess is that a tool declaring `annotations: { readOnlyHint: true }` may be exempt. The founder decided to try it (FDN-125, 2026-12-29: "it is worth trying out the read only hint"). `preview_page` cannot honestly carry the hint: since T-0280 it also writes. So give the view a truly read-only tool for its reads, in a way that changes nothing for chat apps that do not care, and that is easy to take out again if Grok does not exempt it.

## Scope

- **Server.** A new MCP tool for the interface alone (`_meta.ui.visibility: ["app"]`), `annotations: { readOnlyHint: true }` (and a `title`), that answers exactly what `preview_page` answers for a read: the full page answer, and the data-only answer with `stateOnly: true`. It takes no `write` and can never write: an input with `write` is refused as invalid by the schema or the capability, not ignored. Same capability calls and same access rule as `preview_page`'s reads; no new capability logic beyond what is needed to share them. Name it plainly (suggested: `read_page`). Nothing over HTTP `/v1`. `preview_page` is unchanged (reads and writes), with no annotation.
- **The view.** Reads (the page load and the page's data reads) go to the new tool first. If the host answers that call with an error, the view makes the same read through `preview_page` once, and for the rest of its life uses whichever worked last… with one rule to keep T-0281 right: the Load the page button and its words appear only when both have been refused for that load, and pressing it tries the new tool first again. Writes go to `preview_page` as now. The view calls nothing but these two tools and the comment tools.
- A chat app that has not seen the new tool (an old tool list) must behave exactly as today: the refusal falls back to `preview_page` without the person seeing anything.
- Sandbox, policy, resource `_meta`, host messages unchanged. The model-only tools stay model-only. The 120-a-minute limit counts an ask once, whichever tool answered it.
- `scripts/smoke`, if it lists or counts tools exactly, is updated with its test (a mismatch rolls the deploy back).
- Docs: `workers/api/README.md` (say that this is a trial, what the founder will try in Grok, and how to remove it).

- **Amendment (executive, 2026-12-29, after the worker's report):** `list_comments` also declares `annotations: { readOnlyHint: true }` (it only reads; its visibility and everything else unchanged). Without it, if Grok exempts read-only tools, a page would load with no press while its comments stayed refused until a press: worse than today.

Out of scope: annotations on any other tool; removing the button.

## Acceptance criteria

1. In the browser test host with the new tool allowed, a page loads and reads its data through the new tool only; `preview_page` is called only for a write.
2. With a host that refuses the new tool (as one with an old tool list would), the page loads and reads through `preview_page` with nothing shown to the person, and at most one refused call per view.
3. With a host that wants a press first (refuses the first call of any tool), the Load the page button shows as in T-0281 and one press loads the page.
4. The new tool: `tools/list` shows `readOnlyHint: true` and app-only visibility; a `write` input is refused and writes nothing; its refusals match `preview_page`'s for an unknown, taken-down and not-permitted page. Workers-project tests.
5. Existing tests pass unchanged apart from expectations this task must change (say which and why: tests that list the tools the view calls, or count `preview_page` calls). `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, the workers, view and smoke projects and the chat-view and page-state browser files pass.
6. Browser time added: under 15 s.

## Budget / stopping condition

Stop and report if the MCP library in use cannot declare tool annotations, or if the fallback cannot be made invisible to a person in a chat app with an old tool list.

Review rounds: 0
