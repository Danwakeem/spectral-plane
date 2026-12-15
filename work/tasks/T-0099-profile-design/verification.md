---
task: T-0099
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 903157633566a82a0170a625174a8ee0aec4e754
verdict: pass-with-notes
---

# Re-attested at 9031576

The branch was rebuilt as one commit on the new `origin/main` so CI's gate can pass. The review below was done at `80dffee`. I checked, with git, at `9031576`:

- `HEAD^` is `origin/main` (`215c69c`), and `HEAD` has one parent.
- `git diff 80dffee HEAD -- docs/research/R-0017-profiles.md work/tasks/T-0099-profile-design` is empty: the reviewed files are byte-identical.
- `git diff --stat origin/main HEAD` touches only `docs/research/R-0017-profiles.md` and `work/tasks/T-0099-profile-design/` (`contract.md`, `result.md`): 3 files, 618 insertions.
- `scripts/work-check lint` passes (`95 task(s) ok`).

The verdict stands: **pass-with-notes**, with the same suggestions S1 to S6.

# Round 1 (at 80dffee, the only round)

## Verdict

**pass-with-notes.** `docs/research/R-0017-profiles.md` meets all five acceptance criteria. I checked every code claim the recommendation rests on against this branch, and each one is true. The MCP Apps rules that the app-only `save_comment` design rests on are in the cited spec, word for word. The one relaxation the design needs (`img-src 'self'` on `app.speck.page`) is put to the founder as U6, with an option that changes nothing (U6 b). The public viewer, publish keys and take-down are unchanged. The cost is $0, with no new product. There are no blocking findings. The notes below are suggestions.

## Checks

| Check | Result |
| --- | --- |
| `git diff --stat fcfb621..HEAD` | 3 files: `docs/research/R-0017-profiles.md`, `work/tasks/T-0099-profile-design/contract.md`, `result.md`. Nothing else. |
| `scripts/work-check lint` | `94 task(s) ok` |

## Acceptance criteria

1. **Met.** Code is cited by path, and often by line, at `fcfb621`. Outside facts (MCP Apps spec Stable 2026-01-26, Google OpenID Connect, GitHub "Get the authenticated user") are in §14 with addresses and the date read. Claims are tagged read, tried or inferred. The study says plainly that nothing was tried.
2. **Met.** Each scope bullet has a section (§1 to §11). The chat view has one stated way to show a picture where requests to our origin are blocked: `preview_page` gains `people`, with `data:` pictures of at most 16 KB, about 22 KB of base64 a person, at most 20 people, and initials on the image's `error` event (§3.5).
3. **Met.** §13 has U1 to U10, each with options and a recommendation, and the reply line is at line 42. §12 has four ordered tasks (plus a line for C11's page), each with risk, acceptance and founder steps. Task 1 is the smallest usable piece (display name only, shown in comments).
4. **Met.** §15 lists host behaviour (visibility enforcement, `data:` in Claude's view, `_meta`), provider picture sizes, the JPEG strip, the cookie behaviour, byte counts, and T-0097 being read at an unmerged commit.
5. **Met.** See Checks.

## Claims checked against the code (all true)

- **App policy.** `workers/api/src/app.ts:74` is `default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`. No `img-src`, so no image of any kind loads, `data:` included. "Signed in as" with `session.name` is at line 224.
- **The session's name.** In `store.ts`, `findSession` takes the `display_name` of the oldest identity (`ORDER BY created_at, provider, subject LIMIT 1`).
- **Providers.** `github.ts:32` asks for scope `user:email`. Line 144 returns `name: login`. `google.ts:36` asks for `openid email profile`. Line 218 keeps `name`, or "Google account". Neither file reads `picture` or `avatar_url`. `SignInPerson` is `{subject, name, email?}` (`providers.ts:9`).
- **How a comment's author label is derived today.** `credentialOf` (`packages/core/src/capabilities.ts:970`) uses `principal.via ?? "session"`:
  - a session gets `viaName: null`;
  - `key-secret` and `legacy-list` get the name or the label;
  - `oauth` and `account-key` get the grant or key name, else "An agent" or "A key".

  Migration `0013` stores `label`, `via` and `via_name`. `toCommentView` returns all three, so `list_comments` exposes `user:<account id>`. `whoami` returns the same label (line 367).
- **"Session only" is checkable in the core.** The session principal is built without `via` (`capabilities.ts:2153`). Grants and keys set it (`auth.ts:134`, `:162`).
- **The chat view writes through `add_comment`.** `page-preview.html:391` has `writeComment`, which calls `add_comment`. `preview_page` is `["app"]` (`mcp.ts:497`), the comment tools are `["model","app"]` (`mcp.ts:416`), and the view's resource asks for `resourceDomains: [origin]` (`mcp.ts:523`).
- **Pictures.**
  - `images.artifact_id` is `NOT NULL` (`0004`).
  - Only PNG and JPEG are accepted, by signature (`IMAGE_SIGNATURES`), with `MAX_IMAGE_BYTES = 500_000`.
  - The viewer serves only `image/png` and `image/jpeg` (`workers/view/src/index.ts:80-86`).
  - `spectral-image-shrink` only switches resizing on (`images.ts` header).
- **T-0096.** Its result says pictures at `/i/` are blocked in a request-blocking chat app, and suggests the `data:` route in `preview_page`. The view's resource is 66,068 bytes.
- **The MCP Apps spec** (fetched today from `modelcontextprotocol/ext-apps`, `specification/2026-01-26/apps.mdx`). Three things are verbatim:
  - the visibility rules: "Host MUST NOT include tools in the agent's tool list when their visibility does not include `"model"`" and "Host MUST reject `tools/call` requests from apps for tools that don't include `"app"`";
  - the restrictive default `img-src 'self' data:`;
  - "MAY forward any message from the View".

  `data:` with `resourceDomains` appears only in the spec's example code, not its rules, as the study says. The app-only visibility therefore exists as claimed. Whether hosts enforce it is correctly marked as not verified (§15).

## Binding rule and boundaries

- **Hypotheses are labelled.** The front matter says "design proposal … is not a decision", line 44 says "This study proposes; it decides nothing", and every recommendation is a numbered U-decision. Amending C10 is put to the founder as U7, not assumed.
- **The public viewer.** It is unchanged: profile pictures are never on `speck.page` (U6 a and b). The public option (U6 c) is named as a boundary change and not recommended. Bylines on published pages are refused (U10 a).
- **Publish keys.** Profile writes are session-only, checked in the core. `save_comment` grants nothing: it is a label, and R-0016 §7.1's rule stands. No new key path is added.
- **Take-down.** It is untouched (§8).
- **The app's policy.** Relaxing it is U6, flagged "This one relaxes a security policy, so it is yours", with U6 b as the no-change option. Task 3's risk is `boundary` if U6 a.
- **Cost.** $0 on the Free plan: D1 columns, at most 16 KB of R2 per person, and no new product. Notifications by mail are named as a likely new product that would need the founder (§11).

## Build tasks

The order is sensible: the name first (no boundary), then the chat-view label (`risk: boundary`, a new app-visible write), then the provider picture (the policy decision), then upload. Each task depends only on earlier ones. The sizes look about right for one contract each. Task 1's flag fails closed, and the task includes a smoke step.

## Suggestions (do not block)

- **S1. The "in Claude" badge is the client's own claim.** The badge comes from `via_name`, which for a grant is the client's self-declared `clientName` (§1.3 says so). §4.3 item 1 gives "the badge shows the client's name" as a defence against a non-Apps client calling `save_comment`, but such a client can register as "Claude". The study should say so, so that U7 a's label is weighed as forgeable in name too (R-0017 lines 236, 240-243).
- **S2. The fallback for an empty name is inconsistent.** §2.3 (line 130) falls back to the session's provider name, and §5.1 (line 264) falls back to "You". Task 1's contract should pick one.
- **S3. The form checks are misattributed.** §2.4 (line 134) credits the session, `csrf` and `Origin` checks to `SAME_ORIGIN_POSTS`. That is only the referrer `<meta>` (`app.ts:89`); the checks live in the form handling.
- **S4. APNG.** The `acTL` refusal is listed for uploads only (task 4). Task 3's provider fetch could refuse it too, so that no animated picture is ever stored. The risk is low while only the owner sees it.
- **S5. The spec citation.** §14 should give the spec as a full `https://github.com/…` link, and say which revision of the file was read.
- **S6. The stopping condition.** The contract said to stop and report if the app's policy needed relaxing. The study went on to finish the design and put the relaxation to the founder as U6, with a no-change option. That meets the intent (nothing is assumed), and the executive may want to note it as the accepted reading.

## Not verified

- Host behaviour, as the study's §15 lists: whether visibility is enforced, `data:` in Claude's view, and `_meta`.
- The live Google and GitHub picture addresses and their sizes.
- `store.ts` `readImage`'s liveness and suspension conditions were not re-read line by line. They are not load-bearing for the recommendation.
