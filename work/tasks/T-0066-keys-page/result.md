---
task: T-0066
author: worker
---

## Summary
`https://app.speck.page/keys` lets a signed-in person make, see and revoke their own agent keys, and shows how to connect an agent. No invitation page and no `/join` route (S1: B).

- Core (`packages/core/src/capabilities.ts`): `listMyKeys`, `makeMyKey`, `revokeMyKey`, for the signed-in person (session and form token checked in the core; the account is always the session's, no input names one). They share name validation, the limit of 5 and `addAccountKey` / `revokeAccountKey` with the founder-only capabilities: `createAccountKey` now calls the same `issueKey`. Store: `listAccountKeys` (id, name, made, revoked; never a fingerprint; at most 100). No migration. The founder-only `/v1/accounts…` routes and MCP tools are unchanged.
- Adapter (`workers/api/src/app.ts`): `GET /keys`, `POST /keys`, `POST /keys/revoke`. Same checks as the take-down form (exact `Origin`, form body, 2 KB, cookie, session token), `<meta name="referrer" content="same-origin">`. Results after a revoke or a refused make are a `303 /keys?done=<fixed word>` with a sentence from a fixed table.
- **Made once, shown once:** the answer to `POST /keys` is a `200` page (not a redirect), `Cache-Control: no-store`, no cookie, holding the key, "it is shown this once and cannot be shown again", and the two instructions. The key is in no address, redirect, cookie, log line or later page; only its SHA-256 is stored.
- **MCP address:** `https://app.speck.page/mcp` works for a personal key today. `index.ts` sends `/mcp` and `/v1` to the API handlers on every host, the app host included; `principalOf` refuses only a request with `Origin` or `Sec-Fetch-Site`, which Claude Code and MCP clients do not send. Proved in `my-keys.test.ts` (publish at exactly the address and header the page showed, on the app host) and in the browser test. The page builds the address from `APP_ORIGIN`, so it is `https://app.speck.page/mcp` in production.
- **Header and rough edges:** every signed-in page starts with "Your pages | Keys" and "Signed in as <name>" with Sign out; Open and Take down sit 1.5rem apart (flex gap, links padded); the empty `/pages` says "Connect an agent to publish your first page" with a Make a key button to `/keys`.
- **T-0065 fix:** `store.takeDown` writes the founder's row when no open founder row exists **or** a link of the page is live. A refused take-down therefore always means the page is not served.
- Docs: `workers/api/README.md` (new "Keys" section, routes, take-down note, My pages note). Smoke: one step (`/keys` without a session leads home; `POST /keys` without a session or Origin is refused), with failing cases.

## The text the page shows (key filled in)
- Address: `https://app.speck.page/mcp`
- Claude Code: `claude mcp add --transport http speck https://app.speck.page/mcp --header "Authorization: Bearer <key>"`
- Claude app: "Open Customize, then Connectors, then Add custom connector. URL: `https://app.speck.page/mcp`. Sign-in: choose **API key**, sent as **Authorization: Bearer**, and paste the key above."

## Acceptance criteria
1. `workers/view/browser-test/keys.test.mjs` (Chromium, stand-in GitHub): sign in, open Keys from the header, make "laptop"; the answer is 200, `no-store`, no cookie, no `Location`; it shows the key, "cannot be shown again", the Claude app steps and the command; an MCP client given only the address and key parsed from the command publishes; `/pages` lists the page; after a reload the key is in no page, address, cookie or Worker log; revoke; the same client is refused (`isError`); Revoke button gone.
2. Same file and `my-keys.test.ts`: 5 in use hides the make form and a sixth is `?done=full` with "You already have 5 keys in use. Revoke one first, then make another."; after one revoke a sixth is made.
3. `my-keys.test.ts`: another account's key id, a made-up, malformed, empty or SQL-looking id all answer the same `303 /keys?done=refused` and change nothing (the other account's key still publishes); wrong, missing, `speck.page`, `http://`, look-alike and `null` Origins, missing, empty or another session's token, wrong body types, an oversized body, no cookie, and `GET` with the fields all change nothing (`403` / unknown route). Browser: a revoke form on another site carrying the real key id and token gets `403`, and the key still works.
4. `takedown.test.ts`, "the founder's take-down is written when a link is live, even with an older open founder row": the reviewer's state (an open founder row, a live link) built directly; the founder's take-down answers 201, the viewer answers as for an unknown link, and a second one is refused. It fails without the store change (checked).
5. `my-keys.test.ts`: the key is in no log line (console spies), not in `account_keys` (only its SHA-256), not on `/keys`, `/pages` or any `?done=` page; the response has no `Set-Cookie` or `Location`. Browser: not in the address, cookies or the API Worker's log. Existing tests pass with changes listed below; guards and the smoke's own tests pass.
6. Founder's, after deploy: not done.

Threat model, one test group each: made only by the signed-in person (forged forms, `GET`); key shown once; no other account's key listed, revoked or learned (list shows only own; one answer for every refused id); revoked key refused on the next request over `/mcp` and `/v1`; suspended account makes no key (`403`), its keys refused, `/keys` redirects; a session gives nothing at `/v1` or `/mcp`, and a key (as `Authorization`) gives nothing in the app; a key name is escaped on the answer and the list.

## How to verify
```
scripts/deploy-guard && scripts/infra-guard        # ok
shellcheck scripts/*                               # ok
npx tsc --noEmit -p .                              # ok
npx vitest run --project workers     # 20 files, 668 tests pass (13 new in my-keys.test.ts, 1 new in takedown.test.ts)
npx vitest run --project smoke       # 63 tests pass (3 new failing cases)
npx vitest run --project view        # 11 files, 397 tests pass
npm run test:browser                 # 10 files, 83 tests pass (6 new: keys.test.mjs)
scripts/work-check lint              # ok
```

## Existing tests and guards changed
- `workers/api/test/my-pages.test.ts`: "You have no pages here yet" became "Connect an agent to publish your first page" (the contract changes that sentence). In "escapes a title everywhere it is shown…", the set of tags gains `nav` (the new header), and the links check now says the first two links are exactly `/pages` and `/keys` (the header) before applying the unchanged check to every other link: each is `https://speck.page/a/<26 chars>` and their count equals the number of pages. Nothing a title can write is checked less.
- `workers/view/browser-test/my-pages.test.mjs`: the same empty-list sentence, in two places.
- `workers/api/smoke-test/smoke.test.mjs`: one new expected line and three new failing cases; no existing case changed.

## Limitations and follow-ups
- Not done: criterion 6 (the founder's, after deploy), including the Claude app's custom connector. Unverified still: that Anthropic's requests carry neither `Origin` nor `Sec-Fetch-Site` (R-0010 §4.2); if they do, the key is treated as absent at `/mcp`.
- The browser test carries a third copy of the stand-in GitHub (about 40 lines, as in the T-0064 note); a shared module is still a cheap follow-up.
- Reloading the page that shows a new key makes (after the browser's resubmit warning) another key. The page says not to reload. A key cannot be renamed or shown again; the person revokes it and makes another.
- Before merge, the T-0065 reviewer's production check still applies: `SELECT DISTINCT f.artifact_id FROM takedowns f JOIN links l ON l.artifact_id = f.artifact_id WHERE f.created_by = 'founder' AND f.undone_at IS NULL AND l.revoked_at IS NULL` (the fix makes such a page takable down regardless).
- Nothing was pushed, deployed or sent to production, GitHub or Cloudflare.
