---
task: T-0120
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 6ba930787874b4b48f493837a86390e28df7d199
verdict: pass-with-notes
---

# Round 1 (at 585974c, the only round)

**Re-based:** the document was re-based onto 0130e92 (T-0119 merged) as 6ba9307 with an identical patch (`git patch-id` 08b19bad014ae7b648ebcac6cfbdf89697518c73 for both `git diff a79e3e7 585974c` and `git diff 0130e92 6ba9307`), so this review stands for 6ba9307.

**T-0119 on main, against B1's dependencies (S10, S11):** T-0119 built what B1 needs: `/pages/<id>`, `/_frame/pages/<id>?v=`, `framePolicy`, the shell's `frame-src` and `previewMyPage`. Three things it built differ from what R-0020 assumes, and the build contracts must carry them:
- `/pages/<uuid>` with no session still answers `303 /` (`app-react.ts` line 450), so S1 applies to it unchanged.
- The view's loader finds the page in the person's **own** page list (`getPages`, `page-comments.tsx` line 29), so a grantee's page would show "There is nothing at this address". B2 must change the loader, not only the capabilities.
- `previewMyPage` asks for no `people`, and "Open page" opens the public link (S4).

## Verdict

**pass-with-notes.** `docs/research/R-0020-sharing-visibility-organizations.md` meets the five acceptance criteria. It recommends one model and one way to serve a restricted page: the app's frame and the chat view only, with `speck.page` serving public pages only. Built as written, none of its recommendations opens a boundary:

- **Publish keys:** no grant, invite or organization holds, shows or uses a key.
- **Take-down:** unchanged. Rule 4 of `roleOf` gives collaborators nothing on an archived or founder-removed page.
- **Public viewer:** public pages are served from the same rows, and `workers/view` does not change.

I re-ran the prototype and its output matches `run-output.txt` byte for byte.

There are no blocking findings. Two things in the text are wrong, though, and the build contracts must carry the fixes:

- **A shared app link clicked from a chat or mail lands on the signed-out home page.** The design never accounts for the session cookie being `SameSite=Strict`. A person with access loses the page they were sent. I tried this; see S1. The fix already exists in the code: the hop page `/authorize` uses.
- **The a4 popup result does not show what the design says it shows.** In this harness Chromium opens a popup with no user activation at all (S2). The recommendation still stands: the app's own Open button is the safe choice either way. Only the wording in §3.1.1, §4 and §14 is wrong.

## Checks

| Check | Result |
| --- | --- |
| `git diff --stat origin/main HEAD` | 5 files, all new: R-0020, and `contract.md`, `result.md`, `prototype/proto.mjs` and `prototype/run-output.txt` under the task. No product code, test or governance file. |
| `scripts/work-check lint` | `work-check: 115 task(s) ok` |
| `proto.mjs`, copied to `$TMPDIR/spectral-plane/T-0120-review/` and run with `NODE_PATH` set to the repository's `node_modules` (Chromium 156.0.8078.4) | The output is byte-identical to `run-output.txt`. |
| Code citations | `mayActOn` line 182 and `mayReach` line 192: match. `takeScreenshot` loads `/a/<linkId>` with no credential (line 3032): matches. `readPagePicture` is owner-only through `mayActOn`: matches. `previewArtifact` uses `mayReach`, live and not suspended: matches. `page_folders` is keyed by `artifact_id`: matches. There is no `_frame` route on `main`. It is built on branch `t-0119-main` (T-0119, in review). |
| "No return-to after sign-in" (§1) | **Partly wrong.** `signedInPage` already resumes to a saved target for agents (the `__Host-authorize` cookie, `resumeTarget`). `__Host-return` should reuse that pattern rather than add a second one (S12). |
| Free plan figures (§9) | D1 5M rows read and 100k rows written a day; Workers 100k requests a day. These match R-0001. $0 is plausible: nothing new is bought, and a restricted open costs a few dozen rows. |

## Acceptance criteria

1. **Met.** One model and one serving option, with exact policies. The frame policy is R-0019 §4.2's, unchanged. §3.1 to §3.5 say, option by option, what leaks. Two gaps belong in contracts, not in another design round: S1 (the `SameSite=Strict` session on a cross-site click) and S5 (third-party previews already posted).
2. **Met.** `roleOf` (§5.3) and the table (§5.4) can be implemented in `mayActOn`'s place without another design round. The ambiguities below are small: S6 (account ids in labels), S8 (granting to an organization you are not in) and S9 (atomic acceptance). Each has an obvious answer that a build contract can fix.
3. **Met, with order notes** (S10, S11). B1 to B4 each have scope, risk, acceptance and founder steps. V1 to V6 each have options, a recommendation and a reply line. V3 and V6 should say more before the founder answers (F1, F2).
4. **Met.** Claims are tagged, and the prototype reproduces from the text. Two "[tried]" claims prove less than they say:
   - a6, "the same 404 bytes": the stand-in returns one constant for both cases, so this shows the intent, not the real route.
   - a4, "with the popup blocker on": see S2.
5. **Met.** See Checks.

## 1. Every read path, and whether the design covers it

| Path | Where it reads | Covered for a restricted page? |
| --- | --- | --- |
| `/a/<linkId>` (`resolve`, `resolvePage`) and the `og:`/`twitter:` tags | `readLinked`, `readLinkedPage` | Yes, by the new condition. |
| `/a/<linkId>/preview.jpg` | `readLinkedScreenshot` | Yes. |
| `GET /s/` | `readLinkedSlots` | Yes. It reads `links` only, so the condition needs a subquery on `artifacts`. |
| `POST /s/` | `isLinkLive`, and the `live` and `artifact` fragments of `changeSlotAsGuest` | Yes. Same note: about five edits, not literally "one condition". The claim holds in substance. |
| `/i/<imageId>` | `readImage` | **No, on purpose (V6 a).** One consequence the decision text does not state: someone holding an image id **and** the link id can tell "restricted and live" (`/i/` gives 200) from "archived" (404). See F2. |
| Screenshots | `screenshotTargetOf`, `screenshotCandidates` | Stated only as "the job must skip restricted pages". Both queries need the condition. See S3: otherwise the frequent job stalls, or a failed Browser Run call is spent. |
| Card picture `/_api/pages/<id>/picture` | `readPagePicture` | Yes: through `roleOf` (§5.4). |
| `get_artifact`, `show_page`, `getArtifact` by link | `mayReach` | Yes: unchanged for strangers, widened by grants. A stranger holding the link of a restricted page gets `not_found`. |
| `read_artifact`, `preview_page`, `list_comments`, `read_state`, `wait_for_state` | `mayReach` / `mayActOn` | Yes, per §5.4. |
| `list_artifacts`, search, `listMyPages` | owner-scoped queries | Yes: own pages only; "shared" is a new scope. |
| The founder key | `mayReach` | Reads every restricted page. This is intended (operator reach), but the founder should be told (F3). |
| Third-party unfurls and caches from while the page was public | outside our system | Not mentioned (S5). |
| T-0119's `/_api/pages/<id>/preview`, `/_api/pages/<id>/comments` and `/_frame/` | `previewMyPage`, `listMyComments` | Not on `main`, so not in the table. B1 and B2 must map them to `roleOf` (S10). |

For someone without access, a restricted page answers like an unknown or archived link in every place but `/i/`.

## 2. The prototype, and my probes

Scratch: `$TMPDIR/spectral-plane/T-0120-review/` (`proto.mjs`, `out1.txt`, `probe.mjs`). Same `*.localhost` mapping, Chromium 156.0.8078.4, headless, popup-blocking flag removed.

- **The signed-address leak (b3, b4):** supported. Copied, the token opens the page in another context, and a link from another site opens it too.
- **The cookie options (c1 to c5):** supported. `Lax` follows a cross-site link and a hostile page's own navigation (c2, c4). `Strict` does neither. No cookie leaves an opaque-origin `fetch` (c3). COOP shows the opener a closed window under `Lax` (c5).
- **The frame opening a tab (a3, a4):** a3 is supported. **a4 is not evidence of what the design says.** In probe r4, a fresh page in the same harness called `window.open` on load, with no activation at all, and a tab opened. So headless Chromium here blocks no popups, and "a tab opened anyway, with the popup blocker on" says nothing about a person's browser (S2). The design's choice still stands: any click inside the frame, even on plain text, gives the page about 5 seconds of activation.
- **r1 (mine, the important one):** a person signed in with the app's real `SameSite=Strict` session clicks `app…/pages/<id>` on another site. The request carries no cookie. `app-react.ts` answers `303 /` (line 393), the redirect carries none either, and the person ends up on the **signed-out home page**. The page they were sent is lost.
- **r2 (mine):** a hop page (a meta refresh from our own document, as `/authorize` does at `app.ts` line 435) gets the cookie sent and shows the page.
- **r3 (mine):** the [inferred] `__Host-return` claim holds for a provider that redirects back by GET. A `Lax` cookie set on a same-origin form post comes back after a cross-site 302.

## 3. Authorization (§5.3, §5.4)

`roleOf` is complete for owner, editor, viewer, organization member through a grant, stranger and link holder. It also covers a suspended account (no principal), an archived page and a founder-removed page (rule 4 for collaborators). The owner keeps rule 1; `putBack` already stops an owner from undoing a founder take-down, and nothing in sharing changes that.

I found no escalation of these kinds:

- An editor cannot share, change visibility or take a page down.
- An organization member cannot invite.
- An invite is 256 bits, stored as a hash, single-use, and answers with one page for every bad state.
- A key cannot widen sharing.
- A grant never touches a key.

These need deciding in contracts:

- **Account ids reach collaborators (S6).** `list_comments` returns `label` (`user:<account id>`) for every comment. `get_artifact` returns `versions[].createdBy` and `takedown.createdBy`, which carry the same labels. §5.4 gives these to viewers and editors, while §7.2 promises "never an account id". The author key in `preview_page` exists precisely to avoid exposing account ids.
- **Organization invites outlive their maker's role (S7).** An owner who is demoted or removed keeps any unused organization invite they made, and can accept it themselves to come back in.
- **Granting to an organization (S8).** Nothing says the page owner must be a member of the organization. An organization grant takes effect without anyone accepting, so it would push a page into strangers' "Shared with me".
- **Accepting twice (S9).** "First account to accept spends it" must be one conditional write. Otherwise two accepts at once both get a grant.

## Suggestions (none blocks)

1. **S1 (B1, B2): the hop for a cross-site click.**
   - `/pages/<id>` with no cookie and `Sec-Fetch-Site: cross-site` answers a hop page, as `/authorize` does. Only with no session after the hop does it answer `303 /`.
   - `/invite/<secret>` needs the same hop. Otherwise a signed-in invitee sees the signed-out invite page and signs in all over again.
   - Acceptance: an app address clicked from another site opens the page for a person with access.
   - §3.1's claims about a leaked address stay true.
2. **S2 (fix the text in the build contract or README):** a4 is a harness artifact. Keep the Open button.
3. **S3 (B1): restricted pages in both screenshot queries.** Add the condition to `screenshotCandidates` as well as `screenshotTargetOf`'s `live`.
   - If only `takeScreenshot` skips, the 10-minute job (`limit: 1`, newest first) picks the same restricted page every time, and no other page gets a screenshot.
   - If only the candidates skip, `screenshotAfterWrite` still spends a counted Browser Run call on a 404.
4. **S4 (B1): what the card and T-0119's "Open page" do for a restricted page.** Today both open the `speck.page` link. For a restricted page they must open the app view. The visibility switch should warn that a page using state (`/s/`) stops showing it.
5. **S5 (B1, switch dialog and README): previews already posted.** Going restricted does not recall previews already posted in chat apps (title, description, picture, cached by the chat app), nor copies people saved. Going public again reopens the old link for everyone who ever had it.
6. **S6 (B2, B3):** collaborators get labels without account ids, or the design accepts exposing them in so many words.
7. **S7 (B4):** removing or demoting an organization owner revokes the invites they made, or accepting checks that the maker is still an owner. Deleting an organization deletes its invites too.
8. **S8 (B4):** a page may be granted only to an organization its owner belongs to. Say what happens to the grant when the owner leaves it. "Offer members by name" must not grant without the person accepting, or the design must say why that is fine.
9. **S9 (B2):** accepting is one conditional statement or batch (`used_at IS NULL AND revoked_at IS NULL AND expires_at > now`) that also writes the grant. Add a cap on grants per page; §9's "under 60 rows" assumes one and none is stated.
10. **S10 (B1, B2): split the work by capability, not by adapter.** A core capability serves MCP, `/v1` and the app alike: switching `listComments` to `roleOf` in B2 changes MCP too. Map T-0119's `previewMyPage`, `listMyComments` and `/_frame/` explicitly.
11. **S11 (order):** B2's acceptance ("comments on a private page in the app") needs R-0019 B3 (writing comments in the view), which the plan lists only as running beside B1.
    - B1 needs from T-0119: the `/pages/<id>` view, `/_frame/`, `framePolicy`, the shell's `frame-src` and `previewMyPage`.
    - B1 is useful alone: private pages for the owner, in the app and in the chat view.
12. **S12 (B2): `__Host-return`.** Reuse the `__Host-authorize` / `resumeTarget` pattern rather than a second resume cookie.
13. **S13 (B2): who sees the access list.** Decide whether collaborators see who else has access. Their names already reach each other through comments and `preview_page`'s `people`. The design doesn't say.
14. **S14 (optional, B1): a hint in the unknown-link answer.** The one answer for unknown, archived and restricted links could carry "If this page was shared with you, open it in Speck". That helps people holding a pre-switch link without telling the three apart.

## For the founder, before answering V1 to V6

- **F1 (V3).** The text says "when a member leaves, their pages leave with them". Under (a), it also means:
  - A departing person keeps full control of the company's pages: edit, archive, revoke the organization's access, and keep the content.
  - Nobody in the organization can take over a page, take it down or re-share it.
  - If the owner's account is suspended, the pages vanish for the organization.
  - There is no "transfer ownership". A middle option worth naming: a person owns, and ownership can be transferred to another member. That is much smaller than (b).
- **F2 (V6).** Under (a), a picture of a restricted page is public to anyone holding its address until the page is archived. That includes collaborators you later remove, and agents' chat histories, which hold the `imageUrl`. For a company, the pictures (charts, screenshots) are often the sensitive part. A third option exists: for restricted pages, the frame and `preview_page` put the pictures into the document as `data:` addresses. The frame policy already allows `data:`.
- **F3 (V1, and generally).** "Private" is not private from the operator: the `founder` key reads every restricted page (`mayReach`).
- **F4 (V2, V5).** Edit on a **public** page lets the editor change what the whole world sees at your link, under your account.
