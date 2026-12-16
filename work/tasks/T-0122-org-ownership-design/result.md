# T-0122 result

**Deliverable:** `docs/research/R-0020-sharing-visibility-organizations.md`, revised in place (revision 2), with a "Revised 2026-12-16" note at the top. Docs only: no product code, test or governance file changed.

## What changed in the document

- **Decisions recorded** (§0): V1 a (kept revisable: new §3.6 says what would change, and in which build task, if restricted pages are later served on `speck.page`), V2 a, V3 b, V4 a, V5 b per person and per organization, V6 c with a as fallback, and the invite link.
- **Organizations own pages** by putting the organization's id in `artifacts.owner`, the column that limits (`guardSql`), the page list and T-0118's folders are already keyed by. So an organization gets its own limits, folders and list without a second implementation (AP-003). `roleOf` (§5.3) gives three page roles: manage (the person owner, an organization's owners), edit (members, edit grants) and view (see and comment). The full table (§5.4) covers every capability, including T-0119's and T-0121's, the founder key, suspended accounts, and archived and founder-removed pages.
- **The organization's space** (§8): a rail with Personal, the organizations and Shared with me (a space button and a Sheet on a phone); drag and Move to… between spaces; a move dialog that names who gains and loses access; `movePagesToSpace` (§6.4), where a move never changes visibility.
- **Default visibility** (§7): `accounts.new_pages` and `orgs.new_pages`, NULL meaning restricted; a key can only narrow. The exact publish answer, tool description and server-instruction words for a restricted page. On ship day, existing pages stay public and every default, the founder's included, starts as restricted.
- **Pictures inline** (§9): exact-text replacement of known `/i/<id>` with `data:` in the frame and chat view, up to 2 MB a page; the fallback cases are listed precisely.
- **Every review note** (S1 to S14, F1 to F4, and the loader) is mapped in §15.
- **Build tasks B1 to B7** (§13). After B1, B2 and B3 can run in parallel. B4 needs T-0121.
- **One open decision, O1** (§14): what organization members may do (recommended: edit only).

## What I tried

- A throwaway Node script, `$TMPDIR/spectral-plane/T-0122/b64.mjs`, timed base64-inlining: 2 MB of pictures in 2.6 ms, 15 MB in 15.4 ms (Node 22, this machine).
- Notion's and Excalidraw+'s public help pages and changelog, read through a fetch tool on 2026-12-16 (§16).

## What I could not verify

- Excalidraw+'s roles, and who may move a scene between personal and workspace collections, are not on any page I found.
- Notion's rule for what happens to a page's own sharing when it moves into a teamspace is not on the pages I read.
- Inlining CPU in workerd or on Cloudflare: measured in Node only. B2 must measure it.
- Chat apps' size limits for a chat view's html with inlined pictures.
- What the account join (T-0094) must carry, beyond what §5.1 says; this was not read line by line.
- Firefox, Safari, HTTPS on the real hosts, and real unfurlers (as in revision 1).
- T-0121 is in review, not on `main`. Its names come from branch `t-0121-main`.

## Notes for the executive

- The contract names `workers/api/app/DESIGN.md`. The file is `workers/api/DESIGN.md`, and the screens are sketched within its rules.
- The review listed S12 to S14 beyond the S1 to S11 the contract names; they are carried as well.
