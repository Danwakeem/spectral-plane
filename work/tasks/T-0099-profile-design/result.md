---
task: T-0099
author: architect
---

## Summary
`docs/research/R-0017-profiles.md` designs a small profile (display name and picture) and how comments show it. No product code.

- **What exists, from the code:** accounts have no name or picture. The session's name is the oldest identity's `display_name`. GitHub's is the `login`, not the real name. Neither provider's picture is kept. Comments carry `label`, `via` and `via_name`. Pictures are page-bound (`images.artifact_id NOT NULL`) and public at `/i/`. The app's policy, `default-src 'none'`, loads no image at all. The Claude chat view blocks our origin (T-0096).
- **Proposal:**
  - **Fields:** two, as columns on `accounts`, editable only from a session on the Account page. Start empty; the provider's name and picture are offered with one press each.
  - **Name rules:** 1–50 characters, the comments' refused characters plus invisibles, reserved names, not unique.
  - **Picture:** fetched from the provider at 96 px, PNG/JPEG, at most 16 KB, stored in R2. Served only to the owner's session on the app. Inline as `data:` in the chat view through `preview_page`'s new `people`, with initials as the fallback; at most about 22 KB per person. Never on `speck.page`, so no `spectral-image-shrink` is needed.
- **The crux (§4):** the server cannot tell the view's Save from the model's `add_comment` by credential, arguments or any spec marker. It can by tool name, because hosts must keep `["app"]` tools from the model. An app-only `save_comment` therefore labels "typed by the person in the chat view". The study states what forges it: clients that ignore visibility, the app's token, a breached bridge. The label is never a permission, and R-0016 §7.1's rule stands. This amends C10, so it is decision U7.
- **Stopped, not assumed:** showing the picture on `app.speck.page` needs `img-src 'self'`, a relaxation of the app's policy. It is decision U6, with a no-change option (initials only in the app).
- **Decisions U1–U10** with a reply line. **Four build tasks** in order: name in comments; your words in the chat view; picture from the provider; upload. Each has risk, acceptance and founder steps.

## Acceptance criteria
1. **The study cites its sources.** Code is cited by path and function at `fcfb621` (and T-0097 at `6c312b5`). Outside facts (MCP Apps spec 2026-01-26, Google OIDC, GitHub REST) are cited with links and dates. Claims are marked read, tried or inferred. Nothing was tried: no prototype was made.
2. **Every scope bullet is answered:**
   - what exists: §1;
   - the profile: §2;
   - the picture, including moderation, the third boundary, and the chat view's stated way (`data:` in `preview_page`, up to about 22 KB a person, initials on `error`): §3;
   - person versus model: §4;
   - comments with people in them, `list_comments`, renames, suspension and erasure: §5;
   - who sees a profile and published pages: §6;
   - capabilities and agents: §7;
   - privacy: §8;
   - abuse: §9;
   - cost: §10;
   - teams, followers, public profiles, mentions and notifications in a paragraph each: §11.
3. **Decisions and tasks:** §13 has U1–U10, each with options, a recommendation and the reply line. §12 has four ordered tasks, each with acceptance criteria.
4. **What could not be verified:** §15.
5. **Lint:** `scripts/work-check lint` passes (below).

## Not verified
- **Host behaviour:** whether Claude, ChatGPT and Grok enforce tool visibility as the spec says; whether Claude's view allows `data:` images; what `_meta` they send on forwarded calls.
- **Provider pictures:** the size parameters and byte sizes.
- **Untried designs:** the JPEG metadata strip; the cookie behaviour of the app's picture route.

Founder steps in tasks 2 and 3 check the host questions.
