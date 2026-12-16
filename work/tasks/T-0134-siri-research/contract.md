---
id: T-0134
title: Research: can Siri AI create and revise pages, and by which route
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-012, AP-017, AP-025]
risk: standard
---

## Objective
The founder, 2026-12-16: "If we wanted to be able to create pages like this with Siri AI but I need to build an iOS app or does Siri AI happen to support MCP apps like this?" and then "Commission the research task on Siri and MCP".

A first look by the executive found the sources in conflict: Siri AI (iOS 27, in beta, iPhone 15 Pro or later, not in the EU) is documented as calling third-party apps through App Intents; some blogs say iOS 27 also lets a person add a remote MCP server under Apple Intelligence & Siri settings; a more careful source says Apple's MCP work at WWDC 2026 was scoped to Xcode's coding tools; Apple's newsroom and support pages found did not mention MCP. Nothing was found about Siri showing MCP Apps views.

Settle it from primary sources and say what we would build.

Read first: `AGENTS.md`; `workers/api/README.md` (the MCP server, OAuth for connectors, the MCP Apps page view); `docs/research/` for the format of a report (read one recent report's head and its "Decisions for the founder" part, not the whole).

## Scope
A report, `docs/research/R-0021-siri-ai.md`. No product code.
- **Question 1: does Siri AI use a remote MCP server a person adds?** Primary sources only decide this: Apple's developer documentation, WWDC 2026 session pages and transcripts, iOS 27.x release notes, Apple support pages, Apple's developer forums (an Apple engineer's answer counts; another developer's does not). For each claim give the address, the date read and the page's own date. Mark every statement as read, inferred or unknown. If Apple's pages cannot be fetched from here, say so and say exactly what the founder would look at on an iPhone to settle it (the settings path, the words to look for).
- **Question 2: if yes,** what it needs from our server (transport, sign-in by OAuth or a key, tool descriptions, any registration or review by Apple), whether our existing server and OAuth would work as they are, and what Siri shows of a result (a link, a card, an MCP Apps view or nothing).
- **Question 3: if no, or as well,** the App Intents route: what a minimal iOS app would be (intents such as publish a page, revise a page, list my pages; how it signs in to our API; how Siri passes it the page's content, and whether Siri AI can write a whole HTML page as an intent's parameter or only short text); what it costs (the Apple Developer Program is already confirmed as paid by the founder, FDN-051; anything else that would charge is named, not bought); App Review; the language question (Swift is a new language for the repository, AP-012: a proposal is needed, not a decision here); how it would be built and tested from our cloud sessions, which have no Mac (say plainly what is not possible without one).
- **Question 4: other routes** worth a line each: Shortcuts with "Get Contents of URL" against our HTTP API with a key; a third-party assistant inside Siri (the Extensions route, if it exists) that already speaks MCP, such as Claude or ChatGPT.
- **Recommendation and decisions for the founder:** at most five, each with options and a recommended one, and a smallest first step that proves the route on the founder's own phone.
- Out of scope: writing any app, creating any Apple or cloud resource, paying for anything, governance files.

## Acceptance criteria
1. The report answers questions 1 to 4, with every claim about Apple marked read (with address and dates), inferred or unknown; no blog's claim is presented as Apple's.
2. It ends with a recommendation, the decisions for the founder and the smallest first step.
3. `scripts/work-check lint` passes; `result.md` says what could and could not be read.

## Budget / stopping condition
About 60 tool steps. Stop and report rather than guess if the primary sources cannot be reached.
Review rounds: 1
