---
id: T-0061
title: Accounts that own pages, and personal keys (R-0010 task 2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017]
risk: boundary
---

## Objective
A person other than the founder can have an account and a key of their own, and that key reaches only that account's pages. This is the base for open sign-in: on 2026-12-13 the founder accepted R-0010's decisions (FDN-045), with S1 changed to "anyone may sign in, no invitations".

## Scope
- Build R-0010 §6.1 and §9 "Task 2" (`docs/research/R-0010-sign-in-and-my-pages.md`; read those two parts and §7), with these differences, which win over the report:
  - **No invitations** (S1: B): no `invitations` table and no invitation column on `accounts`.
  - **No `sessions` table and no `links.link_id` yet**: they come with the tasks that use them. Migrations are add-only (`workers/api/migrations/`), so this task adds `0006_accounts.sql` with `accounts`, `account_keys` and the new column `artifacts.owner` only.
  - Criterion 6 of the report's task 2 (the founder adds a connector by hand) is not part of this task.
- The ownership rules of §6.1, all in `packages/core/src/capabilities.ts` (AP-009: the only place that validates and authorizes), for every capability that takes a page: get, read, list, revise, take down, put back, preview image, state (set, read, wait). `e2e` unchanged. A house key (any Worker-secret or old-list key that is not `e2e`) acts on pages with no owner, as today. A person's key acts only on pages whose owner is its account, and pages it publishes get that owner. The extra powers of the `founder` key over other accounts' pages belong to task 3, not here.
- `authenticate` checks Worker secrets and the old list first, then one database read of `account_keys` by fingerprint (`packages/core/src/auth.ts`); a revoked key is refused on the next request; nothing is cached. A person's key has the label `user:<account id>`, and that label is passed to feature flags as its id instead of `guest` (`workers/api/src/flags.ts`). `whoami` answers it.
- Three capabilities for the key labelled `founder` only, over HTTP and MCP: make an account (answers the account id and a first key, shown once and stored only as a SHA-256 fingerprint), make a key for an account (at most 5 live keys an account, S2), revoke a key. Any other caller gets the same answer as for an unknown route or tool's refusal that reveals nothing (`not_found` or `unauthorized`, whichever the code base uses for "not permitted"; say which in the README).
- Follow `AGENTS.md`, "Code map" and its test table; document in `workers/api/README.md`. Out: limits other than 5 keys, suspension, sign-in, any page for a browser, the viewer, `infra/`, governance files, changing or removing any existing key.

## Threat model
- A person's key must never read, list, change, take down or reach the state of a page it does not own: not a house page, not an `e2e` page, not another account's page, by id, by link, by cursor or through MCP. The answer for a page that exists but is not permitted is the same as for an unknown page.
- A house key and `e2e` must not reach a person's pages (the `founder` exception comes in task 3).
- A new key is shown once; only its fingerprint is stored; it is never logged (`packages/core/src/log-guard.ts`) and never sent to PostHog. Keys are compared as fingerprints.
- Only the `founder` label can make accounts or keys; a request from a web page is keyless as on every route; a person's key cannot make keys.
- A revoked key stops on the next request. A key made for one account can never act as another.
- Out of scope: abuse limits and suspension (task 3), sessions and cookies (task 4).

## Acceptance criteria
1. A key made for a new account publishes a page, sees it in `list_artifacts` (and only its own pages), updates it, takes it down and puts it back, over HTTP and MCP; `whoami` answers `user:<account id>`.
2. That key gets `not_found` for a house page's id and link, and a house key and the `e2e` key get `not_found` for its page; none of them sees the others' pages in a list.
3. After its key is revoked, its next request gets `401`; a sixth live key for one account is refused.
4. Every existing key behaves as before: the existing tests pass with no assertion weakened, and `scripts/smoke` passes unchanged except for added steps.
5. Only `founder` can make an account, make a key or revoke one (a test for a house key, `e2e`, a person's key and no key); no test log line or answer other than the creating one holds a new key.

## Budget / stopping condition
About 120 tool steps. If the ownership rules cannot be added without changing what an existing key can do, or the migration cannot be add-only, stop and report. If the work is clearly more than one reviewable pull request, finish the migration, `authenticate` and the ownership rules first and report what is left.
Review rounds: 1
