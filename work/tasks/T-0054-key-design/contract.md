---
id: T-0054
title: Design publish keys that do not depend on one computer
status: in-review
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
Give the founder a design, with the decisions that are theirs, for publish keys that can be added, replaced and removed one at a time from any device, with no file that must be kept on one machine. This is a design task: it writes a research report and changes no product code.

On 2026-12-12 the founder, on a second computer, could not use the API at all: the plaintext keys and the only complete list of key hashes (`~/.config/spectral-plane/publish-key-hashes.json`) live on one laptop, and the copies on the second machine were stale. Today all hashes are one Worker secret, `PUBLISH_KEY_HASHES`, replaced as a whole (`infra/MANUAL.md`, "Publish keys"), so changing one key needs the whole current list, and a stale list pasted over it would disable keys that work, including `e2e`, which rolls the next deploy back. The founder: "If this whole set up is dependent on a specific computer we have a problem."

## Scope
- Write `docs/research/R-0009-publish-keys.md`, in the form of R-0007 and R-0008: purpose first, plain language, a recommendation with every decision, and for each decision the reply the founder can type.
- Describe what exists, from the code: how a key is checked (`packages/core`, `workers/api/src`), where labels come from and what depends on them (who created a page, the `e2e` rule, feature flags by label, the guest limit), how `scripts/smoke`, `scripts/agent-key.lib`, a cloud session's network secret and the terminal's MCP setup each get a key.
- Compare at least these, against the stage (one user, a $15 monthly budget, no new paid resource without the founder; AP-014, AP-025):
  - **A. One Worker secret for each key** (the label in the secret's name), read by listing the Worker's bindings. Adding a key is adding one secret in the dashboard; removing one is deleting it.
  - **B. Keys as rows in D1**, with a founder-only capability to create and revoke them (the plaintext shown once), and what protects that capability.
  - **C. Keep one secret, change the practice** (the list kept in a password manager).
  - Sign-in, only as far as saying what it would replace and why it is or is not the next step now.
  For each: what the founder does to add a key for a new computer from a phone, what is stored where, what happens if a device is lost, what a mistake can break, how the `e2e` key and the deploy's smoke fit, cost, and how much code and infrastructure changes (is the secret managed by OpenTofu or by hand today? `infra/`).
- A migration that keeps every key that works today working throughout, in steps the founder can follow, and a way back.
- Naming: propose labels for each computer and each kind of session (decision 9 of R-0007 wants cloud sessions apart from the terminal), and say what happens to pages already recorded under `agent:claude-code`.
- A threat model section for the recommended option, though the contract's risk is standard because nothing is built here: who can add a key, what a leaked key can do and how it is switched off, what the listing of bindings could expose, timing of comparisons, what is logged (`packages/core/src/log-guard.ts`).
- The build tasks that would follow, each small enough for one pull request, with acceptance criteria that can be checked end to end.
- Check claims about Cloudflare against its documentation (secrets, bindings, limits on the number and size of secrets, whether a Worker can list its secrets at run time) and mark each as read from a source or inferred. Do not create, change or read any Cloudflare resource.
- Out: any change under `packages/`, `workers/`, `scripts/`, `infra/`, `.github/`; governance files; `infra/MANUAL.md` (propose its changes in the report).

## Acceptance criteria
1. The report answers, for the recommended option, "I am at a new computer with only my phone and my password manager: how do I get a working key onto it?" in numbered steps.
2. Every statement about how keys work today points to a file and line; every statement about Cloudflare says whether it was read or inferred, with the source.
3. The founder's decisions are listed with a recommendation and a reply to type; nothing is presented as decided.
4. The migration never has a moment when `e2e` or the cloud sessions' key stops working, or says exactly when and for how long.
5. `scripts/work-check lint` passes.

## Budget / stopping condition
About 60 tool steps. If a compared option turns out impossible on Workers, say so with the source and drop it; do not design around a guess.
Review rounds: 1
