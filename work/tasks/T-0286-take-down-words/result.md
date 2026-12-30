# T-0286 result

Built by the executive (a wording change in one string).

## What changed

`workers/api/src/mcp.ts`, the description of `take_down_artifact`. The sentence

> If you get no answer, call this again and use the number of the new answer: every call is a new take-down.

is replaced by

> If you get no answer, run get_artifact: when the page is down, its takedown.id is that number. Calling this again on a page that is already down changes nothing and is refused.

Nothing else changed. The README does not repeat the old sentence (searched the repository; the only other copies are in the T-0283 task records, which quote it as the finding).

## Acceptance criteria

1. Matches the code: `takeDownArtifact` (`packages/core/src/capabilities.ts`) answers `conflict` with "this page is already taken down, so nothing was changed. Run get_artifact to see its take-down." when the store reports the page is already down; `get_artifact`'s answer carries `takedown` (with `id`) for every role but `view` (the line `takedown: role === "view" ? null : stored.takedown && {...}`), and only a caller who manages the page can take it down.
2. One string differs. Checks below.

## Checks

In a scratch clone at the code commit, all exit 0: `npm ci`, `npm run build:app`, `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke`.

## Not done

No automated test for wording (AGENTS.md: wording gets none). Not tried in a chat app.
