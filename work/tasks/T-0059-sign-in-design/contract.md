---
id: T-0059
title: Design sign-in and a "my pages" list, so the product can be shared with other people
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
Give the founder a design, with the decisions that are theirs, for the smallest product a second person can use without the founder's help: they sign in, connect their own agent, publish pages, and see a list of their pages. This is a design task: it writes a research report and changes no product code.

On 2026-12-12 the founder said the project is spending its time on the founder inbox instead of the product, and asked to work on sign-in and pages where a person lists their artifacts, to get to where the product can be shared with people. Today a person can publish only with a key the founder adds by hand as a Cloudflare secret (R-0009), and there is nowhere to see one's pages. R-0009 decision K7 ("sign-in: not now") was answered the same morning, for one user; this request replaces it.

## Scope
- Write `docs/research/R-0010-sign-in-and-my-pages.md`, in the form of R-0007 and R-0009: purpose first, plain language, a recommendation with every decision, and for each decision the reply the founder can type.
- Start from what exists: `AGENTS.md` "Code map"; `packages/core/src/auth.ts` and `capabilities.ts` (keys, labels, who may change a page); R-0009 §5.2 and §4 (option B, keys as rows); R-0003 §1 for what increment 3 was meant to be. Read only those sections.
- The walk-through the design must make possible, in numbered steps as the person sees them: a new person arrives at speck.page, signs in, connects an agent (name the first one or two harnesses to support and what each needs; check from their documentation what a remote MCP server must offer to be added as a connector, and mark each claim read or inferred), publishes a page from that agent, opens "my pages", and takes a page down.
- Decisions to put to the founder, each with options and a recommendation:
  - who the first people are (invited by the founder, or anyone) and what limits protect a $15 monthly budget from a stranger;
  - how a person signs in (compare at least an email link, passkeys, and sign-in with an existing account such as Google or GitHub), with cost, what we must store, and what is a new charge or a new cloud resource (AP-025: those need the founder in a session);
  - how an agent acts for a signed-in person (keys the person makes for themselves, or the agent signing in on their behalf), and what happens to today's keys, `e2e` and the cloud sessions' key;
  - what "my pages" shows and does in its first version, and where it is served (a first-party page is new: the viewer today serves only agent-made pages under a strict header set);
  - who owns pages that exist today, recorded under key labels;
  - whether private pages (only the signed-in owner, or people they name, can open them) are in the first version or later;
  - what the first-party pages are built with. The runtime framework is an open foundation decision (`AGENTS.md`): present it as the founder's decision, with the smallest option that works, and note FDN-027 if React is proposed.
- A threat model section for the recommended design: sign-in is a new security boundary beside publish keys, take-down and what the viewer serves. Sessions and cookies on `speck.page` next to pages written by strangers' agents, account takeover, a leaked key, abuse by a signed-up stranger.
- The build tasks that would follow, in order, each small enough for one pull request, with acceptance criteria that can be checked end to end, and the first task small enough to ship in a day. Say which can ship before any founder set-up and which need it.
- Out: any change under `packages/`, `workers/`, `scripts/`, `infra/`, `.github/`; governance files; creating, changing or reading any cloud resource or account; the founder inbox and push delivery.

## Acceptance criteria
1. The report's walk-through takes a new person from arriving to seeing their published page in "my pages", in numbered steps, for the recommended design, with nothing the founder must do per person (or says exactly what, if invitation is recommended).
2. The founder's decisions are listed with options, a recommendation and a reply to type; nothing is presented as decided, and every new charge or cloud resource is named as one.
3. Every statement about today's code points to a file and line; every statement about an outside service or an agent harness says whether it was read or inferred, with the source.
4. The build tasks are ordered, and the first one is described fully enough to be turned into a contract without more design.
5. `scripts/work-check lint` passes.

## Budget / stopping condition
About 80 tool steps. If an option turns out impossible on Workers or outside the budget, say so with the source and drop it; do not design around a guess.
Review rounds: 1
