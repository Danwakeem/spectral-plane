---
id: R-0022
task: T-0146
title: Page templates, a Browse tab, and the board as the first template
author: architect
date: 2026-12-16
revision: 3
status: design (records the founder's decisions of 2026-12-16; proposals for what they need; one question open)
aps: [AP-003, AP-009, AP-017, AP-025]
---

# R-0022 Page templates, a Browse tab, and the board as the first template

**Revision 3.** The founder answered the eight questions of revision 2 on 2026-12-16 (§0). This revision records them as decisions and works out what they need. Everything after §0 is a **proposal** unless it cites the founder. Facts about today's system cite `path:line`. The board's own source is not in the repository; it is cited by file name (`page.js`, `mkstate.js`, `gen3.js`).

## 0. Founder decisions, 2026-12-16

1. **Templates live in the repository.** "That's fine."
2. **A copy is public or private, by choice.** "Whenever you copy, you should be given the option to make it public or private."
3. **A link gives view only, on every page.** "Anyone with a link should be able to view the board, but should not be able to edit the state of a page. That should be true regardless of if you're looking at a board or any page. You should be explicitly invited to edit a page to be able to change anything about the state or really the design. You should only be able to view if you have the link, and then only be able to edit if you own or are explicitly invited to edit the page."
4. **No agent guide.** "I don't think we have to worry about agents learning to run a copy of these pages. … we'd have another tab called Browse, and that's where you would look at all these templates. So you would click on a template and there would be no agent involved. It would just create a page using that template." The `template` field on `get_artifact`, the guide and the starter prompt are dropped.
5. **No landing page.** "my goal here is to have a way to clone a page template. So this board is no different from any other page you could create in Spectral."
6. **The board keeps its data in state.** "The board's data should for sure be state, just like the Spectral Plane board that we're using is."
7. **The founder alone adds templates.** "I want to be the only one to add a template. I want this browse page to be a curated list of pages, not something that a bunch of people contribute to, at least not yet." A template is added only with the founder's explicit go-ahead for that template, not on agents' merge authority.
8. **Integrations stay in the backlog.**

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
- **Who relies on it.** Every agent-built page with a vote, a checklist, a form or a "take it" button. Which live pages actually do is **not verified**. A read-only D1 query for pages with changes `by = 'guest'` answers that, and Build 1 runs it first.

**Why a browser cannot prove "owner" on `speck.page` today.** The viewer has no session. The session cookie is `__Host-session` on `app.speck.page`, `SameSite=Strict` (`workers/api/src/app.ts:45`, `app.ts:115`), so `speck.page` never receives it. The page also runs sandboxed with an opaque origin, and its requests carry no cookie (`workers/view/src/index.ts:122-124`). Anything the page sends to `/s/` is therefore anonymous.

| Option | What a person can do | Cost |
| --- | --- | --- |
| **a. The public link is read-only.** State changes come only with a key (the owner's agent) and later from the signed-in app | View with the link. The owner edits through their agent | Small, one build. Interactive pages stop saving visitors' clicks: the page's script gets a refusal, and the data already saved stays |
| b. An edit view in the app for the owner | The owner clicks and types in their own page at `/pages/<id>`. The page's script talks to the app shell, which writes with the session | A message bridge between page and shell, and a small state SDK: its own design (like the comment pick, R-0019). It also gives private pages their state (§3) |
| c. Invited editors (R-0020) | The owner invites people. "Edit" includes setting state (`docs/research/R-0020-sharing-visibility-organizations.md:286`) | Needs R-0020's grants and invites. It reuses b's bridge |

**Proposal: a now, as its own build (risk: boundary), before templates; then b; c with R-0020's invites.** a alone makes "link = view only" true on every page. b and c then give editing back to exactly the owner and invited people.

## 3. Private copies (decision 2)

A restricted page has no state today. The viewer does not serve it (`workers/api/README.md:385`), and the app's frame allows the page no network (`preview-policy.ts:21-34`). A private board would show no cards. A private copy of the board needs the app's view to give the page its state: the read half of option b. So:

- **Proposal:** the copy dialog always shows both choices. **Private is enabled for a template only when the template needs no state, or once b has shipped.** Until then, for the board, Private is shown disabled with one line: "Private boards need the app's state view, coming next." Nothing silently makes a private board that shows no cards.
- The alternative is to build b before templates and offer both from day one. That is a larger first slice, and the founder chooses (§7).

## 4. The board as the first template

- **No project data.** The title is "Board", and the page has no Spectral Plane wording in its `<title>` or share metadata (`gen3.js`). Two example cards say how the board works.
- **Lanes come from the `board` slot**, not from fixed `<section>`s written by `gen3.js`. The defaults are Backlog, Figuring out, Waiting on you, Working on, Done. "earlier ones: ask the executive" (`page.js`) becomes "ask your agent".
- **It keeps what works:** drawing with `textContent` only, the 30-second poll while the tab is visible and on return, the refresh button, and an open dialog that stays open across a redraw (`page.js`).
- **The page only reads state.** It never writes, so it works unchanged after Build 1.

## 5. Security boundaries

- **Publish keys:** "Use this template" is a session capability. It never makes, shows or needs a key.
- **Take-down:** a copy is an ordinary page and is taken down and put back as any other (`capabilities.ts:769`).
- **What the public viewer serves:** templates change nothing in the viewer. Build 1 narrows the viewer by removing guest writes, and the read path and its policy stay (`workers/view/src/header-constants.ts:22`).
- **Making a page public:** only a session can ask for public today (`capabilities.ts:2635`). A key publishes public only when the person set new pages to public (`capabilities.ts:338`, `workers/api/README.md:387`). The copy capability is a session capability, so this holds.
- **Templates by other people:** not now (decision 7). A template's script runs on every copy, so it would need its own design, moderation and a take-down for templates.

## 6. Integrations (backlog)

The shape is a source that feeds a page's state, on a schedule or on a webhook. It needs stored credentials for other services (a boundary as sensitive as publish keys), scheduled Workers (the API Worker already has two crons, `workers/api/wrangler.jsonc:33`, on Workers Free, `infra/MANUAL.md:76`), and probably more room in state. Any paid plan or API is a founder decision first (FDN-006, AP-025). Until then, the person's own agent, with its own connectors, can feed a page with `set_state`.

## 7. Build order and first slice

No new cloud resource, binding or charge in any build.

**Build 1: a link gives view only** (risk: boundary; before templates).

- First, query production D1 (read only) for pages with guest changes in the last 30 days, and give the list to the founder.
- `writeState` refuses every guest change with one fixed answer. Proposal: a `refused` code, which the viewer maps to 403 (`workers/view/src/index.ts:98`). Remove `MAX_GUEST_CHANGES_PER_DAY`.
- Agent words: `publish_artifact` and `set_state` say a page **reads** its state and that only the agent (with its key) changes it. `STATE_PAGE_EXAMPLE` becomes read-only.
- Docs in `workers/api/README.md` (Page state) and the viewer's README.
- Tests: `workers/api/test/guest-state.test.ts` and `limits.test.ts`, `workers/view/test/state.test.mjs`, `workers/view/browser-test/state.test.mjs`. `scripts/smoke`'s guest steps become "a guest read works, a guest change is refused and changes nothing", with a passing and a failing case in `workers/api/smoke-test/smoke.test.mjs`.

Criteria:
1. `POST /s/<linkId>` on any public page is refused and changes nothing. `GET` works as before.
2. An agent's `set_state` with a key works as before, and a page sees the change on its next read.
3. A taken-down or restricted page's `/s/` answers as an unknown link, as today.
4. The agent-facing words and the example no longer show a page writing state.

**Build 2: the Browse tab and the board template.**

- **Screen `/browse`.** Proposal: the founder calls the tab "Browse", and the address should read like the tab. A **Browse** link goes in the top bar beside Pages. The grid has one card per template (picture, title, description). Clicking a card opens a dialog with Public or Private (§3) and **Make my copy**, then lands on the new page in the app.
- **Capabilities** `listTemplates` (session) and `copyTemplate` (session and form token) in `capabilities.ts`, exported from `index.ts`.
- **Routes** `GET /_api/templates` and `POST /_api/templates/copy` `{csrf, templateId, visibility}` in `workers/api/src/app-react.ts:211`, under every `/_api/` rule (`workers/api/README.md:220`). `/browse` joins `SCREENS` (`app-react.ts:491`). That is two capabilities and two routes.
- **The template** `packages/core/src/templates/board.ts` (§4).
- **No MCP change and no migration.** The copy's own HTML says what it is.
- **Tests:** `workers/api/test/app-templates.test.ts` (workerd: the rules, limits, unknown id, a key refused), `workers/view/browser-test/browse-react.test.mjs` (Chromium: browse, copy as public, the board shows its example cards at its link, phone and laptop, light and dark, no policy violation), `npm run lint:react`, and a `scripts/smoke` step (both routes refuse no session, a stranger's `Origin` and a key).

Criteria:
1. A signed-in person opens Browse, picks the board, chooses Public and gets a new page of their own in Pages. Its link shows the five lanes and the example cards and refuses guest changes.
2. Private is offered. For the board it is disabled with its one line until Build 3 ships (or enabled, if the founder chooses to build Build 3 first).
3. Their agent, with their key, changes a card with `set_state`, and the open board shows it within about 30 seconds without a reload.
4. Signed out, `/browse` sends the visitor home as `/pages` does.

**Build 3: the owner's state in the app** (option b; needs its own short design first). The app's page view gives the page its state through the shell, which enables private boards and lets the owner click and type in their own pages. Invited editors (option c) follow with R-0020's invites.

**Proposed order: 1, 2, design of 3, 3.**

## 8. Still open

- **For the founder:** ship Browse (Build 2) with Private disabled for the board until Build 3, or build 3 first so a private board works on day one? *Proposal: Browse first, with Private disabled and saying why.*
- **For the founder, after Build 1's query:** the live pages whose visitors' clicks will stop saving, if any.
- **For the executive:** does changing an existing template also need the founder's go-ahead? Proposal: yes, the same rule as adding one.
- **For the design of Build 3:** the bridge between page and app shell, and a small state SDK that works both on `speck.page` and in the app.

## Not verified

- Which live pages rely on guest writes (Build 1's query answers it).
- Workers Free limits for integrations (§6) were not re-read.
- The board sizes come from a scratch run of the board's scripts on the data given to this task.
