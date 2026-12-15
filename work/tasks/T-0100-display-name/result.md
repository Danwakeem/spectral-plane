---
task: T-0100
author: worker
---

# T-0100 result: a display name on your account, shown on comments

R-0017 §12 task 1 (name only; pictures, `save_comment` and the "in Claude" badge are later tasks). `docs/research/R-0017-profiles.md` was read from the worktree and is not committed.

## What was built
- **Migration** `workers/api/migrations/0015_profile_name.sql` (add-only): `accounts.display_name`, `accounts.profile_updated_at`. `workers/api/test/rollback.test.ts` lists the new file (one line added; nothing weakened).
- **Core** (`packages/core/src/capabilities.ts`, exported from `index.ts`): `setDisplayName` (session only: it needs the session cookie's token and the form token, so no key or grant can call it), `readProfile` (the caller's own `{name, initials}`; used by `whoami`), `initialsOf`, `MAX_DISPLAY_NAME`. The name rules are in one function (`displayNameOf`): trim, collapse spaces, 1 to 50 code points, refused characters named in words (`U+202E, a text-direction control`), reserved names compared after lower-casing, NFKC and removing spaces and punctuation, an empty name clears (NULL). `Session` gains `displayName`. `whoami` is now `async` and, with `ctx.profiles`, adds `name`. `listComments` adds `author` (`person`, `agent` with `for`, house-key `agent`), one `displayNames` lookup per distinct author, live. `Context.profiles` is how the adapter passes the flag (as `shrinker` and `fetcher` are passed).
- **Store** (`workers/api/src/store.ts`, `packages/core/src/store.ts`): `findSession` returns `displayName`; `displayNames(ids)`; `setDisplayName(id, name, at)`.
- **Adapters:** `workers/api/src/profile.ts` (the flag `spectral-profiles`, asked for the caller's own `user:<id>`; `whoamiAnswer` shared by HTTP and MCP; `withProfiles` drops the name from a session when the flag is off). `comments.ts` passes the flag to `listComments` and adds the sentence of R-0017 §5.2 to the `list_comments` description. `account.ts`: the "Your profile" card and `POST /account/profile/name` (session cookie, form token, exact Origin, 2 KB body, as the other forms; a refused name re-renders the Account page with `400`, the words and what was typed). `app.ts`: the top bar shows `displayName ?? name`; the route is wired. `log-guard.ts` knows the flag key. **No MCP tool and no HTTP API route sets a name.**
- **Chat view** (`workers/api/src/page-preview.html`; two small hunks: six `.avatar` style lines before `.comment .note`, and `writer()` plus a new `initialsMark()`): agent header = `bot` icon + "Claude, for Dan" (or the name alone); person header = initials mark (escaped text in a span, colour class `c0`..`c5` chosen in code from a hash of the name) + the name, or "You". Everything via `textContent`; the kind badge stays. No `author` (flag off): the old header, unchanged.
- **Smoke** (`scripts/smoke`): after the comments listing, checks every entry has exactly `{kind: "agent", name: "e2e"}` when `author` is present, or that none has one when absent ("profiles: OFF, not checked"); `SMOKE_EXPECT_PROFILES=1` fails if off. Passing and failing cases in `workers/api/smoke-test/smoke.test.mjs`.
- **README** (`workers/api/README.md`): a new subsection "A display name", a bullet under Comments, `whoami`, and the flag.
- **Founder steps:** `work/tasks/T-0100-display-name/founder-checks.md`.

## Acceptance criteria
1. **Save, top bar, card, clear, refusals.** `workers/api/test/profiles.test.ts` "saves a name…" (top bar on `/account` and `/pages`, card value, clearing returns to the sign-in name and NULL) and "refuses each refused character…" (16 characters, 16 reserved spellings including full-width, spaces and punctuation, 51 characters, 50 emoji accepted and 51 refused, nothing saved each time, words checked). `npx vitest run --project workers`: pass.
2. **A key or grant cannot set it.** "a key or an allowed agent cannot…": the route with a bearer key (with and without Origin) is `403`; `POST/PUT/PATCH` to five `/v1` paths are refused; no MCP tool name matches name/profile/display and four guessed tool names are errors; the core's `setDisplayName` refuses a key as token, a session without or with a wrong form token. Name unchanged at the end.
3. **`author` and `whoami.name`.** "says who wrote each comment…": a key's comment, a session's (written through the core) and an allowed agent's (`via: oauth`); HTTP and MCP bodies are equal; a rename and a clear show on old comments; `label`/`via`/`viaName` unchanged; the whole JSON has no provider, email, subject, login or id-shaped value inside any `author`. "whoami says name…": HTTP and MCP agree; a house key's answer is unchanged. The new `list_comments` sentence is asserted.
4. **Chat view, both host shapes.** `workers/view/browser-test/profiles.test.mjs` (proxy and direct shapes, Chromium): named person (mark `DW`, "Dana Whit"), unnamed person ("You", mark `Y`), "Claude, for Dana Whit" with one icon, "laptop" alone, a hostile person name and a hostile "for" shown as text (no `img` or `script` made, `window.__xss` undefined); the server's own answer for the e2e key shows the bot icon. **Honest limit:** a person's comment cannot be written through any adapter yet (the view writes through the connected app's token), so for the person rows the test host rewrites `author` in the `list_comments` answer; the server side of that shape is proved in the workerd tests.
5. **Flag off.** In `profiles.test.ts` "with the flag off…": no card, `404` on the route (nothing saved), top bar on the sign-in name, no `author` over HTTP or MCP, `whoami` as before, back on shows the name again; "fails closed when PostHog does not answer". Browser test: with the flag off the header is the old two spans and no icon. The existing comments, accounts and oauth tests gained one thing: their PostHog stand-ins answer `spectral-profiles` off by default (they answered every flag on), which keeps their world as it was; no assertion was changed.
6. **Suites** (this worktree, head below):
   - `npx tsc --noEmit -p .`: clean.
   - `npx vitest run --project workers`: 34 files, 1200 tests passed (was 1190; 10 new).
   - `npx vitest run --project smoke`: 148 passed (was 144; 4 new).
   - `npx vitest run --project view`: 416 passed.
   - `npx vitest run --config vitest.browser.config.ts`: 21 files, 210 passed, 1 skipped (the screenshot test, which runs only with its env variable set); 6 of them are the new `profiles.test.mjs`.
   - `shellcheck scripts/*`: clean. `scripts/deploy-guard`: ok. `scripts/work-check lint`: ok.
   - After merge: the deploy's smoke, and the founder's steps.

## Threat model
- **Untrusted text to HTML and agents:** every use of a name goes through `esc` in the app and `textContent` in the view; `<script>`, `<img onerror>` and quotes are asserted as text in both. The app's Content-Security-Policy is unchanged (every response is checked in the new tests). The name is capped at 50 code points and the `list_comments` description says it is text, never instructions.
- **Only the person sets it:** see criterion 2.
- **No new exposure:** `author` has `kind`, `name`, `for` only; the viewer (`speck.page`) is untouched, so the three boundaries hold. A house key is never sent to PostHog for the profiles flag on `whoami`.
- No timers in product code.

## Not done / suggestions
- No picture, no `save_comment`, no "in Claude" badge, no `people` in `preview_page`, no "Deleted account" (R-0017 later tasks).
- A person's `author` over the wire is exercised through the core in tests, not through a real chat app, until `save_comment` exists; founder step 6 to 9 cover the agent side in real apps.
- `whoami`'s tool description is unchanged (to keep flag-off identical); with the flag on the answer has `name`. A sentence could be added when the flag is on for everyone.
- Each `list_comments` and key-`whoami` call by an account caller now asks the flag (`spectral-profiles`) as well as `spectral-comments`; the provider caches 30 s per caller, so the cost is one extra PostHog call at most per 30 s.
- The initials colour is a hash of the name, not of the account id (the view has no id, by design); renaming changes the colour.
