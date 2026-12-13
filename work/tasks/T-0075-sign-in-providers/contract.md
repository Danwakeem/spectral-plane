---
id: T-0075
title: Design sign-in with Google, Apple and X beside GitHub
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
The founder asked (2026-12-13) for Google, Apple and X as ways to sign in on `app.speck.page`, beside GitHub. Give the founder a short design and the build tasks that follow from it. This is a design task: it writes a research report and changes no product code and no `infra/`.

Constraints that are already decided: one user today and a $15 monthly infrastructure budget (FDN-006); any new charge needs the founder's confirmation (AP-025); anyone may sign in, with limits per account, suspension and the founder's take-down (FDN-045); sessions, the `SameSite=Strict` session cookie and the form checks stay as they are.

## Scope
- Write `docs/research/R-0012-more-ways-to-sign-in.md` in the form of R-0010 and R-0011 but short (aim for under 220 lines): purpose first, plain language, a recommendation with every decision, and the reply the founder can type. Mark every claim about an outside product **[read]** (address and retrieval date in a sources section) or **[inferred]**. Say plainly which documentation could not be read from this session.
- Start from `docs/research/R-0010-sign-in-and-my-pages.md` §3 (S3), §6 and §8, `workers/api/src/github.ts`, `workers/api/src/app.ts` (sign-in start, callback, `finishSignIn`, the `__Host-oauth-state` and `__Host-authorize` cookies), the account and session capabilities in `packages/core/src/capabilities.ts`, and the migrations under `workers/api/migrations/`. Read only those.
- Answer, with evidence, for each of Google, Apple and X:
  1. **What it costs and what the founder must create.** Any fee to be allowed to offer the sign-in at all (in particular the Apple Developer Program membership and whether "Sign in with Apple" on the web is possible without it; and which X API access level permits "log in with X" and what that level costs today), the console steps in order, what secrets result, and any review or verification the provider requires before strangers can use it (for example Google's consent-screen verification and what an unverified app shows). Put the total new yearly cost against the $15 monthly budget in the first lines of the report.
  2. **How it works for us.** The protocol (OpenID Connect or plain OAuth 2), what we ask for (the least: a stable identifier and a display name), what we store, PKCE, the callback shape (Apple's `form_post` when a name or email is asked for, and what that means for our `Origin` rule and `SameSite` cookies), how the provider's secret is made (Apple's signed, expiring client secret and who renews it), and what a Worker needs to verify an ID token without a library, or which small library would do.
  3. **Fit with our code.** One provider interface instead of GitHub-only code (AP-003: no competing pattern), the schema change (accounts are found today by a GitHub number: what the add-only migration looks like), and what stays untouched.
- **One person, several providers.** Today an account is a GitHub identity. Say what happens when the same person signs in with Google tomorrow: a second, separate account (simple, safe, confusing), or linking. If linking: only from a signed-in session ("add another way to sign in" on a settings page), never by matching email addresses, and say why. What a person sees on `/keys` and "Your pages" in each case. What the founder's house account means with several providers.
- **Abuse and safety.** Each provider is another way for a stranger to get an account: what bounds it (the existing limits), account takeover through a provider that lets email be changed or reused, X handles that change, Apple's private relay address, and what we must never use as the identity.
- **The sign-in page.** What it shows with four buttons, the providers' own rules for their buttons where they have them (Apple's and Google's branding rules), and what the OAuth Allow page's "Sign in with GitHub to let … publish as you" becomes.
- The build tasks that follow, in order, each one reviewable pull request with acceptance criteria checkable end to end, cheapest and most certain provider first, and saying which task first needs the founder and for what (console set-up, secrets, any payment).
- Decisions that are the founder's, numbered P1…, few: which providers and in what order, any payment, separate accounts or linking, whether email is asked for at all.
- Out: writing product code, changing `infra/`, creating any resource or account, passkeys and email sign-in beyond one paragraph on whether this design leaves room for them.

## Acceptance criteria
1. The report's first lines say what new charges would appear, per provider, with the source for each figure or "could not be read".
2. For each provider the founder's set-up steps are listed in order, and what could block strangers from using it is named.
3. The account question (separate or linked) has a recommendation, and the schema change is shown.
4. The build tasks are ordered with acceptance criteria; `scripts/work-check lint` passes; no file outside the report and this task's directory changes.

## Budget / stopping condition
About 80 tool steps. If the providers' documentation and pricing cannot be read from this session, write the design from what is known, mark every such claim **[inferred]**, and list at the top exactly which facts the founder or a later session must confirm before any payment.
Review rounds: 0
