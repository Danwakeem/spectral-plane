---
id: T-0167
title: Edit part of a page by exact text (edits on revise)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
Found by using the product (FDN-082, LES-031): to add one log entry an agent must send a whole page back through `revise_artifact`. The design (T-0165, `docs/research/R-0025-edit-part-of-a-page.md`, in pull request #218) recommends exact text replacement, and the founder chose it on 2026-12-17 with: **D1 ii** (a conflict is refused as today, and the refusal says the same edits may be sent again with the new baseVersion), **D2 i** (an input on the existing revise capability, not a new tool), **D3 i** (record pages are kept small; an operating rule, no code here).

AP-003: no second way to make a version: one save path. AP-009: validation and authorization stay in the core. AP-025: no charge.

## Scope
- **Core** (`reviseArtifact` in `packages/core/src/capabilities.ts`): exactly one of `html`, `fromVersion` or `edits`. `edits` is an array of 1 to 20 `{ oldText, newText }`; `oldText` a non-empty well-formed string, `newText` a well-formed string, possibly empty. Read version `baseVersion` from the store and decode it as `readArtifact` does. Apply the edits in order; each `oldText` must occur exactly once in the text as it stands at that point. Pass the result to `htmlBytesOf`, then save it exactly as `html` is saved: the write limit, removal of the file on refusal, and the retry answer (same call twice saves one version; the hash is the result's). Factor the shared save into one internal function; do not copy it. `title` works as today. Authorization is not changed here (another task, T-0166, is changing how `reviseArtifact` authorizes; keep your diff around that call small so the two merge cleanly).
- **Refusals** (`invalid_request` unless stated; nothing saved): more or fewer than one of the three inputs; `edits` empty, over 20, or a bad item; "`edits[i].oldText` is not in version N"; "`edits[i].oldText` occurs K times in version N; include more of the text around it"; every refusal the page checks give, on the result; `conflict` as today, and when the call carried `edits` its message also says the same edits may be sent again with the new baseVersion if they still apply; `not_found` and `limit_reached` as today.
- **Adapters:** HTTP: the versions route accepts `{"baseVersion","edits"}`. MCP: `revise_artifact` gains `edits`; its description says to use `edits` for a small change, that each `oldText` is copied exactly from the version read and must occur once. Both adapters answer the same. CLI: `scripts/agent-artifact edit ID --base N EDITS_FILE` (EDITS_FILE is the JSON array), same exit codes as `update`.
- **Tests:** `workers/api/test/revise-edits.test.ts`: append an entry over `/v1` and over MCP and read the version back byte for byte; 0 matches and 2 matches refused; an edit whose result fails a page check is refused; a stale base is a conflict with the added words; the same call twice saves one version; one write is counted. Smoke: one step that edits the smoke's **own** page (the one it publishes with the e2e key, never the standing page) and reads it back, with its line in the passing case of `workers/api/smoke-test/smoke.test.mjs`. `scripts/agent-artifact.test.sh`: the `edit` main path.
- **Docs:** `workers/api/README.md` (route table, updating a page) and the `agent-artifact` usage text.
- Out: edit by element id, a partial read, applying edits to a newer version automatically, any governance file (the `spectral-context` skill is updated later by a proposal).

## Acceptance criteria
1. An agent adds a paragraph to a page by sending one small edit, over MCP and over `/v1`, and the new version is the old one with exactly that change, byte for byte.
2. Each refusal in Scope is given, with nothing saved, the same over both adapters.
3. Revising with `html` and with `fromVersion` behaves exactly as before; their existing tests pass unchanged.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers`, `npx vitest run --project smoke`, `bash scripts/agent-artifact.test.sh` and `scripts/work-check lint` pass.

## Budget / stopping condition
About 70 tool steps. Stop and report if the shared save path cannot be factored without changing what an existing test expects.
Review rounds: 1
