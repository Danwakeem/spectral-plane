---
id: T-0190
title: A person invited to view a page can read its older versions
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Founder, 2026-12-20 (FDN-089), answering "May an invited viewer see a page's older versions? Today they get 'no such version'": "Sure they can see older versions."

Today (`packages/core/src/capabilities.ts`): `readArtifact` gives a person whose role is `view` only the version the page shows now, and any other number is answered "no such version" (about line 692); `getArtifact` gives a viewer an empty list of versions (about line 514, `versions: []`).

AP-009: the rule changes in the capability only; the adapters stay thin. AP-017: test the rule in the workers project.

## Scope
- `readArtifact`: a viewer of a page that is shown (its link is live and its owner is not suspended, as `previewOf(...).shown` says today) may read any version that exists. A viewer of a page that is not shown (archived, taken down, owner suspended) reads nothing, exactly as now.
- `getArtifact`: a viewer of a shown page gets the list of versions, with `createdBy` passed through the same `seen(...)` labelling an editor's answer uses (no account id but their own). `takedown` stays null for a viewer.
- HTTP and MCP answer the same way; tool descriptions and `workers/api/README.md` say what a viewer can read.
- Out: the app's page view (it shows the current version only; no version picker), editors' and owners' answers, the public viewer, comments, pictures.

## Threat model
The boundary is who may read a private page's content.
- A stranger (no grant) and a person whose grant was removed get the same answers as before for every version, byte for byte the unknown-page answer: the change must not make a page's existence or its version numbers learnable.
- A viewer of a page that is not shown (archived, taken down by the owner or the founder, owner suspended) reads no version, old or current, and gets no list: take-down must still take the content away from invited people.
- A version whose file was erased stays "no such version" for everyone.
- A viewer still cannot revise, restore, take down, read the take-down record, or see another account's id.
- A publish key's reach is unchanged: nothing here touches keys.
- What `speck.page` serves is unchanged.

## Acceptance criteria
1. A viewer of a shown private page reads version 1 after the page is at version 3, over HTTP and MCP, and gets the versions list from `getArtifact`.
2. Each threat-model line has a test in `workers/api/test/` (beside the existing shared-page / grant tests): stranger, removed grant, not-shown page (archived, and taken down), erased version, and that a viewer's write attempts are still refused. Where an existing test asserted the old refusal for a viewer, it is changed and the result names it.
3. Editors' and owners' answers are unchanged (existing tests pass untouched, or the result says why one changed).
4. `npm run check` passes; `npx vitest run --project workers` passes; `npx vitest run --project smoke` passes if `scripts/smoke` asserts the old viewer rule (then change that step and its line in the passing case; say so). No browser test is needed: the app does not change.

## Budget / stopping condition
About 60 tool steps. Stop and report if giving a viewer the versions list would reveal anything an editor's list does not already reveal to an invited person, or if the change needs a migration.
Review rounds: 0
