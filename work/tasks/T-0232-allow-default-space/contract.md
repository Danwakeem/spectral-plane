---
id: T-0232
title: "Allow screen: choose the agent's default space, and say it can reach your spaces"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
FDN-099 (the founder, 2026-12-23): on the page where a person allows an AI tool to connect ("Allow this agent?", `workers/api/src/app.ts`, the Allow page near line 630), "could we have the selection on that page to select the space that you want to default to? And … we should mention on that page that [it is] allowed to post [to] any of the spaces we have access to."

Today the page says: "It can publish pages, and read, change and take down your pages. It can never see your keys, your sign-in or other people's pages." That was written before Spaces. An allowed agent can now publish in any space where the person is Contributor or Admin, and may be able to do more there. The default space (T-0229, FDN-097; carried over on reconnect, T-0231, FDN-098) can only be set afterwards, on Access or by the agent.

## Scope
1. **Say what is true.** First find out, from `packages/core/src/capabilities.ts`, exactly what an allowed agent can do with pages in the person's shared spaces today (publish; read, revise, take down, comment on pages of a space, by role). Rewrite the page's sentence so it is true and plain, for example: it can publish to your own pages and to any space where you can publish, and read and change pages there as you can. Keep "It can never see your keys or your sign-in". Do not keep "other people's pages" if the agent can read a space's pages written by others; say what it cannot reach instead (pages you cannot open). Put the exact old and new sentences in the result. A person with no shared space sees no mention of spaces beyond what is needed to be true (your call; say what you chose).
2. **The choice.** When the person is Contributor or Admin of at least one shared space, the Allow form shows one labelled `<select>` "New pages go to": "Your own pages" and each such space by name (escaped as text; the page is server-rendered with no script). Viewer-only spaces are not listed. With no such space, no control is shown and nothing changes.
   - Preselected: on a reconnect (the Allow rule's `replace` is not empty) the default that would be carried (T-0231), if the person can still publish there; otherwise "Your own pages".
   - A short note under it: the agent uses this when you name no space; you can change it on Access, and the agent can when you tell it.
3. **On Allow.** After the grant is made (where `carryAgentDefaultSpace` is called today), the chosen value decides the new grant's default: a space → that space is set (through a capability that checks, as `setMyDefaultSpace` does, that the person is Contributor or Admin there now; a value that is not such a space sets nothing and the Allow still succeeds with no default, never an error that reveals whether a space exists); "Your own pages" → no default, and nothing is carried; the field absent (no control was shown, or an old open page) → today's behaviour (carry on reconnect). The value travels only in the form post, with the existing form token, handle and `Origin` checks. Do not put it in the address, a cookie, KV or a log.
4. **Deny** and every refused Allow (held session, limit, suspended, expired page) set nothing.
5. **Docs.** `workers/api/README.md` where the Allow page and the default space are described.
6. **Tests** (workers project, with the Allow tests): the sentence; the control lists only Contributor/Admin spaces and is absent with none; a chosen space becomes the new grant's default and a publish with no `space` lands there; "Your own pages" on a reconnect clears instead of carrying; the field absent carries as before; a forged value (a space where the person is Viewer or not a member, another account's id, junk) sets nothing and the Allow succeeds; a space name with markup is shown as text; Deny sets nothing. One browser test only if an existing Allow-page browser test can take one more step cheaply; otherwise none, and say so. No smoke step.
7. Send back two screenshots of the Allow page with the control (phone width and desktop, device scale 2, taken after the page settles) under `/tmp/spectral-plane/T-0232/shots/`, from a local run with the test stack; if that is not possible in reasonable time, say so.
- Out of scope: the Access screen, the words agents read (`look.ts`: the instructions have 3 characters of room), choosing which spaces an agent may reach (a per-agent limit is a different feature; note it in the result as a question for the founder), the React app.

## Threat model
- A page that tricks a person into allowing an agent pointed at a shared space: the choice is made only by the signed-in person on our own page, behind the form token and `Origin` checks; the request's own parameters (`state`, `redirect_uri`, anything the client sends) can never preselect or set a space. Test that a `space`-like parameter on the authorize address does nothing.
- A forged post value: checked by role at set time; the publish re-checks the role; an unusable default refuses.
- Oracle: the Allow answers the same way whether a forged space exists or not.
- A held session (FDN-096): its Allow is refused before any grant; confirm it also sets nothing.
- Space names are text written by people: escaped, cut to a sane length, never instructions.
- The page must stay script-free with its existing security headers.

## Binding rules
No script on the page. No `setTimeout` or `setInterval` in product code. No migration. Do not weaken or delete an existing test; list any assertion you had to change with the reason (the page's sentence changes: say which assertions followed). Do not touch governance files. Do not roll back past T-0209.

## Acceptance criteria
- Scope 1 to 4 hold, each shown by a test that fails without the change.
- `npm run check`, `scripts/deploy-guard`, `npx vitest run --project workers`, and alone `npx vitest run --project smoke` pass; any browser test touched passes with `npx vitest run --config vitest.browser.config.ts <name>`.
- README matches behaviour.

## Budget / stopping condition
Medium-small. Stop and report if the page's true sentence would have to describe something that looks like a boundary problem (for example an agent can reach pages the person cannot), or if the choice cannot travel in the existing form post.

Review rounds: 0
