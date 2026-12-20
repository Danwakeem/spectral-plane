---
task: T-0182
author: executive
---

## Summary
A proposal for the founder to merge: one row of the code map in `AGENTS.md` now names the exception FDN-087 made to the secrets rule.

## What changed
- `AGENTS.md`: the `app.ts`, `oauth.ts` row. Before: "A change that creates or shows a secret stays a plain form post to one of these." After: publish keys and any other secret stay plain form posts; the one exception is a new page invite link, which `POST /_api/pages/access/invite` answers once to the app, whose Sharing dialog holds it in component state only. The invite accept pages are added to the list of server-rendered pages.

## Checks run
- `scripts/work-check lint`: passes.

## Not checked
- Nothing else; no code changed.
