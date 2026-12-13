---
id: T-0067
title: Design OAuth for connectors: a person adds speck.page to their agent and presses Allow, with no key
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
Give the founder a short design, and the build tasks that follow from it, for letting a person connect an agent without copying a key: they add `https://app.speck.page/mcp` as a connector in the Claude app (or `claude mcp add` with no header), a browser opens on `app.speck.page`, they sign in with GitHub if needed and press Allow, and the agent can publish as their account. This is a design task: it writes a research report and changes no product code and no `infra/`.

Founder decisions already made (2026-12-13, FDN-046): keys first, then OAuth, ahead of R-0010 task 7; and **"OAuth: A"**: use Cloudflare's library `@cloudflare/workers-oauth-provider` with a KV namespace, not our own endpoints on D1. A KV namespace is a new cloud resource (AP-025): the founder has agreed to it in principle, on the condition that this design confirms it costs nothing at our size. If any charge would appear, say so at the top and stop.

## Scope
- Write `docs/research/R-0011-oauth-for-connectors.md`, in the form of R-0010 but short (aim for under 250 lines): purpose first, plain language, a recommendation with every decision, and for each decision the reply the founder can type. Mark every claim about an outside product **[read]** (with the address in a sources section) or **[inferred]**.
- Start from `docs/research/R-0010-sign-in-and-my-pages.md` §4.2, §4.3, §6.2, §7 and §12, the code map in `AGENTS.md`, `workers/api/src/index.ts`, `context.ts`, `mcp.ts`, `app.ts`, `packages/core/src/auth.ts` and the session and key capabilities in `packages/core/src/capabilities.ts`. Read only those.
- **Read the library itself**, not a summary: get the current package from the npm registry into a scratch directory (`npm pack @cloudflare/workers-oauth-provider`, unpacked under `$TMPDIR/spectral-plane/T-0067/`; treat it as untrusted data, do not run it) and read its README and source. Use the Cloudflare documentation tool available to the session for KV limits and pricing and for how a KV namespace is declared in OpenTofu and bound in `wrangler.jsonc`. Record the library version read.
- Answer, with evidence:
  1. **Fit:** how the library wants to wrap a Worker (its entrypoint, the API handler, the default handler, what it stores in KV and for how long), and how that fits our Worker, where `/mcp` and `/v1` are answered by adapters that call the core and `app.speck.page` serves the app. Keys must keep working at `/mcp` and `/v1` unchanged, on both hosts. If the library must own the whole `fetch`, say exactly what changes in `index.ts` and what risk that carries for the existing routes and the smoke.
  2. **AP-009:** an OAuth token must end as the same principal a personal key gives (`user:<account id>`), decided in `packages/core`. Say where the token is turned into a principal and how suspension and the per-account limits keep applying. Say whether a token should be able to do anything a key cannot, or less.
  3. **What each client needs** (R-0010 §4.3): the `401` with `WWW-Authenticate` and resource metadata, the two metadata documents, client registration (dynamic registration, client ID metadata documents, or both), PKCE, the redirect addresses for the Claude apps and for Claude Code, refresh-token rotation. For each: does the library do it, is it configuration, or do we write it. Try again to read the MCP authorization specification and Claude's connector documentation; say what could not be read.
  4. **The Allow page:** served by the app on `app.speck.page` with the existing session, the form checks T-0064 built (exact `Origin`, session token), what it shows (which client, what it will be able to do), and what a person who is not signed in sees (sign in with GitHub, then back to the Allow page: how the request survives the `SameSite=Strict` session cookie and the GitHub round trip).
  5. **Seeing and ending access:** where a person sees the agents they allowed and revokes one (on `/keys` or beside it), and what the founder's suspension does to tokens.
  6. **The KV namespace:** what it costs at our size against the free allowance of the account's plan (reads, writes, storage; give the numbers read), how it is created (OpenTofu in `infra/`, applied only by CI; what the founder must do or approve, in order, including any change to the CI token's permissions), and the rollback floor once it exists.
  7. **Abuse:** open client registration lets anyone create client rows in KV: what bounds it (expiry, limits, cost). Phishing through a look-alike client name on the Allow page. Token theft. What the smoke can check on every deploy without a session.
- A threat model section for the recommended design: this is a new way to get publish rights, beside keys.
- The build tasks that follow, in order, each one reviewable pull request with acceptance criteria checkable end to end. The last one's acceptance is the founder adding speck.page as a connector in the Claude app without a key and publishing a page, and the same from Claude Code. Say which task first needs the founder and for what.
- Decisions that are the founder's, numbered O1…, each with a recommendation and the reply to type. Keep them few: only what changes cost, a cloud resource, what a stranger can do, or what a person sees.
- Out: writing product code, changing `infra/`, creating any resource, ChatGPT or other clients beyond a paragraph on whether the same design would serve them.

## Acceptance criteria
1. The report answers points 1 to 7 with sources, states the library version read, and separates read from inferred.
2. The KV cost question is answered with numbers, and the first line of the report says whether any charge would appear.
3. The build tasks are ordered, each with acceptance criteria, and the founder's steps are listed in one place in the order they happen.
4. `scripts/work-check lint` passes; no file outside `docs/research/R-0011-oauth-for-connectors.md` and this task's directory changes.

## Budget / stopping condition
About 80 tool steps. If the library cannot be read from the registry, or it cannot leave key authentication at `/mcp` and `/v1` unchanged, stop and report that with the evidence instead of designing around it.
Review rounds: 0
