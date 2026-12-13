---
task: T-0067
author: architect
---

## Summary

The report is `docs/research/R-0011-oauth-for-connectors.md` (239 lines). It informs founder decisions and decides nothing. No product code, `infra/`, script or governance file changed. No cloud resource was created, changed or read.

- **Charge: none at our size, on either Workers plan.** With 10 people and 2 agents each, the estimate is about 320 KV writes and 2,000 reads a day, against Free's 1,000 and 100,000. On Paid it is about 10,000 writes a month against 1 million included. On Free, a limit that is passed makes the operation fail; nothing is billed (R-0011 §7).
- **The library fits without owning `fetch`.** Read: `@cloudflare/workers-oauth-provider` 1.4.2, from the npm registry. Its `OAuthAuthorizationServer` is used inside our own `fetch`, and `index.ts` sends it three paths on the app's host. `/mcp`, `/v1` and the app stay ours. Keys don't change on either host: a library token has two colons and a key has none, so `principalOf` can tell them apart, and a key never touches KV (§2).
- **AP-009:** `authenticate` in `packages/core` gets a second lookup, `findGrant`, beside `findAccountKey`. A token becomes `user:<account id>` with `via: oauth`. The core checks suspension in D1 on every call. A token can do less than a key: it works only at `/mcp` and has no founder or house power (§3).
- **Clients:** client metadata documents (CIMD) only, with no open registration. Claude's apps and Claude Code use CIMD when the metadata advertises it; I read that in Claude's documentation. Most of the work is configuration. We write the `401` challenge, the Allow page and the token-to-caller step (§4).
- **The Allow page** gets past the `SameSite=Strict` cookie with the same self-refresh T-0064 uses. It keeps the request through GitHub sign-in in a 10-minute `Lax` cookie and writes nothing to KV before sign-in (§5).
- **Four founder decisions (O1 to O4)** and **four build tasks**. Task 1 needs the founder first, to add one permission to the CI token. Task 4's acceptance is the founder connecting the Claude app and Claude Code without a key and publishing a page (§10).

Confidence: high for today's code (cited at `97941aa`), for the library's behaviour (read in its docs and compiled code) and for Claude's requirements (read). Medium for the browser details of the Allow page (`form-action` on a redirect, the Strict-cookie hop); task 4's browser tests settle them. The OpenTofu resource type name is inferred.

## Acceptance criteria

1. **Points 1 to 7 answered with sources, library version stated, read and inferred separated** → R-0011 §2 (fit), §3 (AP-009), §4 (clients), §5 (Allow page), §6 (seeing and ending), §7 (KV), §8 (abuse and smoke); version in §0 and §11; `[read: …]` and `[inferred]` marks inline; sources in §11; what was not read in §12.
2. **KV cost with numbers, first line says whether a charge appears** → the first line under the title; arithmetic in §7.
3. **Build tasks ordered with acceptance; founder's steps in one place, in order** → §10.
4. **`scripts/work-check lint` passes; nothing else changes** → see "How to verify".

## How to verify

```sh
scripts/work-check lint
git diff --stat origin/main...HEAD   # R-0011, this file, and the contract (its status line only)
# spot-check citations:
sed -n '47,51p' workers/api/src/context.ts
sed -n '104p' packages/core/src/auth.ts
sed -n '222,229p' workers/api/src/store.ts
sed -n '387,397p' workers/api/src/app.ts
sed -n '390,393p' scripts/smoke
sed -n '314,333p' scripts/infra-guard
```

## Limitations and follow-ups

- **These could not be read:** `modelcontextprotocol.io` (the MCP authorization specification) and `registry.terraform.io` do not resolve in this session. The URL I tried for Claude's support article returned 404, so I read Claude's connector page instead. OpenAI's documentation was not tried. The npm package refers to the library's `storage-schema.md` and `examples/split-workers`, but neither is included in it.
- **Not verified, with the task that settles each (R-0011 §12):** whether the authorization-server class serves the protected resource metadata, and whether refresh tokens come without `offline_access` (task 2); whether the deploy token can bind KV (task 2's first deploy); the browser behaviour of the Allow page (task 4); which Workers plan the account is on.
- **Abuse that remains** (§8): a stranger who publishes their own client document can make the token endpoint store single-use assertion markers. On Free, that stops OAuth until midnight UTC, and keys keep working. On Paid, it costs nothing below 1 million writes a month. Worth a second look if the account moves to Paid.
- Tool steps used: about 45 of 80.

## Proposals

- `AGENTS.md`, "What matters now": OAuth tokens are a new way to get publish rights. I propose naming "who may act as an account (keys, sessions, OAuth tokens)" as part of the publish-key boundary when task 4 merges. I did not change the file.
- Harness: a research task that needs the MCP specification or the OpenTofu provider documentation needs `modelcontextprotocol.io` and `registry.terraform.io` allowed in the session's network settings.
