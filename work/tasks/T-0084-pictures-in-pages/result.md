---
task: T-0084
author: worker
---

## Summary
- **The policy** (`workers/view/src/header-constants.ts`, `security-headers.ts`): a new placeholder `{images}` (`IMAGE_SOURCE`), filled with `<ARTIFACT_ORIGIN>/i/` as `{sdk}` and `{state}` are. Nothing else in the header set moved.
  - Before: `img-src data: blob: https://speck.page/_sdk/;`
  - After: `img-src data: blob: https://speck.page/_sdk/ https://speck.page/i/;`
- **Words for agents** (`packages/core/src/look.ts`, `LOOK_WORDS`, so `initialize` instructions and `publish_artifact`): "A page cannot load pictures, fonts or scripts from other sites, so never link them. A picture you added with add_preview_image does show in the page: `<img src="/i/<imageId>" alt="…" width="…" height="…">` (give width and height). Otherwise use what loads: inline SVG (…)". The sentence "a preview image address (/i/...) does not show inside it" is gone.
- **`add_preview_image` description** (`workers/api/src/mcp.ts`), appended: "To show it in a page, add it to the page that shows it (so they go down together) and write `<img src="/i/<imageId>" alt="…" width="…" height="…">` in that page. Removing the `<img>` does not remove the picture: it stays at its address until the page is taken down."
- **Smoke** (`scripts/smoke`): after the existing image checks, revises the run's page to show the picture, then requires the full header set (exact CSP with the `/i/` source), a second explicit check that the policy line names `$view_origin/i/`, the page's exact bytes, and the picture still answering. Skipped with a printed "not checked" line if updating is off, as the other flagged steps are.
- **Browser tests** (`workers/view/browser-test/images.test.mjs`, real two-Worker stack, Chromium): the old "cannot load it" test is replaced by five tests, below. The isolation tests (other sites, `/a/`, the API, workers, frames, with control pages) are unchanged and pass.
- **Docs:** `workers/view/README.md` (policy, what it opens, the rules `/i/` keeps, test table, blocked list) and `workers/api/README.md` ("Preview images": showing a picture; removing the `<img>` does not remove it; the default-look paragraph).

## Where the old `img-src` string was found
Changed:
- `workers/view/src/header-constants.ts` (the source)
- `scripts/smoke` (the written-out header set)
- `workers/view/test/view.test.mjs` (`securityHeaders`)
- `workers/view/test/origin.test.mjs` (matched the CSP's https sources; one more now, in order)
- `workers/view/browser-test/images.test.mjs` (asserted a page cannot load `/i/`; now asserts it can)
- `workers/api/test/look.test.ts` and `workers/api/smoke-test/smoke.test.mjs` (agent words; new ok line and a failing case)

Found and deliberately not changed:
- `workers/view/test/fixtures/before-images/view.mjs`: a frozen bundle of the Worker from before images, used only to test a rollback (page bytes kept, `/i/` a 404). It asserts no header (it already differs from today's set in `connect-src 'none'`), and editing it would falsify the thing it stands for. Say so if the contract meant it to change.
- `scripts/deploy-guard.test.sh:635`: a made-up `img-src https://a.example/` in a synthetic module, not our policy.
- `experiments/T-0076/*`, `work/tasks/*` and `docs/research/*`: records of what was true then.

## Acceptance criteria
1. Page shows its own picture: browser test "shows its own picture under the real headers, as the same markup does without them" (`<img src="/i/<id>">`, loaded 1×1, no `securitypolicyviolation`). I checked it fails if the `{images}` source is removed (3 tests fail). Production: the new smoke step, run against the local stack in `smoke.test.mjs`; the real post-deploy run is CI's.
2. Take-down: "follows its own page": the picture is a 404 on the next request after take-down, inside a second page that shows it (the page's `<img>` fails), and after put-back it loads again.
3. Other sites: "cannot load a picture from another site" (control page loads it and hits the sink; the viewer page gets an `img-src` violation and no hit). Canvas: "cannot read the bytes of /i/ through a canvas, or fetch them": a `data:` picture reads (`read 4`), the `/i/` one throws `SecurityError`, `fetch` is blocked. `/a/` and the API: `isolation.test.mjs`, unchanged, passes.
4. Header set: `security-headers.test.mjs` "differs from the set before T-0084 by exactly one img-src source" (before string written out, one directive differs); `view.test.mjs` compares every route's full header set exactly. Redirect: "never redirects, and answers every request with no-store and nosniff" (`redirect: "manual"`, GET and HEAD 200, neighbours 404, `no-store, no-transform`, `nosniff`, `image/png`).
5. Words and READMEs: above; `look.test.ts` pins the new words on both hosts.

## How to verify
```
npx tsc --noEmit -p .
npx vitest run --project workers   # 25 files, 766 tests passed
npx vitest run --project view      # 13 files, 414 tests passed
npx vitest run --project smoke     # 1 file, 94 tests passed
npm run test:browser               # 14 files, 127 tests passed
scripts/work-check lint            # work-check: 81 task(s) ok
shellcheck scripts/smoke           # no findings
PATH=/usr/bin:/bin:$(dirname $(which node)) bash scripts/deploy-guard.test.sh   # 539 passed, 1 failed
```

## Limitations and follow-ups
- `deploy-guard.test.sh`: 539 passed, 1 failed: "parsed deploy.yml: step ids and conditions" died with `ruby: command not found` (the sandbox has no ruby). Nothing in this change touches `.github/`; CI has ruby. Not run to green here.
- The smoke's picture-in-page step revises the run's own MCP-published page to version 2 (later steps only use its link and id).
- Pictures are still PNG or JPEG up to 500,000 bytes; making them small is the next task.

## Proposals
none
