---
id: T-0146
title: Design: page templates, a browse page, and the board as the first template
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: standard
---

## Objective
The founder, 2026-12-16 (shortened, their words kept): "I think it would be really cool to create page templates like this spectral plane board, and then have a landing page for spectral plane board that shows how to use it with your agent like we're using here. This kind of goes into the templates idea that I've had from the beginning, where eventually I want to be able to create a bunch of connections to Gmail, Google Calendar, … PostHog, GitHub, Datadog, Shop … so that we could have … ready to use templates. So they don't even have to talk to an agent or come up with their own use cases. We kind of have a browse page that lets them pick up templates that just exist out there and start using them immediately. And of course they can always customize these with their agents, but it's like a starting point. Maybe we could start setting up the template scaffolding … with a browse page on the main app, starting with this plain board. … And then that'll be the starting point for adding features like a customized inbox or something that watches a Datadog dashboard or a PostHog dashboard. And we should also … have something in the backlog for setting up integrations in a generic way so we can easily add new integrations. And these integrations, all they really do is just feed information into one of your web pages so that you can display the data in a special way or filter it … or have your agent do whatever it needs to do with the data on your website."

This task is design only: a research report with a recommended first slice and the decisions the founder must make. No product code.

Read first: `AGENTS.md`; `workers/api/README.md` (pages, page state and its limits, visibility, folders, MCP tools); `packages/core/src/capabilities.ts` (publish, state, `listMyPages`); the board's source, which the executive gives you as files outside the repository (page code, the state layout in chunks, the update steps an agent follows today); the product vision in Notion only where it speaks of templates or integrations (skill `spectral-context`).

## Scope
Write `docs/research/R-0022-templates.md`, at most about 4 pages, plain words, covering:
1. **What a template is** in this system: what is stored (page HTML, a starting state, instructions for an agent, a title, a description, a preview picture), where it lives for first-party templates (for example a folder in the repository that is deployed with the Worker, against rows in D1), and what "use this template" does (a copy that becomes the person's own page with its own state, visibility and link). Say what happens to a copy when the template later changes.
2. **How an agent learns to run a page made from a template** without the person explaining it: compare (a) instructions carried with the page and returned by an existing MCP tool (`get_artifact` / `read_artifact`), (b) a new MCP tool, (c) a prompt the landing page gives the person to paste. Check it against the board as it is run today: the state is cut into chunks because a slot holds 2,048 bytes and a page has 100 slots; say whether the template needs a simpler state layout or a change to those limits, and what each costs.
3. **The browse page** in the React app (`/templates`): what a signed-in person sees and does, and what one capability and one `/_api/` route it needs. And **the landing page for one template** (the board): what it explains, where it is served (the app, or a public page on `speck.page`), and whether it may be seen signed out.
4. **The board as the first template**: what must change in it to be someone else's board (no Spectral Plane task data, lane names a person can change, the "ask the executive" wording), and the open risk that state on a public page can be written by anyone with the link: what visibility a copy should start with.
5. **The security boundaries**: a template must not open publish keys, take-down, or what the public viewer serves. Say who may add a template (recommend first-party only for now) and why templates written by other people are a later, separate decision.
6. **Integrations, as a backlog item only**: one half page on a generic shape ("a source feeds data into a page's state on a schedule or a webhook"), what it would need (stored credentials for other services, scheduled Workers, cost against the $15 budget), and why it is not in the first slice. No design beyond that.
7. **A first slice** small enough for one or two build tasks, each with acceptance criteria a contract could quote, and **the decisions for the founder**, each as a question with options and your recommendation.

Mark every recommendation as a proposal, not a decision. Do not invent a decision the founder has not made.

## Acceptance criteria
1. `docs/research/R-0022-templates.md` exists and covers the seven points, with file references for each claim about how the system works today.
2. The first slice names its capability, routes, MCP changes, migrations (if any) and tests, and creates no cloud resource and no charge.
3. The founder decisions are a numbered list with options and a recommendation each.
4. `scripts/work-check lint` passes.

## Budget / stopping condition
About 50 tool steps. Stop and report if the design cannot be made without a new cloud resource or a charge.
Review rounds: 1
