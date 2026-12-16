---
id: R-0022
task: T-0146
title: Page templates, a Browse tab, and the board as the first template
author: architect
date: 2026-12-16
revision: 4
status: design (records the founder's decisions of 2026-12-16; proposals for what they need; one question open)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0022 Page templates, a Browse tab, and the board as the first template

**Revision 4.** The founder answered the eight questions of revision 2 on 2026-12-16 and refined decision 3 the same day (§0, decision 9). This revision records them as decisions and works out what they need. Everything after §0 is a **proposal** unless it cites the founder. Facts about today's system cite `path:line`. The board's own source is not in the repository; it is cited by file name (`page.js`, `mkstate.js`, `gen3.js`).

## 0. Founder decisions, 2026-12-16

1. **Templates live in the repository.** "That's fine."
2. **A copy is public or private, by choice.** "Whenever you copy, you should be given the option to make it public or private."
3. **A link gives view only, on every page.** "Anyone with a link should be able to view the board, but should not be able to edit the state of a page. That should be true regardless of if you're looking at a board or any page. You should be explicitly invited to edit a page to be able to change anything about the state or really the design. You should only be able to view if you have the link, and then only be able to edit if you own or are explicitly invited to edit the page."
4. **No agent guide.** "I don't think we have to worry about agents learning to run a copy of these pages. … we'd have another tab called Browse, and that's where you would look at all these templates. So you would click on a template and there would be no agent involved. It would just create a page using that template." The `template` field on `get_artifact`, the guide and the starter prompt are dropped.
5. **No landing page.** "my goal here is to have a way to clone a page template. So this board is no different from any other page you could create in Spectral."
6. **The board keeps its data in state.** "The board's data should for sure be state, just like the Spectral Plane board that we're using is."
7. **The founder alone adds templates.** "I want to be the only one to add a template. I want this browse page to be a curated list of pages, not something that a bunch of people contribute to, at least not yet." A template is added only with the founder's explicit go-ahead for that template, not on agents' merge authority.
8. **Integrations stay in the backlog.**
9. **Refining 3: visitors may change data where the owner allows it.** "The view only by link, where you have like a page that has state that you do want anonymous visitors to interact with, is a good point. I just don't want to make the public private selection more complicated, but maybe it's worth it to have like a option to say anonymous visitors can edit the data on this site or something like that. I think a little checkbox next to the make it public option with the editing of data is simple enough that it won't be too confusing to somebody looking at it." So view only by link is the default on every page. A public page has a setting, off by default, that lets anonymous visitors change the page's data (its state), never its design. §2.1 works it out.

## 1. What a template is

A template is a first-party bundle in the repository, deployed with the API Worker: `id`, `version`, title, description, page HTML, starting state, and a preview picture. Proposal: one TypeScript module per template in `packages/core/src/templates/` and a list `TEMPLATES`, shipped inside the Worker the way the look's words are (`packages/core/src/look.ts`); the picture is a file of the React app's build, served from `/_app/assets/` (`workers/api/README.md:218`). No new resource.

**Adding one** (decision 7). Proposal: the contract of any task that adds a template quotes the founder's go-ahead for that template by id. The reviewer fails the task without it. A CI check that fails when `packages/core/src/templates/` changes without that line would make the rule hold mechanically. That is tooling, so it is a suggestion, not part of the slice.

**"Use this template"** makes a **copy**: a new, ordinary page owned by the person, with its own id, link, versions, state, visibility, comments and folder place. It is made through the store's create path, with the same title, HTML and limit checks as a publish (`packages/core/src/capabilities.ts:341-361`, `capabilities.ts:379`), at the visibility the person chose, and then the starting slots are written as `setState` writes them (`capabilities.ts:834`). `publishArtifact` itself is not reused, because it refuses `visibility: "public"` from a key (`capabilities.ts:335`).

**When the template changes later**, a copy does not. It has its own HTML and state, and updating a page never touches its state (`workers/api/README.md:467`). New copies get the new version.

**State layout** (decision 6): one card per slot (`card.<id>`), plus a `board` slot with the title and lanes. It fits today's limits of 2,048 bytes a slot and 100 slots a page (`capabilities.ts:31-32`). The founder's board has 39 cards of 149 to 784 bytes each.

**Making the layout plain without a guide** (decision 4). This is optional. The board's HTML can carry a short visible note, "How this board stores its cards", inside a closed `<details>`. Any agent the person asks for help then reads it with `read_artifact`, as content.

## 2. A link gives view only (decision 3)

**What exists today.**

- **Guest writes.** The viewer's `POST /s/<linkId>` calls the core's `writeState` with no key (`workers/view/src/index.ts:126-131`, `capabilities.ts:951`). A guest changes the value of any existing slot of a public page. A guest never creates or removes a slot. A page takes at most 200 guest changes a day (`capabilities.ts:36`, `workers/api/README.md:466`).
- **Agents are taught to build pages that write.** `publish_artifact`'s description tells agents that a page's script "reads and changes" its state with `fetch` on `/s/` (`workers/api/src/mcp.ts:106-109`). Its example has a "Take it" button that writes (`packages/core/src/state-example.ts:1-22`), and `workers/view/browser-test/state.test.mjs` runs that example.
- **Where a page can reach `/s/`.** The chat view lets a page reach `/s/` (`packages/core/src/preview-policy.ts:10-17`). The app's own frame allows no network at all (`preview-policy.ts:21-34`).
- **What the smoke checks.** `scripts/smoke` checks a guest change, a conflict, a repeat, a refused create, a null value and a bad body (`scripts/smoke:1313-1347`).
- **Who relies on it.** Every agent-built page with a vote, a checklist, a form or a "take it" button. The executive's read-only production query (2026-12-16) found guest changes outside smoke pages on three of the founder's pages (§2.1).

**Why a browser cannot prove "owner" on `speck.page` today.** The viewer has no session. The session cookie is `__Host-session` on `app.speck.page`, `SameSite=Strict` (`workers/api/src/app.ts:45`, `app.ts:115`), so `speck.page` never receives it. The page also runs sandboxed with an opaque origin, and its requests carry no cookie (`workers/view/src/index.ts:122-124`). Anything the page sends to `/s/` is therefore anonymous.

| Option | What a person can do | Cost |
| --- | --- | --- |
| **a. The public link is read-only.** State changes come only with a key (the owner's agent) and later from the signed-in app | View with the link. The owner edits through their agent | Small, one build. Interactive pages stop saving visitors' clicks until the owner ticks decision 9's box (§2.1); the data already saved stays |
| b. An edit view in the app for the owner | The owner clicks and types in their own page at `/pages/<id>`. The page's script talks to the app shell, which writes with the session | A message bridge between page and shell, and a small state SDK: its own design (like the comment pick, R-0019). It also gives private pages their state (§3) |
| c. Invited editors (R-0020) | The owner invites people. "Edit" includes setting state (`docs/research/R-0020-sharing-visibility-organizations.md:286`) | Needs R-0020's grants and invites. It reuses b's bridge |

**Proposal: a now, with decision 9's setting, as its own build (risk: boundary), before templates; then b; c with R-0020's invites.** a makes "link = view only" the default on every page. The setting (§2.1) gives visitors' clicks back where the owner wants them. b and c later give editing to exactly the owner and invited people.

### 2.1 "Visitors can change its data" (decision 9)

All of this is proposed.

- **Where it is stored.** One add-only, nullable column, `artifacts.visitor_edits` (NULL is off, `'on'` is on), in migration `0023`. It sits beside `visibility`, which migration `0021` added the same way (`workers/api/README.md:383`). Code deployed before the migration never reads the column.
- **Who can turn it on.** Only a signed-in person in the app, for their own page: the same rule as making a page public (`capabilities.ts:2635`, `workers/api/README.md:388`). No key, `/v1` route or MCP tool can set it, and a revision ignores any such field.
- **Restricted pages.** It has no effect on a restricted page, because the viewer does not serve one. Making a page private turns the setting off, so making it public again never quietly reopens it.
- **What it does.**
  - On: the guest path works exactly as today, including the 200-a-day cap (`capabilities.ts:36`).
  - Off: `writeState` refuses a guest change with one fixed answer, `refused` (the viewer maps it to 403, `workers/view/src/index.ts:98`), and nothing is written.
  - The check runs in the same D1 batch as the write, as the live-link check does (`workers/api/README.md:466`), so switching it off cannot race a write.
  - Reads are unchanged.
- **Where the checkbox appears.** Under every "public" choice the app offers, unticked:
  - The confirmation of **Make public…** on one page.
  - The template copy dialog, enabled only while Public is chosen.
  - On a page that is already public, one menu item: **Let visitors change data…** / **Stop visitors changing data**.
  - Not on bulk **Make public…** (`workers/api/README.md:697-701`): pages made public in bulk stay view only, and the owner turns the setting on per page.
  - Not on the New pages default: every new page starts with it off. This keeps the public/private choice as simple as the founder asked.
- **Exact label:** "Anyone with the link can change its data". **Warning, one sentence:** "They can change what the page saves, such as ticks and votes, but not how it looks."
- **Existing pages at the migration.** The executive's read-only query on 2026-12-16 found guest changes outside smoke pages on three of the founder's pages:
  - "Spectral Plane: founder task list" (10 changes, the last on 12 Dec);
  - "Wish list (test copy)" (3);
  - "Spectral Plane: founder inbox" (1).

  **Proposal: off for every existing page.** The founder ticks the box on the task list (and the inbox, if wanted) right after the deploy. Reasons:
  - It is the default the founder chose.
  - Turning it on because of past guest changes would keep the box ticked on a test copy that no longer needs it.
  - A migration that names page ids would be special code that is never reused.

  The cost is that, between the deploy and the tick, a click on the task list is refused. The release note names the three pages.
- **What agents are told.** `publish_artifact`'s and `set_state`'s words (`workers/api/src/mcp.ts:106-109`) say that a page reads its state, and that its own buttons save for visitors only when the owner has allowed it in the app. The read answer of `GET /s/` gains `"visitorsCanChange": true|false`, so a page can show itself read-only before anyone clicks. A refused change answers 403 with `error.code "refused"`. `STATE_PAGE_EXAMPLE` (`packages/core/src/state-example.ts`) checks the field: with it false, it hides the button and says "View only".

## 3. Private copies (decision 2)

**Why a private page has no state today, in plain words.** It is not a storage limit: the data could be saved. A private page is shown only inside the app, in a sealed frame that may not make any network request, because the page's script is untrusted code running next to your signed-in app. A page fetches its state over the network from its public link, and a private page has no working public link. So there is no safe road yet from the page to its data. Build 3 builds that road through the app.

A restricted page has no state today. The viewer does not serve it (`workers/api/README.md:385`), and the app's frame allows the page no network (`preview-policy.ts:21-34`). A private board would show no cards. A private copy of the board needs the app's view to give the page its state: the read half of option b. So:

- **Proposal:** the copy dialog always shows both choices, Public with the §2.1 checkbox under it (unticked). **Private is enabled for a template only when the template needs no state, or once b has shipped.** Until then, for the board, Private is shown disabled with one line: "Private boards need the app's state view, coming next." Nothing silently makes a private board that shows no cards.
- The alternative is to build b before templates and offer both from day one. That is a larger first slice, and the founder chooses (§7).

## 4. The board as the first template

- **No project data.** The title is "Board", and the page has no Spectral Plane wording in its `<title>` or share metadata (`gen3.js`). Two example cards say how the board works.
- **Lanes come from the `board` slot**, not from fixed `<section>`s written by `gen3.js`. The defaults are Backlog, Figuring out, Waiting on you, Working on, Done. "earlier ones: ask the executive" (`page.js`) becomes "ask your agent".
- **It keeps what works:** drawing with `textContent` only, the 30-second poll while the tab is visible and on return, the refresh button, and an open dialog that stays open across a redraw (`page.js`).
- **The page only reads state.** It never writes, so it works the same with the setting on or off. Copies start with it off.

## 5. Security boundaries

- **Publish keys:** "Use this template" is a session capability. It never makes, shows or needs a key.
- **Take-down:** a copy is an ordinary page and is taken down and put back as any other (`capabilities.ts:769`).
- **What the public viewer serves:** templates change nothing in the viewer. Build 1 narrows the viewer: guest writes are accepted only on pages whose owner turned the setting on, in the app. The read path and its policy stay (`workers/view/src/header-constants.ts:22`).
- **Making a page public:** only a session can ask for public today (`capabilities.ts:2635`). A key publishes public only when the person set new pages to public (`capabilities.ts:338`, `workers/api/README.md:387`). The copy capability is a session capability, so this holds.
- **Templates by other people:** not now (decision 7). A template's script runs on every copy, so it would need its own design, moderation and a take-down for templates.

## 6. Integrations (backlog)

The shape is a source that feeds a page's state, on a schedule or on a webhook. It needs stored credentials for other services (a boundary as sensitive as publish keys), scheduled Workers (the API Worker already has two crons, `workers/api/wrangler.jsonc:33`, on Workers Free, `infra/MANUAL.md:76`), and probably more room in state. Any paid plan or API is a founder decision first (FDN-006, AP-025). Until then, the person's own agent, with its own connectors, can feed a page with `set_state`.

## 7. Build order and first slice

No new cloud resource, binding or charge in any build.

**Build 1: view only by default, and "Anyone with the link can change its data"** (risk: boundary; before templates).

- **Migration** `0023_visitor_edits.sql`: `artifacts.visitor_edits`, nullable, add-only (§2.1).
- **Core.** `writeState` refuses a guest change unless the page is public, live and has the setting on, all checked in the write's D1 batch. The refusal is `refused`, which the viewer maps to 403 (`workers/view/src/index.ts:98`). `viewState` adds `visitorsCanChange`.
- **The setting.** `setMyPageVisibility` takes an optional `visitorsCanChange` for a public page. Making a page restricted clears it. The setting goes through the existing route `POST /_api/pages/visibility` (`workers/api/README.md:388`), so there is no new route. `GET /_api/pages` and `/_api/pages/<id>` gain `visitorsCanChange`.
- **The app.** The checkbox and the warning in **Make public…**, and the menu item on a public page (§2.1).
- **Agent words.** `publish_artifact` and `set_state` (`mcp.ts:106-109`) and `STATE_PAGE_EXAMPLE` change as in §2.1. Docs go in `workers/api/README.md` (Page state, Restricted pages) and the viewer's README.
- **Tests:**
  - workerd: `workers/api/test/guest-state.test.ts`, `limits.test.ts` and `restricted-pages.test.ts`. The setting on and off, the cap with it on, a key that cannot set it, making a page private clears it, and the rollback check that old code ignores the column.
  - Viewer: `workers/view/test/state.test.mjs` (403 `refused`).
  - Chromium: `workers/view/browser-test/state.test.mjs` (the example shows "View only" with the setting off and saves with it on) and `restricted-pages.test.mjs` (the checkbox).
  - `npm run lint:react`.
- **Smoke.** Its own page, published with the `e2e` key, has the setting off: a guest read works, and a guest change is refused and changes nothing. The setting can be turned on only in a signed-in session, which the smoke does not have. So "on" is checked on one standing page the founder makes public once with the box ticked, whose link is a CI secret: a guest change to its one slot saves. Proposal: the step fails if the secret is missing. Each step has a passing and a failing case in `workers/api/smoke-test/smoke.test.mjs`.

Criteria:
1. On a public page with the setting off, `POST /s/<linkId>` is refused (403, `refused`) and changes nothing. `GET` works as before and says `visitorsCanChange: false`.
2. With the setting on, a guest change saves as today, up to 200 a day.
3. Only the signed-in owner can turn it on, from **Make public…** or the page's menu. A key, `/v1` and MCP cannot. A restricted page refuses guest changes whatever the column holds, and making a page private turns the setting off.
4. Every existing page starts with it off. The founder can turn it on for the task list in the app, and its ticks save again.
5. An agent's `set_state` with a key works as before, and a page sees the change on its next read.

**Build 2: the Browse tab and the board template.**

- **Screen `/browse`.** Proposal: the founder calls the tab "Browse", and the address should read like the tab. A **Browse** link goes in the top bar beside Pages. The grid has one card per template (picture, title, description). Clicking a card opens a dialog with Public (and the §2.1 checkbox under it, unticked) or Private (§3) and **Make my copy**, then lands on the new page in the app.
- **Capabilities** `listTemplates` (session) and `copyTemplate` (session and form token) in `capabilities.ts`, exported from `index.ts`.
- **Routes** `GET /_api/templates` and `POST /_api/templates/copy` `{csrf, templateId, visibility, visitorsCanChange}` in `workers/api/src/app-react.ts:211`, under every `/_api/` rule (`workers/api/README.md:220`). `/browse` joins `SCREENS` (`app-react.ts:491`). That is two capabilities and two routes.
- **The template** `packages/core/src/templates/board.ts` (§4).
- **No MCP change and no migration** (Build 1's column is reused). The copy's own HTML says what it is.
- **Tests:** `workers/api/test/app-templates.test.ts` (workerd: the rules, limits, unknown id, a key refused), `workers/view/browser-test/browse-react.test.mjs` (Chromium: browse, copy as public, the board shows its example cards at its link, phone and laptop, light and dark, no policy violation), `npm run lint:react`, and a `scripts/smoke` step (both routes refuse no session, a stranger's `Origin` and a key).

Criteria:
1. A signed-in person opens Browse, picks the board, chooses Public and gets a new page of their own in Pages. Its link shows the five lanes and the example cards. With the box unticked it refuses guest changes; ticked, it accepts them.
2. Private is offered. For the board it is disabled with its one line until Build 3 ships (or enabled, if the founder chooses to build Build 3 first).
3. Their agent, with their key, changes a card with `set_state`, and the open board shows it within about 30 seconds without a reload.
4. Signed out, `/browse` sends the visitor home as `/pages` does.

**Build 3: the owner's state in the app** (option b; needs its own short design first). It is less urgent now: the founder's task list works again once the box is ticked on it. The app's page view gives the page its state through the shell, which enables private boards and lets the owner click and type in their own pages. Invited editors (option c) follow with R-0020's invites.

**Proposed order: 1, 2, design of 3, 3.**

## 8. Still open

- **For the founder:** ship Browse (Build 2) with Private disabled for the board until Build 3, or build 3 first so a private board works on day one? *Proposal: Browse first, with Private disabled and saying why.*
- **For the founder, at Build 1's deploy:** tick the box on "Spectral Plane: founder task list" (and the inbox, if wanted); until then its ticks are refused.
- **For the executive:** does changing an existing template also need the founder's go-ahead? Proposal: yes, the same rule as adding one.
- **For the design of Build 3:** the bridge between page and app shell, and a small state SDK that works both on `speck.page` and in the app.

## Not verified

- The three pages with guest changes come from the executive's query; I did not run it.
- Workers Free limits for integrations (§6) were not re-read.
- The board sizes come from a scratch run of the board's scripts on the data given to this task.
