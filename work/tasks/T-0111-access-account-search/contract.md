---
id: T-0111
title: Access and Account in React, and a search box on Pages
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Build task B4 of `docs/research/R-0018-app-in-react.md` (§13, item 4) with the founder's decisions of 2026-12-15, plus the search box the founder asked for ("we should also have a way to search for a page"). After this task the founder uses `/next/access` (today's Keys and agents page, renamed **Access**) and `/next/account` in the look T-0107 built, and can type in a search box on `/next/pages` to find a page by title.

Read first: `AGENTS.md`; R-0018 §3.5, §3.6, §5 (all), §6, §10, §11, §12, §13 item 4, decision A5 a in §14; `DESIGN.md`; `workers/api/README.md`; `work/tasks/T-0107-app-shell-pages/result.md` and `verification.md` (suggestions S1 to S7); `work/tasks/T-0106-search-pages/result.md`; today's `keys`, `my-keys`, `account-page`, `profiles` and `profile-picture-account` tests, which define the behaviour to keep.

## Scope
- **`/next/access`** (founder: "rename the keys page to access"): the caller's keys and connected agents as today's `/keys` shows them, with Revoke for a key and for an agent, each asking for confirmation. **Make a key stays a plain form post to today's server-rendered page, where the key is shown once (A5 a); no key ever appears in a JSON answer or in the React app's memory.** The top bar's Access link goes here.
- **`/next/account`**: display name (set, clear), picture (use the provider's, remove), the ways to sign in with **Add a way as a plain form post to today's route** (it starts a sign-in flow, which stays server-rendered: D8, D9), remove a way where today allows it, and sign out. The top bar's person menu links here.
- **`/_api/` routes** for what those screens read and change, under T-0107's rules exactly (strict session cookie, form token, exact `Origin`, `Sec-Fetch-Site`, JSON content type, size limit, no `Authorization`, no CORS, the fixed JSON policy and header set). Each is a thin adapter over the existing capability in `packages/core/src/capabilities.ts` (AP-009); add no new authorization logic in the adapter and change no capability's rules.
- **Search on `/next/pages`**: a search box above the tabs that filters by title through `listArtifacts`' `query` (T-0106) on the server via the loader (the query lives in the address, `?q=`, so it survives reload and Back); the tabs' counts follow the search; an empty result says so; clearing returns the full list. No timer for debouncing (FDN-027): search on submit (Enter or the button), or on input through the router with no timer. A too-long or empty query behaves as T-0106's capability decides, shown as a plain message.
- Old `/keys`, `/account`, `/pages` stay exactly as they are (the cut-over is task B5). Sign-in, Allow, the join question, callbacks, error pages and the shown-once key page stay server-rendered with today's policy string.
- Look: shadcn components added with its CLI, T-0107's theme, both modes and both themes, phone layout; untrusted text (names, labels, agent names, titles) drawn as text only, never `dangerouslySetInnerHTML`.
- Carry these T-0107 review suggestions where cheap: S1 (the lint misses a timer reached through an alias such as `g.setTimeout`), S3 (a wrong-Origin POST with no session answers 403, say in the README which wins), S5 (remove unused `@eslint/js` if still unused). Leave the others and say so.
- Tests: workerd tests of every new `/_api/` route's refusals and that no answer holds a key, a key hash, an address or another account's data; browser tests of what a person does (revoke a key and see the key stop working; revoke an agent; set and clear a name; picture; search finds, misses and clears; phone menu reaches all three screens), waits on locators and events only; `scripts/smoke` steps that hold in production as the house key `e2e` with no session, each with a passing and a failing harness case.
- Docs: `workers/api/README.md`, `DESIGN.md` if the look gains anything. Proposed `AGENTS.md` text in the result only.
- **No feature flag** (FDN-063). Another task (T-0109) is removing all flags in parallel, and T-0110 adds screenshots to the Pages card: add no flag lookup, touch no flag code, and keep your change to the Pages card and `scripts/smoke` as small as the search box needs.
- Never change a file in another task's folder. Stage files by name. Do not modify `AGENTS.md`, `opencode.jsonc`, `.opencode/**`. Build a real `node_modules` in this worktree (`npm install`), never a link to the main checkout's.
- Out: screenshots (T-0110), og:image (B3), the cut-over (B5), the Comments page, `workers/view`, `infra/`.

## Threat model
- **Publish keys (boundary).** Revoking a key or an agent from a new adapter: another site must not be able to trigger it with the founder's cookie, and nobody may revoke another account's key. A new key is never returned by `/_api/`, never logged, never held by script. Test each refusal.
- **Account changes** (name, picture, removing a way to sign in) are reachable only by the session's own person, under the same checks; removing the last way to sign in stays refused as today.
- **Script on the app's origin**: only our built files; untrusted text as text.
- **Take-down and the public viewer** are not touched.

## Acceptance criteria
1. With a session: `/next/access` and `/next/account` do everything today's `/keys` and `/account` do, per the cases of the test files named above, with Make a key and Add a way as plain forms to the server-rendered pages (browser tests).
2. Search on `/next/pages` finds pages by title words, shows an empty result, clears, and keeps the query in the address (browser tests).
3. Every new `/_api/` refusal holds; no JSON answer carries a key or another account's data (tests).
4. Zero CSP violations; the server-rendered pages' policy string is unchanged; every existing test passes with no assertion changed; old `/keys`, `/account`, `/pages` behave as before.
5. `npx tsc --noEmit -p .`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `shellcheck scripts/*`, `scripts/deploy-guard`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass. After merge: the deploy's smoke passes and the founder uses the three screens on a laptop and a phone.

## Budget / stopping condition
About 220 tool steps. Checkpoint with a commit if you are near a limit (AP-023). Stop and report, without working around it, if: a screen cannot be built without a key reaching script; a needed component cannot pass the FDN-027 lint; the policy would need `unsafe-inline` or another origin; or a capability's rules would have to change.
