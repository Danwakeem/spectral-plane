# T-0111 result

## What was built

- **`/next/access`** (the keys and agents page, renamed Access): keys by name, when made and In use or Revoked; agents allowed, by name and when; Revoke for each, after a confirmation. **Make a key is a plain form post to today's `POST /keys`**, which shows the key once; no key is in any JSON answer or in the app's memory. A failure to read the agents shows one message and leaves the keys alone.
- **`/next/account`**: display name (set, or empty to clear), picture (use the provider's, remove), ways to sign in with Remove (after asking), **Add a way as a plain form post to `POST /account/add/<provider>`**, the matching switch, the notice of a way added by address with Dismiss, and Sign out (the plain form). Removing the way the session came in by ends the session and goes to `/?signin=way-removed`.
- **Search on `/next/pages`**: a box above the tabs (a plain GET form: `?q=` is in the address, survives reload and Back). The loader asks `GET /_api/pages?query=`; the tabs' counts follow it; a miss says so and offers Clear; an empty or over-long text shows one plain message. No timer.
- **Top bar**: Access and the person menu's Account link go to the new screens (laptop and phone menu).
- **`/_api/` routes** (11 new, thin adapters over existing capabilities, under T-0107's rules): `GET keys`, `POST keys/revoke`, `GET agents`, `POST agents/revoke`, `GET account`, `POST account/name`, `account/picture`, `account/picture/remove`, `account/ways/remove`, `account/matching`, `account/notice/dismiss`; and `query` on `GET /_api/pages`. Table in `workers/api/README.md`.
- **Carried suggestions**: S1 (the lint now refuses `setTimeout`/`setInterval` as a member of any object, a computed member, or a destructured name; checked, see below), S3 (README says the body check comes first, so a wrong-Origin POST with no session is 403), S5 (`@eslint/js` is in no `package.json` or in the lockfile: nothing to remove). Others left.

## Deviations from the contract, and why

1. **`listMyPages` gained an optional `query`** (core `capabilities.ts`, `store.ts`; `workers/api/src/store.ts`). The contract says to filter "through `listArtifacts`' `query`", but `listArtifacts` needs a key principal, and a session has none; making one in the adapter would put authorization in the adapter. So the 1-to-100-character rule is one shared helper (`queryWords`) used by both capabilities, and `listMine` takes the same `words` and the same `instr` condition as `list`. No existing rule changed; with no `query`, the SQL is as it was.
2. **Three assertions of T-0107's browser test changed** (`app-react.test.mjs`: the Access and Account links' `href`, from `/keys` and `/account` to `/next/access` and `/next/account`). The contract requires the links to move, so those assertions could not stay. No other existing assertion was touched.
3. **No flag lookup** (FDN-063). There are no flags on main now (T-0109): Account always has the profile card and Add offers every provider set up here.
4. **A new test fixture** `workers/view/test/fixtures/react-access-api-entry.mjs` (the picture host answered, a test-only `/__allow` route as in `oauth-api-entry.mjs`), so I did not edit the T-0107 fixture.
5. **shadcn CLI**: `npx shadcn add input label` emitted `import { cn } from "cn"` and added a package named `cn` to `package.json`. That is not our helper, and I did not take it: I reverted `package.json` and the lockfile and pointed both files at `@/lib/utils`. No dependency was added. `Label` comes from the `radix-ui` package we already have.
6. Pages layout: the tabs moved from beside the title to their own row below the search box (the contract puts the search above them).

## Commands run (in the worktree, last commit)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | pass |
| `npm run check` (both tsc projects) | pass |
| `npm run lint:react` | clean |
| `npm run build:app` | pass |
| `npx vitest run --project workers` | 38 files, 1126 tests pass (14 new, in `app-access-account.test.ts`) |
| `npx vitest run --project view` | 14 files, 407 pass |
| `npx vitest run --project smoke` | 159 pass (includes 6 new failing-case mutations and 2 new passing steps) |
| `npx vitest run --config vitest.browser.config.ts` (`npm run test:browser`) | 27 files, 291 pass, 3 skipped (not mine); 19 of them are the new file |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 552 pass, 0 fail |
| `scripts/work-check lint` | ok |

The tests exercise this worktree's code: I removed the form token from `revokeMyKey`'s input in the adapter and the workerd test "revokes a key and the key stops working" failed (13 of 14 pass); restored. A smoke run took 394 s under load and passed.

**Rebuilt on main (T-0109, FDN-063).** Branch `t-0111-clean` from origin/main 3513d1f; no conflicts. Flag leftovers removed from my test, fixture, browser test and README; counts above are from main. Also passing: tsc, `npm run check`, `lint:react`, shellcheck, `deploy-guard`, its test (552), `work-check lint` (106).

## Evidence per acceptance criterion

1. **Access and Account do what the old pages do.** Browser tests: make a key with the plain form (today's page shows it once, with today's policy string; the key works; the app's JSON and shell bodies never hold it), Cancel changes nothing, Revoke ends the key and the row says Revoked; five keys in use removes Make a key until one is revoked; agents listed as text (a name with markup draws as text), revoke asks first, the agent's token is refused at `/mcp` and the other agent works; name set (shown in the avatar menu, markup as text), refused (the core's words) and cleared; picture used (the browser loads our own `/account/picture/<id>`) and removed; Add Google is a form post to `/account/add/google` and the browser leaves for the provider; a way is removed after asking; matching off and on; removing the way the session came in by sends the person home with the session gone; Sign out from Account.
2. **Search.** Browser tests: finds by title words (any case), keeps `?q=` through reload, Back and Clear, a miss says "No pages match your search", `"   "` and 101 characters give the plain message, empty shows everything, Archive keeps the search.
3. **Refusals.** `app-access-account.test.ts`: for each of the 8 new POST routes, 22 refusals each (no session; a gone session; no, foreign, suffix, `null` Origin; form type; `text/plain`; `Sec-Fetch-Site` same-site and cross-site; a bearer key with and without a cookie; bad JSON; an array; over 2,048 bytes; no, empty, wrong or array form token; another person's token either way round; a GET), and the database rows, grants and the key's working are identical afterwards. Every read refuses a bearer key and no session. No JSON answer holds a key, a hash, a session token, a form token, another account's id, name or key, an email hash, or the provider's picture address (asserted on each GET answer).
4. **CSP and old pages.** Zero violations in every browser test (the watcher is the T-0107 one). `/`, `/pages`, `/keys`, `/account` keep `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` (asserted in the workerd and the browser tests); no policy line changed. All existing tests pass; the only existing assertions changed are the three in deviation 2.
5. Commands above. After merge: the deploy's smoke, and the founder's use of the three screens (below).

S1 plants, each run through `npm run lint:react` and then removed: `g.setTimeout(...)` on a `globalThis` parameter, `g["setInterval"](...)`, `const { setTimeout: t } = globalThis` and `const d = setTimeout` each exit 1; a plain object property named `setTimeout` exits 0, as it should.

## Screenshots (`screenshots/`)

`access-desktop-light.png`, `access-desktop-light-agents.png`, `access-desktop-light-arcade.png`, `access-revoke-confirm.png`, `access-phone.png`, `account-desktop-light.png`, `account-ways.png`, `account-desktop-dark-arcade.png`, `account-phone.png`, `pages-search.png`. (They were taken from the test run, so they show the test's data.)

## Threat model

- **Publish keys.** Revoke is session-only with the exact `Origin`, JSON, the form token and no `Authorization`; another account's key is 404 and keeps working. A new key is made only by the old server-rendered form and shown only by that page; `/_api/` never returns, logs or holds one (`bodies` of every `/_api/` and `/next/` answer are searched for the keys in the browser test).
- **Account changes** reach only the session's own person under the same checks; removing the last way stays refused (`outcome: last`), the house way and a held session are the core's.
- **Script on the app's origin**: only our built files; every name, agent name, label and title is drawn as text (`dangerouslySetInnerHTML` is linted out). Policies unchanged.
- **Take-down and the public viewer** were not touched.

## What is unverified

- Production: the deploy's smoke and the screens on speck.page (the smoke runs with no session, so it sees only the no-session answers for the new addresses).
- Real Google and GitHub Add flows (the browser test stops at the form post leaving for a stand-in); real agents through the Allow page (a test-only route makes the grant).
- Phone touch targets: follow-up done. Buttons, inputs and link-buttons of Pages (search box, Search, Clear, Make a key), Access (name field, Make a key, Revoke) and Account (Save, name field, picture buttons, Remove, Add, Turn on/off, Dismiss, Sign out) are `max-md:h-10` (40 px). The phone browser test measures every visible button, input and link-button in `main` on Pages, Access and Account (none under 40 px). Revoke and Remove rows are not on screen in that test (empty lists), so they are covered by the class only.
- After a change, the status line appears when the action answers and the list refreshes a moment later (the router revalidates): the tests wait for the value.
- The old server-rendered pages still link to each other (`/keys`, `/account`); the shown-once key page's "Back to your keys" goes to `/keys`. The cut-over is B5.

## Proposed `AGENTS.md` text (not applied)

Code map row (extend T-0107's): `workers/api/app/` also holds the Access and Account screens; their `/_api/` routes are in `workers/api/src/app-react.ts`, one case each over a `listMy…`, `revokeMy…` or account capability. Test table: "The React app's Access, Account and search" | `workers/api/test/app-access-account.test.ts` (workerd) and `workers/view/browser-test/access-account-react.test.mjs` | `npx vitest run --project workers`, `npm run test:browser`. Note for adding a screen: a change that creates or shows a secret (a key) stays a plain form post to a server-rendered page.

## Founder proof

2026-12-16, the founder: "Look over Access and Account looks great".
