---
id: T-0088
title: Pictures by address, add_image takes imageUrl (R-0014 task 4)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
A chat agent cannot write a photo's bytes itself, so it cannot put a photo on a page (R-0014 §5; seen three times on 2026-12-15: pages by ChatGPT, Claude and Grok for the same prompt had no photo). Founder decisions FDN-053: **V3: a**, the server fetches a picture from an address the agent gives, behind its own flag; **V5: a**, one sentence about rights. This is R-0014 §8 task 4.

Read `docs/research/R-0014-visuals-in-pages.md` §3, §4, §5, §6 and §8 task 4; `work/tasks/T-0082-visuals-design/verification.md`, correction 6; `work/tasks/T-0085-pictures-made-small/result.md` and `verification.md` for how `addImage`, the `ImageShrinker` port, the limits and the smoke's photo step are built. Start from `addImage` in `packages/core/src/capabilities.ts`, `workers/api/src/images.ts`, `http.ts`, `mcp.ts`, `flags.ts`, and the image steps of `scripts/smoke`.

## Scope
- **`add_image` and the HTTP route accept `imageUrl` in place of `imageBase64`** (exactly one of the two; both or neither is `invalid_input`). The capability (AP-009) validates the address and asks a new core port to fetch it; the bytes then go through exactly the path base64 bytes take today (type from the bytes, the 3,000,000-byte cap, shrinking when its flag is on, the 500,000-byte rule otherwise, the limits, the stored-bytes count). `add_preview_image` accepts it too, being the same handler.
- **Behind a new flag, `spectral-image-fetch`, off by default and failing closed.** With the flag off `imageUrl` is refused with words that say fetching by address is not available and base64 still works; nothing else changes. This task does not create or turn on the flag.
- **The address rules, checked in the core before any fetch and again on every redirect hop:** `https` only; default port only; no user or password; a host name, never an IP number (v4, v6, bracketed, decimal, hex or octal forms); not `speck.page`, `app.speck.page`, our `workers.dev` hosts or any host of ours named in the config; not `localhost` or a name ending in `.local`, `.internal`, `.localhost`; at most 2,000 characters.
- **The fetch, in the adapter behind the port:** `redirect: "manual"`, following at most two redirects with every rule re-applied to each hop; `GET` only; no cookies, no credentials, no forwarded headers from the caller, a fixed generic `User-Agent` and `Accept: image/png, image/jpeg`; the body is read as a stream and abandoned once more than 3,000,000 bytes have arrived (a `Content-Length` over the cap is refused without reading); a non-2xx answer is refused. A time bound of 10 seconds on the whole fetch using `AbortSignal.timeout` on the request (executive reading of FDN-027: it forbids `setTimeout` and `setInterval` used to wait, hide a race or poll; a platform deadline on an outbound request is neither; if you cannot bound the fetch without a timer, stop and report). Names that resolve to private addresses: the Worker already runs with the compatibility flag `global_fetch_strictly_public` (see `workers/api/README.md`); read Cloudflare's documentation for what it guarantees, state it in the result marked read or inferred, and keep the flag in the deploy guard's expectations if it is not already there.
- **A per-account daily count of fetches** (correction 6): at most 100 a day by one account, counted whether or not the picture is stored, refused with `limit_reached`, held in `ACCOUNT_LIMITS` and enforced where the other daily limits are. If that needs a migration, it is `0011_…` (add-only). House keys follow the existing limits' rule.
- **Errors tell the agent what to do next** and never echo what the far server said: closed-set reasons (address not allowed, could not be fetched, not a PNG or JPEG, too large, took too long). Nothing about the address, the far server's answer or its headers is logged beyond the closed-set records; the address is not stored.
- **Words:** the `add_image` description gains `imageUrl` in one or two short sentences, keeps "Only add pictures the person has the right to publish" (V5) and adds that a picture's address must be one anyone can open without signing in. `LOOK_WORDS` says a picture from the web can be added by its address with `add_image` (only where the flag is on: do not promise what is off; say how you handled this).
- **Smoke:** with the flag on, add a picture by address from a host we do not own that is stable and public (choose one and say why; if none is suitable, serve the test picture from a published page's `/i/` on the old `workers.dev` address only if the rules allow it, otherwise say so) and check the page shows it; refused cases for an IP-number address and `http:`. With the flag off the step prints "not checked" and passes; a 5xx is "not judged" unless a strict variable is set, as the photo step does. One passing and one failing case in the smoke's tests.
- **ChatGPT's file parameter** (`download_url`, R-0014 §5): do not build it. Record in the result what you can find in OpenAI's documentation about whether a plain connector receives it.
- **Docs:** `workers/api/README.md` (Images), `infra/MANUAL.md` (the flag and how to turn it off).
- Out: any format but PNG and JPEG, fetching anything that is not a picture, caching, `remove_image`, the viewer and its policy, the frozen looks, `.github/`, governance files, any `.tf` file. Never create a cloud resource or a flag, never deploy (AP-025). Another task (T-0089, Google sign-in) is being built in parallel and may add migration `0012`; do not touch `workers/api/src/app.ts`, `providers.ts` or `github.ts`.

## Threat model
- **Server-side request forgery is the boundary this task opens.** The Worker must never fetch: an IP-number address, a private, loopback, link-local or metadata address by any spelling or through a redirect, our own hosts (which would carry our own trust), or a non-`https` address. Every hop is checked; a redirect to a refused address stops the fetch and stores nothing.
- A far server cannot exhaust us: at most 3,000,000 bytes read, 10 seconds, two redirects, one fetch per call, 100 a day per account, and the caller's key, the page and the limits are checked before the fetch.
- A far server cannot choose what we serve: type from the bytes, PNG or JPEG only, its `Content-Type` ignored; `/i/` serves exactly as before.
- The fetch carries nothing of the caller or of us: no key, cookie, referrer or account identifier.
- The caller learns nothing about our network: one closed-set error for every failure to fetch, with no timing-independent detail of the far answer.
- Take-down, suspension and authorization are exactly `addImage`'s.

## Acceptance criteria
1. With the flag on (a stand-in far server in workerd): `add_image {artifactId, imageUrl}` over MCP and the HTTP route with a public `https` picture stores it by the same rules as base64, and a page that shows it renders it (browser test).
2. Each of these is refused and nothing is stored or counted against storage: an IP-number address in each spelling, `http:`, a port, credentials in the address, our own hosts, a redirect to any of those, a third redirect, a `Content-Length` over the cap, a body that passes the cap while streaming, a non-picture, a non-2xx answer, an answer slower than the bound, both `imageUrl` and `imageBase64`, neither.
3. With the flag off `imageUrl` is refused, base64 upload behaves exactly as before, and existing tests pass with no assertion weakened.
4. The 101st fetch in a day by one account is refused with `limit_reached`.
5. `npx tsc --noEmit -p .`, the workers, view and smoke projects, `npm run test:browser`, `scripts/deploy-guard`, `shellcheck scripts/*` and `scripts/work-check lint` pass. After merge (the executive and the founder): the flag goes on; the smoke proves a fetch on production; the founder asks ChatGPT for a page with one photo it found and the result records what ChatGPT sent.

## Budget / stopping condition
About 200 tool steps. Stop and report rather than widen: if the fetch cannot be bounded in time without a timer, if a redirect's target cannot be checked before it is followed, or if the platform cannot guarantee that a public name resolving to a private address is not reached.
Review rounds: 1
