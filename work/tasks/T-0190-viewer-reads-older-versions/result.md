# T-0190 result

## Files
- `packages/core/src/capabilities.ts`: `readArtifact` no longer special-cases `view` (the `previewOf` / "shown version only" block is removed). `roleOfState` already gives a viewer a role only for a shown page, so a page that is archived, taken down or has a suspended owner gives the unknown-page answer for every version. `getArtifact` gives a viewer the same `versions` list as an editor, with `createdBy` through the same `seen(...)`; `takedown` stays null for a viewer.
- `workers/api/README.md`: the role table line for `view` and `edit` updated.
- `workers/api/test/page-roles.test.ts`: tests below.
- No change to the adapters, the MCP tool descriptions (none said what a viewer can read), `scripts/smoke` (asserts no viewer rule), or any migration.

## Criteria and threat-model lines
1. Viewer reads v1 at v3 over HTTP and MCP, and gets the list: "lets a viewer of a shown page read version 1 at version 3 …"; also checks the list and `createdBy` equal an editor's and that no account id appears.
2. Stranger and removed grant, byte for byte the unknown-page answer for versions 1, 2 and 9, over HTTP and MCP: "answers a stranger and a person whose grant was removed …".
   Not-shown page (archived by owner, taken down by founder, owner suspended): no version and no list, equal to a stranger's answers, and back after put-back/restore: "gives a viewer no version and no list while the page is archived …".
   Erased version: "no such version" for viewer and owner: "keeps an erased version …".
   Viewer's writes (revise, take-down, put-back, set-state, image, resolve) refused over HTTP and MCP, take-down record null: same test and the existing role matrix.
   Keys and the viewer: untouched code.
3. Editors/owners: existing tests pass untouched except those below.

## Tests changed
- `page-roles.test.ts` matrix: `VIEW["read-old"]` is now true, and the special "no such version" branch is removed (it asserted the old refusal).
- "gives a viewer title, version, live and role …": no longer expects `versions: []`.
- "gives a viewer the shown version only …" rewritten to "every version that exists".

## Commands
- `npm run check`: passes.
- `npx vitest run --project workers`: 58 files, 1522 tests passed.
- Smoke not run (not touched).

## Not done
Old research docs (R-0020, R-0024) still describe the old rule; they are history.
