---
task: T-0122
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 5f21083d1eae7636048f9c2b8b426108f8e059bc
verdict: pass-with-notes
---

# Round 1 (at 5f21083, the only round)

## Verdict

**pass-with-notes.** The revised `docs/research/R-0020-sharing-visibility-organizations.md` (revision 2) meets the five acceptance criteria. It records each of the founder's answers faithfully. Built as written, none of B1 to B7 opens one of the three boundaries, either during a task or between two:

- **Publish keys.** No organization holds a key. No tool or `/v1` route makes an invite, a grant or a move, or makes a page public. A key can only narrow (`visibility: "restricted"`; `"public"` is refused).
- **Take-down.** Unchanged. `roleOf` rule 5 gives members and grantees nothing on an archived or founder-removed page. `putBack` still refuses the owner on a founder take-down, and moving a page does not change that: `takenDownByFounder` is read from `takedowns`, not from the owner.
- **The public viewer.** It serves public pages only, from the same rows, and `workers/view` does not change. A restricted page answers as an unknown link at `/a/`, `preview.jpg` and `/s/`, so the link-preview tags go too. Neither screenshot query takes it. Its pictures stay at `/i/` by their unguessable address, as the founder decided (V6 a as fallback).

There are no blocking findings. One gap comes close: the words agents are told, and the "day this ships" section, leave out that a restricted page cannot use state (`/s/`). Restricted becomes the default for new pages, so on ship day every new page that uses state stops working without a word to the agent or the founder (suggestion 1). The founder was told in revision 1 that restricted pages lose state (V1 a, "Loses state and in-place links on restricted pages"), so this is a fix to the text, not a new decision. B1's contract must carry it.

## Checks

| Check | Result |
| --- | --- |
| `git diff --stat origin/main HEAD` | 3 files: R-0020, and `contract.md` and `result.md` under the task. No product code, test or governance file. |
| `scripts/work-check lint` | `work-check: 118 task(s) ok` before this file was written; re-run after (see the end). |
| `mayActOn` line 182, `mayReach` line 192, `personOf` line 2329 (`capabilities.ts`) | Match. |
| `suspended` line 28, `guardSql` from line 45, `SHOWN`, `commentBytes` (`store.ts`) | Match. `suspended` is `EXISTS (… JOIN accounts sc ON sc.id = sa.owner …)`, so a page whose owner is an organization id is never suspended. That is the property §5.1 relies on, and it does not hide public organization pages from the viewer. |
| One owner column for pages, limits and folders (§5.1) | **True.** `guardSql`, `commentBytes`, `listMine` (`a.owner = ?1`), `folders.owner` and `page_folders.owner` (`0020_folders.sql`), `screenshot_calls.owner` (`takeScreenshot` passes `target.owner`) and `listFolders` are all keyed by the owner id with no join to `accounts`. An organization id placed there works through the same code. Not covered by §5.1's "three places": `commentLimitsSql` (line 85) and `limitsOf` (line 1119) read the overrides from `accounts` too, and `countImageFetch` counts per caller, not per page owner (suggestion 6). |
| Where `roleOf` must replace a check | Every check in the code is covered by a row of §5.4: `getArtifact`, `readArtifact`, `previewArtifact` and `listComments` (`mayReach`); `takeDownArtifact` and `putBackArtifact` (`actableState` with reach); `reviseArtifact`, `setState`, `readState`, `addComment`, `setCommentResolved` and `addImage` (`mayActOn` / `actableState`); `readPagePicture` (`mayActOn`); `listArtifacts`, `listMine` and the folder capabilities (owner = the caller's account). `takeScreenshot` has no caller check and is covered by S3. |
| `previewArtifact` requires `shown`; `readArtifact` does not | True. `readArtifact` checks only `mayReach`, so whoever manages a page can read an archived or founder-removed page's html (suggestion 4). |
| Frame address (`app-react.ts` `frameRoute`) | Session cookie, `Sec-Fetch-Dest: iframe`, `Sec-Fetch-Site: same-origin`, then `previewMyPage`. A member who has left is refused at their next load once `roleOf` reads `org_members` per request, as §6.5 says. `framePolicy` keeps `img-src data:` and has `connect-src 'none'`. |
| `hopPage` line 424, the hop rule line 437, `resumeTarget` line 393, `__Host-authorize` line 49 (`app.ts`) | Match. The hop happens before any lookup, so it answers the same for a known and an unknown id. |
| `header-constants.ts` `img-src data:` (§9.1) | True for `CSP`, so for both `framePolicy` and `previewPolicy`. `previewPeople` already inlines profile pictures as `data:`. |
| The account join (§5.1, "as it carries pages") | **Wrong.** `addIdentity` absorbs an account only if it owns no pages and no keys (`NOT EXISTS (SELECT 1 FROM artifacts WHERE owner = ?2)`, and `accountFacts.empty`). Pages are never carried. §17 flags this as unchecked (suggestion 5). |
| The `publish_artifact` description (§7.3) | Today's first sentence is as quoted (`mcp.ts` line 90). The same description goes on to teach state: "A page can keep state with set_state … fetch on /s/<its link id>" (suggestion 1). |
| T-0121 | Merged on `main` as 403fe03. The document (§1, §13 B4, §17) and `result.md` still call it "in review". B4's dependency is met. |

## Acceptance criteria

1. **Met.** The "Revised 2026-12-16" note and §0 record V1 a, V2 a, V3 b, V4 a, V5 b (per person and per organization), V6 c with a as fallback, and the invite link, each with the founder's words. A reader can tell what changed. §3.6 keeps V1 revisable, with what each other option would touch.
2. **Met.** Organization ownership (§5.1, §5.2, §6), the space (§8), moving (§6.4, §8.3) and the default setting (§7) are specified closely enough to build. `roleOf` (§5.3) and the table (§5.4) cover every existing capability, including T-0119's and T-0121's. The table covers PO, OO, OM, E, V, S, L and F, and the text covers suspended accounts, archived pages and founder-removed pages. §7.3 gives the exact answer and words for agents. The state words are the gap noted above (suggestion 1).
3. **Met.** §15 maps S1 to S14, F1 to F4 and the loader note, and each mapping holds up in the text:
   - S1, S12: the hop and resume (§3.1, §10; B1, B4).
   - S3: both screenshot queries (§3.1; B1).
   - S6: no account ids (§5.4; B4, which comes before any second person can reach a page).
   - S7: revocation and "the maker may still invite" (§6.5, §10).
   - S8: grants only to one's own organizations, with removal when the granter leaves; no grant without accepting (§10; B7).
   - S9: one conditional batch and 50 grants a page (§10).
   - S13: the access list is for manage only (§8.4).
   - S14: left out, with a reason (§3.3).
   - F1: superseded by V3 b.
4. **Met.** B1 to B7 each have build, acceptance, needs and founder steps, and the order is sound:
   - B1 is useful alone, and restricted pages exist only for their owner until B3 or later.
   - Between B1 and B2, pictures fall back to `/i/`, which is the decided fallback, so no boundary is open.
   - B3 brings `roleOf` with organizations of one owner. Nobody else can join before B4, which brings invites, rule 6 and S6 together.
   - B5 needs B4's invites, and B7 comes last.

   None needs a feature flag: each merged task is complete for what it serves. O1 is a real founder decision: it changes rule 6, the dialogs and §8.5. Its options, recommendation and reply line are concrete.
5. **Met.** See Checks.

## Probing the boundaries (none found open)

- **A restricted page on `speck.page`.** It answers as an unknown link at `/a/` (with its `og:`/`twitter:` tags), at `preview.jpg` and at `/s/`, through the condition in the six store reads. Neither screenshot query takes it. `/i/` serves its pictures by address only (V6 a, decided; F2's residue is stated in §9.2). In the app, `/pages/<id>` hops before any lookup, then gives 404 for an unknown or refused id.
- **A member who left.** `roleOf` reads `org_members` on every request, and the frame address and every `/_api/` read go through it. The org invites the member made are revoked in the same batch. Still exposed, and stated: picture addresses they already saw (§9.2).
- **A move that widens access.** A move never changes visibility. Grants are kept. The confirm dialog (§8.3) names who gains and who loses access. Only manage on the source plus membership of the destination may move, by session only. One gap is not a widening of public access: see suggestion 4 on founder-removed pages.
- **Replaying an invite.** The acceptance is one conditional `UPDATE … WHERE used_at IS NULL AND revoked_at IS NULL AND expires_at > ? AND <the maker may still invite>`, and the grant or membership is written only if that row now names this account. Single use. The secret is stored as a SHA-256. GET changes nothing. A signed-out visitor or a link preview sees no title, inviter or role.
- **Keys.** A member's key edits as OM. It cannot archive, change visibility, share or move. An organization's default can make an agent's new page public, but only an owner sets that default (§7.1), so a key still cannot widen anything itself.

## Suggestions (none blocks)

1. **B1: state on restricted pages, in the words and on ship day.** The frame has `connect-src 'none'`, and `/s/<linkId>` answers unknown for a restricted page. So on a restricted page:
   - a page's own state calls fail, and the person sees "no state";
   - `wait_for_state` never hears from the page;
   - a form or poll an agent builds the way `publish_artifact`'s description teaches does nothing.

   §7.3 replaces only the description's first sentence and keeps the state paragraph. §7.4 does not say that, from ship day on, every new page that uses state is affected, the founder's agents' pages included. B1 should:
   - add to the description and `set_state`: "A restricted page cannot use state: its script's requests to /s/ fail. Ask the person to make the page public first if it needs state.";
   - say in §7.4 or B1's README that state works only on public pages;
   - consider a `stateUnavailable: true` (or similar) in the publish answer for a restricted page whose html names `/s/`.

   The founder already knows that restricted pages lose state. They should also be told it now covers new pages by default, since their own default starts as restricted (§7.4).
2. **B3: suspension and organizations (take-down's neighbour).** §5.1 makes "one member's suspension does not hide the organization's pages" intentional, which is right for a real team. But sign-up is open to anyone, and any account can make 3 organizations where it is the only owner, with public as the default. Suspending that account then hides none of its organizations' public pages: the founder's one-step lever for abuse (R-0010 S2) no longer covers them. The founder can still take pages down one by one with the founder key. Recommended for B3: an organization's pages count as suspended when every owner of it is suspended (extend `suspended(...)` to that case). At least, state the gap in §6.5 and the README.
3. **B3: keep `mayReach` beside `roleOf`.** §5.3 says `mayReach` stays, unchanged. B3's build line says "`roleOf` … in place of `mayActOn` / `mayReach` in every capability". Read literally, B3 drops the founder key's reach: rule 2 gives a key with no account nothing. B3's contract should say that column F of §5.4 is kept, and test it with the founder key on an organization's page.
4. **B3: founder-removed (and archived) pages and moves.** `readArtifact` and `getArtifact` check only `mayReach`, not `shown`, so manage can read an archived page's html. Moving a founder-removed Personal page into an organization therefore gives that organization's other owners the html the founder removed. "Moving makes nothing visible" (§5.4) is true of the viewer but not of the API. Either refuse moving a page taken down by the founder ("only the person who runs the service can put it back; it cannot be moved"), or state it.
5. **B3, B4, B5: the account join.** Absorption requires the absorbed account to be empty (no pages, no keys). §5.1 should not say the join "carries pages". Under the design, an account can be empty of pages yet hold `org_members` rows, made invites or grants. Absorbing it leaves those rows on an account nobody can sign in to. That loses access, and if it was the last owner, it leaves an organization with no owner who can act. Either add "no `org_members`, no live `invites`, no `page_grants`" to the emptiness test (simplest, and consistent with today), or carry the rows across in the same batch, handling a membership both accounts hold.
6. **B3: the other readers of `accounts` overrides.** `commentLimitsSql` (`store.ts` line 85) and `limitsOf` (refusal words) read `limit_bytes` and the others from `accounts` only. They need the same `COALESCE(accounts, orgs, default)` as `guardSql`, or an organization's override applies to pages but not to comments, and the refusal names the wrong number. `countImageFetch` stays per caller. That is fine, but §5.4's "every limit is the space's" should say so.
7. **B1: existing tests that publish with a person's key.** `workers/api/test/accounts.test.ts` and others publish with account keys and read `viewUrl` as a `speck.page` link. With accounts defaulting to restricted, those answers change. B1's acceptance ("every existing viewer test passes unchanged") holds for `workers/view`. API tests that rely on the old default need `visibility`, or an account set to public, and the contract should say which, so that the worker does not loosen a test to make it pass.
8. **Text: T-0121 is merged** (403fe03). §1, §13 B4, §15 S11 and §17 still say "in review", and the code is cited at `fd3a7e4`. Update when the build contracts are written.
9. **B3: an organization each with a full allowance.** 3 organizations of 100 MB each, plus the person's own 100 MB, is 400 MB per account under open sign-up (§12). It is $0 on R2's 10 GB. But it multiplies what one stranger can store by four, and that choice is the founder's to know about. Put it in B3's founder steps, or lower organizations' default `limit_bytes`.
10. **B2: the size of the chat view's answer.** Inlining makes `preview_page`'s html up to about 3.7 MB. §17 already says chat apps' limits are unknown. B2's acceptance should include one real try in Claude with a page at the budget, and a lower budget for the chat view if that fails.
11. **Small, for the contracts:**
    - `list_artifacts` with `scope: "org:<id>"` for a non-member should give the same answer as an unknown organization (§11 does not say).
    - B5 and B6 overlap: §10 lets whoever manages a page make page invites, organization owners included, while B6 lists "page invites for an organization's pages" again. Say which task builds it.
    - `movePagesToSpace` trusts the client to have shown §8.3's dialog. That is acceptable for this stage, but it means an agent driving the app's `/_api/` with a session could move pages silently. A session is a person's own, so this is a note, not a gap.

## What I could not check

- Real D1 or workerd cost of `roleOf`'s joins and of inlining. Nothing was built; I relied on the design's own figures and R-0001.
- The Notion and Excalidraw+ quotations: not re-fetched. They inform presentation only, and no decision rests on them.
- The browser behaviour of the hop for `/pages/<uuid>`. The mechanism is the existing `/authorize` one, which the T-0120 review tried (r1, r2).
