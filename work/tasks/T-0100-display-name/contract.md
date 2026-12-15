---
id: T-0100
title: A display name on your account, shown on comments
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-15: "flush out a user's profile, like adding a display name and an image … so our comment section … can show display names". The design is `docs/research/R-0017-profiles.md` (T-0099); the founder accepted every recommendation, U1 to U10 ("All recommended", 2026-12-15). This is R-0017 §12 task 1: the display name only. Pictures, the app's image policy, and the chat view's own-words label (`save_comment`) are later tasks.

Read R-0017 §2 (not the picture columns), §5, §6, §7 and §12 task 1, then `packages/core/src/capabilities.ts` (`credentialOf`, `listComments`, `whoami`), `workers/api/src/account.ts`, `app.ts`, `comments.ts`, `flags.ts`, `page-preview.html` and `DESIGN.md`.

R-0017 is not on this branch's base; the copy at `docs/research/R-0017-profiles.md` in the worktree is untracked and for reading only. Do not commit it (it merges with T-0099).

## Scope
- **Migration** `0015_profile_name.sql` (add-only): `accounts.display_name TEXT` (NULL: not set) and `accounts.profile_updated_at TEXT`. No picture columns.
- **Capabilities** (the only place that validates and authorizes, AP-009): `readProfile` and `setDisplayName`. Only a signed-in session on our app may set the name; a key or an OAuth grant is refused through every adapter. There is no MCP tool and no HTTP API route that sets it.
- **Name rules (R-0017 §2.2):** 1 to 50 code points after trimming, inner spaces collapsed; the refused characters listed there are refused with words saying which, never silently removed; the reserved names, compared after lower-casing, NFKC and removing spaces and punctuation; not unique. An empty submission clears the name (NULL).
- **Account page:** a "Your profile" card with the name field, prefilled with the provider's name as a suggestion when no name is set, and Save; `POST /account/profile/name` with the same session, csrf and Origin checks the page's other forms use; server-rendered, no script, styled per `DESIGN.md`. The app's top bar shows the display name when set.
- **Comments (R-0017 §5.1, §5.2, without the "typed in the view" row and without `author.key` or pictures):** `listComments` answers gain `author`: `{kind: "person", name}` for a session's comment, `{kind: "agent", name: <via name>, for: <display name or null>}` for a grant's or key's, `{kind: "agent", name}` for house keys. Names are looked up live, one lookup per distinct author (U8 a), so a rename shows on old comments. `label`, `via` and `viaName` stay as they are. Never an address, address hash, provider, subject or another account's id. The `list_comments` tool description gains the sentence in §5.2. `whoami` gains `name`. HTTP and MCP answer alike.
- **Chat view** (`page-preview.html`): a comment's header shows, for an agent, the `bot` icon and "Claude, for Dan" (or just the agent's name when there is no person's name); for a person, an initials mark (R-0017 §2.5: escaped text in a span, colour class from a closed set chosen in code) and the name, or "You" when unset. Set with `textContent` only.
- **Flag** `spectral-profiles`, failing closed: off, `author` and `whoami.name` are absent, the card is hidden, the route answers as if it did not exist, and the chat view looks as it does today. The executive creates the flag; do not call PostHog.
- A smoke step in `scripts/smoke` with its passing and failing case (off-path: "OFF, not checked", as the comments steps do); README ("The Account page", "Comments"); founder steps in this task's own folder.
- **T-0098 (bubbles) is changing `page-preview.html` in parallel.** Keep your change to that file small and local to the comment header and its styles, so the two merge cleanly.
- **Never change a file in another, already-merged task's folder** (CI's gate refuses it).
- Out: pictures and anything in R-0017 §3; `save_comment` and the "in Claude" badge; the comments page on app.speck.page; the public viewer (no author is ever shown on `speck.page`, U10); governance files.

## Threat model
- **A display name is untrusted text that reaches agents and HTML.** It is escaped everywhere it is drawn, capped at 50 code points, and described to agents as text, never instructions. `<script>` as a name shows as text in the app and the chat view (tests).
- **Only the person sets it.** A model holding a grant or key cannot rename the person (U9): test each adapter.
- **No new exposure.** `author` carries no address or account id of anyone else; the three boundaries (publish keys, take-down, what the public viewer serves) are untouched, and the app's Content-Security-Policy does not change.
- No timers in product code (FDN-027).

## Acceptance criteria
1. Signed in with the flag on, saving a name on the Account page shows it in the top bar and on the card; clearing it returns to today's fallback; each refused character, a reserved name in any case and spacing, and 51 characters are refused with words.
2. A key or grant cannot set the name through HTTP or MCP.
3. `list_comments` shows `author` as specified, with a rename visible on old comments and never an address; `whoami` shows `name`; HTTP and MCP agree.
4. The chat view's comment header shows the name or "You" with initials for a person and "<agent>, for <name>" with the bot icon for an agent (browser test, both host shapes); a hostile name shows as text.
5. Flag off: everything answers and looks as it does today (tests).
6. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened; README and founder steps are accurate. After merge: the deploy's smoke passes, and the founder sets a name and sees it on a comment in a real chat app.

## Budget / stopping condition
About 140 tool steps. Stop and report rather than widen if the name cannot be shown without changing the app's Content-Security-Policy, or if an existing security test can only pass by weakening it.
Review rounds: 2
