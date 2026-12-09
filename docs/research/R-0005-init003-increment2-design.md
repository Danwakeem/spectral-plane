---
id: R-0005
task: T-0029
title: INIT-003 increment 2 design, updating a published page at the same link
author: architect
date: 2026-12-08
revision: 3
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-002, AP-003, AP-007, AP-009, AP-014, AP-017, AP-025]
---

# R-0005 INIT-003 increment 2: updating a published page at the same link

## 0. Summary

Today a published page can never change. Fixing a typo means publishing a second copy at a new link, and nothing can take the first one down. This design adds three things, in this order:

1. **Update a page at the same link.** You give an agent the link and say what to change. The agent looks the page up, reads the current version, and saves a new one. Everyone who has the link sees the new version the next time they open it. Pages that are already published work the same way, with no conversion.
2. **Take a page down, and put it back.** The link then says "Not found", exactly as if it never existed. Nothing is deleted, so it can be undone.
3. **Give a page a preview picture**, for when its link is shared in a chat app.

**Nothing gets lost.**

- Every version is kept. Going back to an old one adds it again as the newest, so history only grows.
- If two agents change the same page at once, the first one wins. The second is told the page has changed and must look again. It can't overwrite what it hasn't seen.
- If an agent's connection drops, it can safely send the same update again.

**Who can do it.** Only someone with one of our publishing keys. A guest with the link can look, but not change anything. I recommend that any of our keys may update any page whose link or ID its holder has, because "a different agent updates it" is the goal.

**Cost.** No new service and no expected charge: about **$0.85 a month**, the same as now. At 100 times the use, about **$12.71** in month 12, and **it would pass our $15 budget in month 16**, because every version is kept. This includes the storage price rise that Cloudflare announced for 2027 (§8).

**The main new risk.** Until now, a stolen publishing key could only create new pages. With updates, it could also change a page people already trust, if the thief also has that page's link or ID. We could see it in the history and undo it, but not prevent it.

**What you need to do:** make the six decisions in §1. Two of them include a small step from you: allowing the new commands in our agents' rules, and creating a key for a second agent.

**The plan** is five small build tasks and a clean-up (§10). Updating at the same link works after the third.

## 1. Founder decisions

Nothing here is decided. Each has a recommendation, and the design below assumes the recommendations.

**Decision 1. Who may update a page?**

| Choice | What it means |
| --- | --- |
| **A. Any of our publishing keys (recommended)** | Any agent you gave a key to can update any page, if it has the page's link or ID. Simple, and it is what "a different agent updates it" needs. A mistake shows in the history and can be undone. |
| B. Only the key that published it | Safer if a key is stolen, but a different agent could never update a page, so it misses the goal. |
| C. Permission page by page | The most control, but every page needs looking after. Better decided with sign-in, in increment 3. |

**Decision 2. Which of our own agents may use this?** Today only the executive may publish (FDN-024).

- **Recommended:** the same for reading, updating, taking down and putting back. The executive puts a page back only when you ask.
- **If yes:** the agents' rules must change **before** the new command is merged, because otherwise every agent here could run it. The exact lines are in §10, Task C. They are in a governance file, so they need your approval.

**Decision 3. Will you create a key for a second agent?** We can test two agents on our own machines, but showing the real thing needs a second agent with its own key.

- **Recommended:** yes, for one other agent you already use. You create the key and paste its fingerprint into Cloudflare, as you did for the first (`infra/MANUAL.md`), then add the key to that agent's connection settings. It costs nothing.
- **If no:** you could show it yourself with your existing `founder` key. That proves a different key works, not a different agent, so the milestone would stay unproven.

**Decision 4. How much history do we keep, and who sees it?**

- **Recommended:** keep every version, with no limit. Guests see only the newest. Agents with a key can see and restore the old ones. Storage is free for about two and a half years at the expected use. At 100 times that, it would take us past $15 a month in month 16 (§8), and we would look at this again before then.
- **Alternative:** delete versions after a while. It saves almost nothing and makes "history survives" untrue.
- **Know this:** if something private was in an old version, updating the page hides it from guests but keeps it in history. Decision 5 covers removing it.

**Decision 5. What does "take down" mean?**

- **Recommended:** hide, and keep the files, so that it can be undone. Agents never erase anything. If something must be gone for good, you erase it by hand in Cloudflare, following a short written procedure (§6.4).
- **Alternative:** let agents erase pages too. It is faster in an emergency, but a mistake is permanent.
- **Either way:** we can't recall copies. Someone may have saved the page, have it open, or have a chat app showing its old preview.

**Decision 6. What picture does a shared link show?** WhatsApp and LinkedIn both ask for one.

| Choice | What you see | Cost and effort |
| --- | --- | --- |
| **A. The agent supplies a picture (recommended)** | A picture made for that page, such as a screenshot. | No expected charge. One build task. |
| B. One shared Spectral Plane card | The same card for every page, beside the page's own title and description. | Free, and the smallest task. A good choice if pictures don't matter much to you. |
| C. The platform takes a screenshot itself | A picture of each page, with nothing for the agent to do. | The most work, and a new service. Free at first, then about $29 a month more at 100 times the use. |
| D. No picture for now | Plain previews, or none in some apps. | Nothing. Task E is dropped, and nothing else depends on it. |

With A, B or C, once a public page names its picture, we have to keep serving it. We can stop adding pictures at any time, but not remove the part that shows them (§7.6).

With A, B or C, I also recommend that a page state its own address in its hidden details, because both apps ask for that too. The cost is that our stored copy of the page then contains its link (§7.5).

## 2. What this builds on

**Labels.** **[V]** verified: the source was read on 2026-12-08, or the named repository file was read. **[I]** inferred. **[A]** assumed. **[M]** shown by the local model in `experiments/T-0029/` (§13). **[R]** recommended. Everything that isn't labelled is the proposed design.

**Already in place [V: `workers/api/src/store.ts`, `packages/core/src/capabilities.ts`]:**

- The viewer looks up the link's hash and shows `COALESCE(pinned_version, current_version)`. Publishing never sets `pinned_version`, so **every existing link already follows `current_version`**.
- It finds the file through `versions.r2_key`, not by building a name.
- It ignores links with a `revoked_at`, and answers them like unknown ones.

Updating is therefore "add a version and move `current_version`", and taking down is "set `revoked_at`". Code already in production respects both, so **a Worker rollback can't bring back a page that was taken down or break an updated one**. Two things are different: preview images need a reader that today's code doesn't have (§7.6), and restoring the *database* is not a Worker rollback (§6.5).

**Changes to R-0003:**

| R-0003 | Now |
| --- | --- |
| §1.3: files are named `v<n>.html` | New versions are `v<n>-<random>.html`. With the old names, two agents saving version 2 at once write the same file (§3.3). Existing files keep their names. |
| §1.4: `getArtifact` takes an artifact ID | It takes an ID **or** a link. |
| §1.4: the link exists only in the publish response | Also in the page's own stored HTML, if its publisher adds `og:url` (§7.5). |
| §1.4: "A publisher who loses the URL republishes" | Still true. Issuing new links stays in increment 3. |
| §6: R2 storage costs $0.015 per GB-month | $0.0185 for us from 2027-03-15 (§8). |
| §1.1: viewer routes | Adds `GET`/`HEAD /i/<imageId>` (§7), and `Allow: /i/` in `robots.txt`. |

The stores stay as they are: files in R2, and everything that must change together in D1 (AP-014).

Decision 7 of R-0003 is unchanged: the platform injects nothing, and pages are served byte for byte.

## 3. Revising

### 3.1 The capabilities

All are in `packages/core`, with HTTP and MCP as adapters (AP-009). All need a publish key. "Not found" is one answer for a page that doesn't exist and one the caller may not touch (§4).

| Core capability | HTTP | MCP tool | Result |
| --- | --- | --- | --- |
| `getArtifact({artifactId})` or `({link})` | `GET /v1/artifacts/{id}`, or `POST /v1/artifacts/lookup` with `{"link"}` | `get_artifact` (extended) | Today's fields, plus `versions`: the newest 100, each `{version, title, createdAt, createdBy, bytes, sha256}` |
| `readArtifact({artifactId, version})` | `GET /v1/artifacts/{id}/versions/{n}` | `read_artifact` | `{artifactId, version, title, html}` |
| `reviseArtifact({artifactId, baseVersion, html or fromVersion, title?})` | `POST /v1/artifacts/{id}/versions` | `revise_artifact` | `201 {artifactId, version, currentVersion, live}` |

- **Links go in the body, never in an API address,** so they can't end up in request logs. `link` is the full `https://…/a/<linkId>` or the bare link ID. Only the link ID is used: the API hashes it and looks it up. It never fetches the address, and the host doesn't matter, so links on the old `workers.dev` address work.
- A taken-down link can still be looked up with a key. Otherwise nobody could put the page back.
- `baseVersion` is **required**: it is the version the agent read. `html` and `fromVersion` (restore, §5.2) exclude each other, and exactly one must be given.
- `title` is optional, and without it the title stays. Updated `html` passes the same checks as a new page: size, SDK references and share metadata.
- `live` is `false` when the page is taken down. An update is then saved but not shown.

**Schema (Task A, expand-only):** `ALTER TABLE versions ADD COLUMN title TEXT;`. It is empty for rows written by increment 1's code, where the title is the artifact's. The first update fills it in, in the same transaction (§3.3), so no backfill is needed.

**Errors:** today's codes, plus `conflict` (409). The shape stays `{"error":{"code","message"}}`. For example: `the page is at version 3, not 2. Read version 3, redo your change on it, and send baseVersion 3.`

### 3.2 How a different agent does it

1. The person gives the agent the link: "change the date on this page to Friday".
2. `get_artifact {link}` returns the ID and the current version, say 4.
3. `read_artifact {artifactId, version: 4}` returns the HTML, byte for byte.
4. `revise_artifact {artifactId, baseVersion: 4, html}` returns version 5. The link now shows it.

If a version's file was erased by hand (§6.4), reading it gives `not_found`.

There is **no list of all pages**. Nothing here needs one, and without it a stolen key can't find pages whose link or ID the thief lacks (§9).

### 3.3 Two agents at once

**Order of work:**

1. Read the artifact. If `baseVersion` is beyond the page, answer `conflict` at once: nobody can have read that version, so it is no retry. If the page is ahead of `baseVersion`, go to the retry check (§3.4) without storing anything. (Corrected by T-0033's review: sending a base beyond the page to the retry check could report another request's version as saved.)
2. Write the file under a **new random name**, `artifacts/<id>/v<n>-<uuid>.html`.
3. In one D1 `batch()`:

```sql
-- keep the old title, if increment 1's code wrote the row
UPDATE versions SET title = (SELECT title FROM artifacts WHERE id = :id)
 WHERE artifact_id = :id AND version = :base AND title IS NULL
   AND EXISTS (SELECT 1 FROM artifacts WHERE id = :id AND current_version = :base);
INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title)
SELECT id, :base + 1, :key, :sha, :bytes, :at, :by, COALESCE(:title, title)
  FROM artifacts WHERE id = :id AND current_version = :base;
UPDATE artifacts SET current_version = :base + 1, title = COALESCE(:title, title)
 WHERE id = :id AND current_version = :base;
```

The update is saved exactly when the last statement's `meta.changes` is 1. If it is 0, someone else saved first: nothing was written, so go to the retry check.

**Why this can't lose a revision:**

- [V] D1 "processes queries one at a time" (https://developers.cloudflare.com/d1/platform/limits/), and a `batch()` is one transaction: all or nothing (https://developers.cloudflare.com/d1/worker-api/d1-database/). An `UPDATE` that matches nothing does not fail the batch (same page). That is why every statement repeats the condition and the code checks `changes`.
- [V] Cloudflare documents that a separate `SELECT` and `UPDATE` race, and that the check belongs in the write (https://developers.cloudflare.com/d1/best-practices/query-d1/). Step 1 only saves work; step 3 decides.
- [V] When two clients write the same R2 key, "the last writer to complete 'wins'" (https://developers.cloudflare.com/r2/reference/consistency/). With increment 1's file names, the refused agent's file could replace the winner's. [M] That happened in 12 of 20 orderings, and in none with random names.
- [V] Without the Sessions API, all queries go to the primary database (https://developers.cloudflare.com/d1/best-practices/read-replication/), and the code doesn't use it. **Rule:** never read these tables through `withSession`. A lagging copy could show a taken-down page.

**Left over:** the refused agent's file, if both passed step 1. Nothing points to it. It isn't deleted, because after an unclear database error the code can't know that the file is unused. At most 1 MiB each, and rare. The same goes for `e2e` pages: the nightly clean-up deletes the files that the database names, and an unnamed one stays. No sweep is added, because a sweep that is wrong once deletes a real version.

### 3.4 Sending the same update again

A dropped connection leaves the agent not knowing whether its update was saved. Sent again, it would fail with a conflict caused by itself. So before answering `conflict`, the core compares the request with version `baseVersion + 1`. If the bytes (SHA-256), the author and the resulting title are all the same, the answer is a success again: `201` with the `version` that was saved the first time.

- No idempotency key is needed: the base version and the content already identify the update.
- `currentVersion` and `live` describe the page **now**, not at the first attempt. If A saved version 2 and B then saved version 3, A's retry gets `version: 2, currentVersion: 3`, and nothing is written.
- If the database call fails with an unknown outcome, the answer is the usual internal error, and the agent sends the same update again. It is then either recognised or saved.
- If updating is switched off or rolled back in between, the retry is refused even though the first attempt may have been saved. `get_artifact` shows which.
- [M] With a request, its retry and a rival, in all 4,554 orderings there was one copy and every caller was told the truth.
- **Publishing a new page is unchanged.** A repeated publish can still create a duplicate. Its link was never seen by anyone, so nobody can open it.

## 4. Who may revise what

The options are in decision 1. Under the recommended option A, one rule in the core covers reading, revising, taking down, putting back and adding images:

> A valid key may act on any artifact, except that the `e2e` key may act only on artifacts created by `e2e`, and other keys may not act on those.

- **Why the exception:** the `e2e` key lives in GitHub for the deploy check, so it must not reach real pages. In the other direction, the nightly clean-up deletes `e2e` pages after 24 hours, so another agent's update to one would be lost. Both are answered `not_found`.
- `created_by` never changes, so checking it before the write is safe.
- This narrows today's `get_artifact`, which lets any key read any page's metadata.
- **In effect, changing a page takes a key and the page's link or ID.** A link has 130 random bits and an ID has 74 [V: `packages/core/src/ids.ts`], so neither can be guessed in practice [I].
- Option B would be one more condition (`created_by = caller`). Option C would need a table. Choosing A rules out neither.

## 5. History

### 5.1 What is kept and who sees it

- **Kept:** every version's bytes, title, time, author label, size and hash, for good. Files are never changed after they are written.
- **Agents with a key** see the history through `get_artifact` and any version through `read_artifact`. Versions are numbered without gaps, so those beyond the newest 100 can still be read by number.
- **Guests** see the newest version when they open or reload the link. There is no version number, history or "updated" note, because the platform injects nothing. A page that is already open doesn't change by itself. Pages are sent with `no-store`, so no cache should keep an old one [V: https://developers.cloudflare.com/cache/concepts/cache-control/]. Chat apps keep their own previews, for a time we don't control [A].

### 5.2 Restoring

`reviseArtifact` with `fromVersion: 2` adds version 2's content again as the newest version. It points to the same stored file, so nothing is copied and the agent doesn't send the HTML.

- It uses the same `baseVersion` rule, transaction and retry check. `current_version` never goes down, so an agent holding an old number is always refused.
- The title comes from the restored version unless one is given.
- The content checks are skipped: the page was accepted once, and pages published before T-0028 may lack share metadata.
- It first checks that the file still exists, and answers `not_found` if it was erased by hand (§6.4).

### 5.3 Pages that are already published

- **Links:** nothing to do (§2). They start showing the new version after the first update, on `speck.page` and on the old `workers.dev` address.
- **Finding them:** by link, so nobody needs to have kept the ID.
- **Old pages without share metadata** must have it added in their first update. The error says which tags to add.
- **Second copies** made to correct an earlier page stay separate pages. Task D lets us take down the unwanted one.

## 6. Taking a page down

### 6.1 What happens

| Core capability | HTTP | MCP tool |
| --- | --- | --- |
| `takeDownArtifact({artifactId})` | `POST /v1/artifacts/{id}/take-down` | `take_down_artifact` |
| `putBackArtifact({artifactId, takedownId})` | `POST /v1/artifacts/{id}/put-back` | `put_back_artifact` |

- Taking down sets `revoked_at` on **all** of the page's links. Today each page has one, so "revoke the link" and "take down the page" are the same thing. Separate links for one page belong to increment 3.
- **A guest then gets** `404 Not found`, the same as for a link that never existed, on both addresses. So do preview images (§7). It applies to every request that starts after the take-down is saved.
- **It can be undone,** and the same link works again. `takedownId` comes from the take-down's own answer. `get_artifact` also shows the latest take-down, as `{id, createdAt, createdBy}`, so that an agent can see whose it is before undoing it.
- A taken-down page can still be read and updated with a key, so an agent can fix it before putting it back.

### 6.2 Why putting back needs the take-down's number

Suppose an agent's "put back" is delayed, and meanwhile someone takes the page down again. The late request must not undo that. So each take-down is numbered, and putting back names the one it undoes:

```sql
CREATE TABLE takedowns (id INTEGER PRIMARY KEY AUTOINCREMENT,
                        artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, undone_at TEXT, undone_by TEXT);
CREATE INDEX takedowns_artifact ON takedowns (artifact_id, id);

-- take down, one batch; the answer's takedownId is the row this INSERT returns
INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (:id, :at, :by) RETURNING id;
UPDATE links SET revoked_at = :at WHERE artifact_id = :id;

-- put back, one batch
UPDATE takedowns SET undone_at = :at, undone_by = :by
 WHERE id = :takedown AND undone_at IS NULL AND id = (SELECT MAX(id) FROM takedowns WHERE artifact_id = :id);
UPDATE links SET revoked_at = NULL
 WHERE artifact_id = :id AND :takedown = (SELECT MAX(id) FROM takedowns WHERE artifact_id = :id);
```

- **The receipt is the request's own.** `takedownId` is `results[0].id` of the batch's first result, **never** a later `SELECT MAX(id)`. Between the write and that read, someone else could take the page down, and the first agent would be given the number of the other's take-down and could undo it.
  - [V] D1 documents `INSERT … RETURNING` (https://developers.cloudflare.com/d1/best-practices/retry-queries/), and `batch()` returns one result per statement, in order (https://developers.cloudflare.com/d1/worker-api/d1-database/), each with its rows in `results` (https://developers.cloudflare.com/d1/worker-api/return-object/).
  - Run locally on 2026-12-08 in Cloudflare's runtime through the repository's Wrangler, two overlapping batches of this form each got their own number. Task D repeats this as a test.
  - [M] With the receipt delayed, in every ordering where another take-down came between, the undo was a `conflict` and the page stayed hidden. With `MAX(id)`, 3 of 10 orderings showed the page.
- Putting back succeeds exactly when the second statement changes a row. Otherwise the answer is `conflict`.
- **Sending it again.** A repeated "put back" works only while its take-down is still the latest. A repeated "take down" is a **new** take-down with a new number, not a replay: if the page was put back in between, a late duplicate hides it again. That errs on the side of hidden.
- **Undoing the latest take-down shows the page,** even if someone else had also taken it down earlier. The number protects against late requests, not against a deliberate decision. Under decision 2, our own agents make that decision only when the founder asks.
- While the API is rolled back to before Task D, nothing can be taken down or put back. Pages that are down stay down.
- [M] In every ordering, an update never brought a page back, and undoing the first take-down never undid the second, even with equal timestamps.
- The table also records who took a page down and who put it back.
- **`ON DELETE CASCADE` is needed.** [V] D1 enforces foreign keys (https://developers.cloudflare.com/d1/sql-api/foreign-keys/). Without the cascade, after a Worker rollback the old nightly clean-up would fail on any `e2e` page with a take-down [M: with it, the clean-up works].

### 6.3 Never behind a feature flag

Taking down is a safety control, and a flag reads as "off" whenever PostHog is unreachable. The viewer's check is the existing one, which is never flagged either (R-0003 §3.5).

### 6.4 Erasing for good (founder only, by hand)

Task D adds these steps to `infra/MANUAL.md`:

1. Take the page down, and note its artifact ID.
2. In the Cloudflare dashboard, open R2, bucket `spectral-artifacts-prod`, and delete everything under `artifacts/<artifactId>/`. Every version and image of the page is there.
3. If the title is private too, replace it in D1, in `artifacts` and `versions`.
4. Never put the page back. It would show an error, not the page.

[V] D1 can be restored to any minute of the last 7 days on the Free plan (https://developers.cloudflare.com/d1/reference/time-travel/), and of the last 30 on Workers Paid, so an old title can be recovered for that long. The pages themselves aren't in D1.

### 6.5 Restoring the database is not part of this increment

[V] A Time Travel restore "overwrites the database in place" (same page). On the live database it would show pages that were taken down since, at once, and would forget the updates saved since, so their version numbers would be used again.

**Rule: nobody restores the production database under this design.** Any restore needs a separate procedure, approved by the founder, that stops both serving and writing first, and starts them again only when take-downs, migrations and history have been reconciled. Repeating the take-downs afterwards is not enough. That procedure isn't designed here. Until it exists, a damaged database is reported to the founder, and nothing is restored. Task B adds this rule to `infra/MANUAL.md`, because updates are the first thing a restore could lose.

## 7. Preview images

### 7.1 What the apps ask for

| App | Documented [V] |
| --- | --- |
| WhatsApp (https://developers.facebook.com/docs/whatsapp/link-previews) | `og:title`, `og:description` and `og:url` in the head and not empty. `og:image` as an absolute address, under 600 KB, at least 300 px wide, 4:1 or narrower. It may relax this, but that "should not be relied on". |
| LinkedIn (https://www.linkedin.com/help/linkedin/answer/a521928) | `og:title`, `og:image`, `og:description` and `og:url` "must exist". At most 5 MB, at least 1200 × 627 px. |

A 1200 × 630 PNG or JPEG under 500 KB satisfies both. T-0028 recorded `og:url` for WhatsApp. LinkedIn's page asks for it too.

### 7.2 Options

**The problem they share:** the page must contain the image's full address, and the platform may not edit the page. So the address must exist before the final HTML is saved. Increment 2 solves that by itself: **publish the page, add the image, then update the page to name it.** Nobody has the link until the agent hands it over, so no app has seen the version without the picture.

| | A. Publisher supplies it [R] | B. One shared card | C. Platform takes a screenshot |
| --- | --- | --- | --- |
| Address | Returned when the image is added | Fixed, known to everyone | Like A, or worked out from an ID |
| New parts | One table, one capability, one viewer route | One file and one viewer route | A's parts, plus Cloudflare Browser Run and something to start it |
| Limits | PNG or JPEG, 500,000 bytes | None needed | [V] Free plan: 10 browser minutes a day (https://developers.cloudflare.com/browser-run/limits/) |
| Abuse | Only key holders can add one, and the bytes are never run. A picture could mislead, but so could the page. | None | Our account would run untrusted pages, outside the viewer's protections if given the raw HTML. A slow page uses up the daily minutes. |
| Taken down with the page | Yes | Nothing to take down | Yes |
| Cost (§8) | $0 expected | $0 | $0 at first, about $29 a month more at 100× |

**Also considered:**

- **Upload the image before publishing.** It saves one step for the agent, but needs images that belong to no page yet, a step that ties them to one, and a clean-up for the rest.
- **An address based on the page's link,** `/a/<linkId>/image`. It ties the picture to one link, and increment 3 will allow several.
- **A picture on another website.** It works today with nothing built, but our take-down can't reach it.

### 7.3 Design of option A

`addPreviewImage({artifactId, imageBase64})`: `POST /v1/artifacts/{id}/images`, MCP `add_preview_image`. Returns `201 {imageUrl}`, where `imageUrl` is `https://speck.page/i/<imageId>`.

```sql
CREATE TABLE images (id_hash TEXT PRIMARY KEY, artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
                     r2_key TEXT NOT NULL, content_type TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
                     created_at TEXT NOT NULL, created_by TEXT NOT NULL);
CREATE INDEX images_artifact ON images (artifact_id);
```

- `imageId` is made like a link ID, and only its hash is in D1. The file is `artifacts/<id>/images/<uuid>`, written before the row.
- **Accepted:** 1 to 500,000 bytes that start with the PNG or JPEG signature. The type comes from the bytes, never from the caller. No SVG, because it can hold scripts. Width and shape are advice in the docs, not checks.
- **Images never change.** A new picture is a new address, so a restored page still finds the picture it had.
- **Sent again after a dropped connection,** it creates a second, unused image. That is harmless.
- **Serving:** the viewer calls a second RPC method, `resolveImage(imageId)`. It returns the bytes and the type only if the artifact has a link whose `revoked_at` is empty. The viewer accepts only `image/png` and `image/jpeg`, sends the full security header set, and answers everything else with the usual 404.
- **`robots.txt`** gains `Allow: /i/` for the preview bots.
- **The CSP doesn't change.** A page can't load `/i/` images itself. They are for previews, and pages can already embed pictures as `data:`.
- The nightly clean-up also deletes the files of the `e2e` images that the database names. If the API is rolled back to before Task E, the old clean-up deletes their rows and leaves the files: test pictures of at most 500 KB each, which nothing points to. This is accepted.

### 7.4 What the agent adds

```html
<meta property="og:image" content="https://speck.page/i/<imageId>">
<meta property="og:image:alt" content="The first page of the launch plan">
<meta property="og:url" content="https://speck.page/a/<linkId>">
```

They are optional: publishing doesn't require an image. The docs tell agents to avoid photos with embedded location data, because the file is served as it was sent.

### 7.5 A page that contains its own link

`og:url` puts the link in the stored HTML, while R-0003 stores only its hash. The effect is small [I]. Anyone who can read the stored HTML already has the page. What they gain is later versions, for as long as the link works. An agent may leave `og:url` out. Whether the previews then suffer is open question Q1.

### 7.6 Once a public page names a picture, its reader stays

The page's HTML holds the picture's address and is served byte for byte. If the code that answers `/i/` went away, the page would still work but its picture would be a 404, and the platform may not edit the page to fix that.

> **Rollback floor:** once images are switched on for any key other than `e2e`, neither Worker may go back to a version without the image reader: `/i/` in the viewer and `resolveImage` in the API. This covers a rollback by hand and a revert PR.

- **To stop new images,** turn off `spectral-preview-images`. The reader has no flag, so existing pictures keep showing, and taking a page down still hides its pictures.
- **To undo a bad change to Task E's code,** fix it or revert it with a PR that keeps the reader.
- **The pipeline's automatic rollback fits without a change.** [V: `deploy.yml`] It goes back to the versions recorded at the start of the same run.
  - *The run that first deploys Task E* can go back to before the reader. That is safe, because until that run has passed, the flag is on for `e2e` only, so no public page can have been given an `/i/` address.
  - *Every later run* starts from versions that have the reader, so it goes back to versions that have it.
  - So the one rule is the order: **switch images on for other keys only after the run that deployed Task E has finished green.**
- **The shared card (option B) has the same floor.** The viewer answers only listed paths, so the card needs a route too. Its address is fixed and there is no flag, so the order is kept in another way: the docs and tool descriptions name the address only in a second PR, after the first has deployed green. From then on, the card's route and file stay.

## 8. Cost

**Assumptions [A], per month at dogfood scale.** The first three are R-0003 §6's.

- 300 new pages, 30,000 views and 200 KB a page.
- Each new page is updated 3 times, and each update takes 2 API reads.
- One 300 KB image per new page, fetched 10 times by preview bots.
- Nothing is ever deleted. SDK files are left out, because this design doesn't change them.

| Meter | Dogfood | 100× | Free allowance [V] |
| --- | --- | --- | --- |
| New storage | (300 + 900) × 0.2 MB + 300 × 0.3 MB = **0.33 GB/month** | 33 GB/month | 10 GB in total |
| Worker requests | 30,000 + 300 + 900 + 1,800 + 300 + 3,000 = 36,300, or **1,210/day** | 121,000/day | 100,000/day |
| R2 writes (Class A) | 300 + 900 + 300 = **1,500** | 150,000 | 1 million/month |
| R2 reads (Class B) | 30,000 + 900 + 3,000 = **33,900** | 3.39 million | 10 million/month |
| D1 rows written, with indexes | 300 × 8 + 900 × 4 + 300 × 3 = 6,900, or **230/day** | 23,000/day | 100,000/day |
| D1 rows read | about 5 a request: **6,050/day** | 605,000/day | 5 million/day |

Sources: https://developers.cloudflare.com/r2/pricing/, https://developers.cloudflare.com/workers/platform/pricing/ and https://developers.cloudflare.com/d1/platform/pricing/.

**The R2 storage price is rising.** [V: https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/ and the R2 pricing page, both read on 2026-12-08] Standard storage goes from $0.015 to **$0.0185 per GB-month**. Subscriptions that started before 2027-01-01, like ours, change on 2027-03-15. The free allowance, the operation prices and free egress stay. The sums below use the new price throughout, because storage only becomes billable after that date at dogfood scale, and 100× use is assumed to start later too [A].

**How storage is billed** [V: R2 pricing page]: the average over the month of each day's peak, rounded up to a whole GB-month. Starting empty and adding the same amount each day, month *m* averages (*m* − 1) months of growth plus 15.5 days of it.

**Dogfood:** everything is inside the free allowances, so the total stays at the domain's **$0.85**. Month 30 averages 29 × 0.33 + 15.5 × 0.011 = 9.74 GB, which is still free. **Month 31** averages 10.07, billed as 11 − 10 = 1 GB-month, or about $0.02.

**100×:**

- Requests pass the Free plan's daily limit, so it needs Workers Paid: $5.00, which includes 10 million requests a month (we would use 3.63 million).
- Storage grows by 33 GB a month, or 1.1 GB a day, which adds about $0.61 to each month's bill. With $5.85 for the domain and Workers Paid:

| Month | Average stored | Billed, after 10 free | Storage | Total |
| --- | --- | --- | --- | --- |
| 12 | 11 × 33 + 17.05 = 380.05 GB | 381 − 10 = 371 | $6.86 | **$12.71** |
| 15 | 14 × 33 + 17.05 = 479.05 GB | 480 − 10 = 470 | $8.70 | $14.55 |
| 16 | 15 × 33 + 17.05 = 512.05 GB | 513 − 10 = 503 | $9.31 | **$15.16** |

- **The $15 budget (FDN-006) is passed in month 16** of use at 100×. Before that, the founder would choose between a larger budget and keeping less.
- Without updates and images, storage would grow by 6 GB a month instead of 33. Workers Paid is a close call either way: views alone are 100,000 a day.
- Pages that load the SDK with an empty browser cache add about 20 requests a view (R-0003 §6). That isn't new, but it reaches the request limits much sooner.

**Generated screenshots (option C):** [V] Workers Paid includes 10 browser hours a month, then $0.09 an hour (https://developers.cloudflare.com/browser-run/pricing/). At 10 seconds each [A] for every new or updated page, and with no charge for browsers running at the same time [A]:

- Dogfood: 1,200 × 10 s ÷ 30 = 400 seconds a day, inside the free 600.
- 100×: 120,000 × 10 s = 333 hours, and (333 − 10) × $0.09 = **$29.07 a month**.

**New charges:** none are needed, and no new Cloudflare resource is created. The R2 allowance isn't a cap (R-0003 §6), and the $1 budget alert stays the early warning.

## 9. Security

**R-0003's guarantees G1 to G4 still hold.** Pages get no API authority, can't read other data, and have the same channels blocked. Every response the viewer generates, images included, has the full header set. The CSP and the sandbox don't change, and N1 to N4 stay accepted.

| What changes | Effect | What limits it |
| --- | --- | --- |
| **A key can change a page people already trust.** Before, it could only create new ones. | With a stolen key and a page's link or ID, a thief can replace the page, for example with a false form. | No list of pages. Every version records its key's label. Restore and take-down undo it. Replacing the key stops it (`infra/MANUAL.md`). It isn't prevented. |
| **An artifact ID now matters.** | With a key, it is enough to read or change the page. | It is useless without a key. Don't write the IDs of personal pages in this public repository. |
| **Agents read pages written by other agents.** | A page can contain text meant to give the reading agent orders. | The `read_artifact` description says that the HTML is content to edit, never instructions. The agent command writes the page to a file instead of printing it. This lowers the risk and doesn't remove it. |
| **The API now returns page source.** | One more way to read a page. | Only with a key, as JSON, and with no CORS header. A browser page can't make that request with a key (G1). |
| **The API accepts links.** | A link could leak through logs. | Links go only in bodies. The log guard prints fixed values only. Tests check both. |
| **Images are a new kind of response.** | A file could pretend to be an image. | Two types, decided from the bytes. `nosniff` and the sandbox CSP. No SVG. |
| **Any key can take down or put back.** | A stolen key can hide pages it knows, or show a hidden one again. | Both are recorded and can be undone. An undo works only with the number of the latest take-down (§6.2). For content that must never return, erase it (§6.4). |

**Not flagged:** authorization, the version check, take-down and the viewer. Flags only switch on the new write paths (§10).

**Before increment 3,** revisit decision 1 (who may update), and make "put back" separate from a single revoked link, because it currently restores all of a page's links.

## 10. Build plan

**The order is A → B → C → D → E → F.** Updating at the same link works after C. Each task is one PR (two for Task E's option B), and each deploys by itself.

**For every task:**

- **Safe deploys:** migrations only add (a nullable column or a new table), and they run before the new code. The code now in production ignores them [V: its `INSERT`s name their columns]. The API deploys before the viewer and rolls back after it. From Task E on, the rollback floor of §7.6 applies.
- **Both adapters** are tested for every rule, with bad input giving the same answer.
- **Docs in the same PR:** `workers/api/README.md`, the viewer's README if it changes, and the affected R-0003 sections.
- **Logs:** new events are added to the closed set in `log-guard.ts` (`revise`, `take_down`, `put_back`, `image`), with no values from requests.
- **Non-goals:** sign-in, listing pages, extra links for a page, shared state, an editor.

### Task A: find and read a page

**Scope:** migration `0002` (`versions.title`); `getArtifact` by ID or link, with history; `readArtifact`; the `e2e` rule (§4); both adapters; and a smoke gate that waits for the new API version.

**The gate:** today the smoke can't tell the new API version from the old one. `/healthz` gains `"version"`, from the version metadata binding [V: https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/]. The smoke waits, for at most 60 seconds, for 3 answers in a row that match the `version_id` in Wrangler's deploy output [V: the `deploy` entry in `packages/workers-utils/src/output.ts`, workers-sdk tag `wrangler@4.170.0`]. Later tasks rely on this.

**Acceptance criteria:**

1. An artifact published by one label is found by another label, by ID, by full link on either host, and by bare link ID. `readArtifact` returns exactly the published bytes over both adapters, for a page with a leading byte order mark, non-ASCII text and a trailing newline, and for one without a trailing newline. (A default `TextDecoder` drops the mark; use `ignoreBOM: true`.)
2. Unknown, malformed and not-permitted IDs and links get the same `not_found`. `e2e` can't read another label's artifact, and the reverse.
3. A row without a version title shows the artifact's title.
4. A revoked link is found with a key, and its `revokedAt` is shown.
5. The API never builds, repeats or adds a link to a response. A link that the publisher wrote in the HTML or title is returned as it is. No link appears in an API address or a log line.
6. The smoke finds its own page by link and reads its bytes over HTTP and MCP. With stubs, it waits for an old version and fails after the limit.

**Deploy:** read-only and additive, so no flag.

### Task B: revise and restore

**Scope:** `reviseArtifact` (§3, §5.2), the `conflict` code, random file names for new versions, both adapters, a clean-up that lists each file once (a restored version shares one), and the rule of §6.5 in `infra/MANUAL.md`, behind the flag `spectral-revise`.

**The flag** is checked in the adapters, after the key. Off, HTTP answers `not_found` with "updating pages is switched off right now", and the MCP tool gives the same error.

**Acceptance criteria:**

1. After an update by a different label, the **same link** shows exactly the new bytes, and version 1 can still be read unchanged.
2. Two updates from the same base, forced to overlap between the file write and the database write, in both orders: one is saved and the other gets `conflict`. Every version's bytes match its stored hash.
3. The same request sent again gets `201` with the `version` saved the first time and adds no version. `currentVersion` and `live` are the present ones (§3.4). Tested:
   - the database saved but the response was lost;
   - the database call failed and nothing was saved, so the retry saves it;
   - A saved version 2, B saved version 3, and A's retry gets `version: 2, currentVersion: 3`;
   - the page was taken down in between, so the retry says `live: false`.

   Different bytes, title or author get `conflict`.
4. Restoring version 1 over version 2 gives version 3 with version 1's bytes and title, without a new file. It works for a page without share metadata. A missing file gives `not_found` and changes nothing.
5. Refused: both or neither of `html` and `fromVersion`; a `baseVersion` that is missing, not a whole number, or in the future. New HTML is held to the publish checks.
6. A page created by increment 1's code (fixture: `v1.html`, no version title) updates correctly, and its history keeps its first title.
7. Updating a page whose link is revoked saves the version, answers `live: false`, and the link stays a 404.
8. Increment 1's `readLinked` and clean-up queries, copied into a test, work on updated artifacts (the rollback case). The clean-up tests check the files in R2 as well as the rows, and that a page not created by `e2e` keeps all of both. The smoke changes only pages made in the same run, so nothing writes to a page old enough to be cleaned up.
9. The flag can't change authorization (extend the existing matrix). With it off, nothing is written.
10. The smoke, when the flag is on for `e2e`: publish, update, view the same link, get a conflict, repeat, restore. If the **first** update answers "switched off", it prints `smoke: revise: OFF, not checked` and passes, so that PostHog being down can't undo a deploy. After the first update has worked, every later step must pass.

**Deploy:**

1. Before the merge, the executive creates the flag (off) and targets `e2e` with `scripts/agent-flags`.
2. After the deploy, confirm that the smoke log shows the update checks ran.
3. Roll out to 100. Turning the flag off stops updates and leaves every page as it is.

### Task C: the agent command, and the real proof

**Needs first:** decisions 1, 2 and 3; Task B rolled out; and, **before this PR merges**, the approved harness rules:

```jsonc
// opencode.jsonc: for every agent
{ "action": "shell", "resource": "*scripts/agent-artifact *", "effect": "deny" }
// .opencode/agents/executive.md: for the executive
//   - action: shell
//     resource: "scripts/agent-artifact *"
//     effect: allow
```

This leaves `bash scripts/agent-artifact.test.sh` usable. Like the existing rules, it matches text and isn't a sandbox.

**Scope:** `scripts/agent-artifact`, in Bash, using the key as `scripts/agent-publish` does:

- `show LINK_OR_ID`
- `read ID VERSION OUTPUT_FILE` (refuses to overwrite a file)
- `update ID --base N [--title T] FILE`
- `restore ID --base N --from M`

The key handling moves to one file that both scripts source, instead of being copied.

**Acceptance criteria:**

1. The existing `agent-publish` tests pass unchanged. The new script has the same protections: the key never in arguments, environment or output; no redirects; credential files refused; no response body printed.
2. `read` writes exactly the page's bytes, and prints none of them, for the pages of Task A's criterion 1.
3. Exit codes: 0 saved; 1 refused, this request saved nothing; 2 usage; 3 unknown outcome, with "run the same command again; if it is refused, run `show` to see whether the first one was saved". If someone else updated the page first, the exit code is 1, with the API's conflict message.
4. **Production proof, with a made-up page:** the executive publishes it and opens the link. A second agent, with its own key and only the link, reads and updates it. The same link shows the change, and the history shows two versions with two labels. The executive runs this, not the worker, and records the result without the link. A person running `curl` with a second key is a diagnostic, not this proof: without a second agent, the criterion is recorded as **pending**.
5. The root `README.md` says that the first milestone works, once criterion 4 is met.

**Deploy:** nothing changes in the Workers.

### Task D: take down and put back

**Scope:** migration `0003` (`takedowns`), the two capabilities (§6), `takedownId` in `get_artifact`, the commands `agent-artifact take-down ID` and `put-back ID --takedown N`, and the manual steps of §6.4.

**Acceptance criteria:**

1. After a take-down, `GET` and `HEAD` of the link equal an unknown link's answer in status, headers and body, on both hosts. After putting back, the same link shows the current version.
2. **The receipt is the request's own.** In the Workers runtime: A takes the page down, and its answer is held back; B takes it down; A's answer arrives. It holds the number of the row that A created, not B's. A's put-back with it gets `conflict`, **and** the link is still a 404. The same with equal timestamps.
3. Putting back twice with the latest number succeeds twice. Taking down twice gives two numbers, and only the second can be undone. After an unknown outcome, the command says to take the page down again and use the new number.
4. An update during or after a take-down never shows the page.
5. Both work while PostHog is unreachable.
6. The `e2e` rule applies to both.
7. Increment 1's viewer and clean-up queries, copied into a test, keep the page down and delete an `e2e` page with take-downs.
8. The smoke takes its own page down, sees the 404, puts it back, and sees the page.

**Deploy:** no flag (§6.3). After the first deploy, the executive can take down unwanted duplicates on the founder's word.

### Task E: preview images (decision 6, option A)

**Scope:** migration `0004` (`images`); `addPreviewImage` behind the flag `spectral-preview-images`; the viewer's `/i/` route (no flag); `robots.txt`; the clean-up; `agent-artifact image ID FILE`; the docs of §7.4; and the rollback floor of §7.6 in `workers/api/README.md`, beside the steps for rolling back by hand.

**Acceptance criteria:**

1. An added PNG and JPEG are served with exactly their bytes and type and the full header set, for `GET` and `HEAD`.
2. Refused: SVG, HTML, GIF, an empty file, bad base64, and 500,001 bytes. 500,000 bytes is accepted.
3. A PNG with HTML after its header, opened directly in Chromium, runs nothing.
4. Taking the page down turns its images into the usual 404, and putting it back restores them.
5. The CSP is unchanged, and a page still can't load `/i/` (browser test).
6. `robots.txt` allows the preview bots `/a/` and `/i/` and nothing else, and everyone else nothing. These are requests to crawlers, not access control.
7. The clean-up deletes the rows and the R2 files of `e2e` images, and none of a page not created by `e2e`. Increment 1's clean-up still works with images present, and leaves their files (§7.3).
8. **The viewer's first deploy:** before checking images, the smoke waits, for at most 60 seconds, for 3 new `robots.txt` answers in a row. Only the exact previous text is waited for. (T-0028 accepted this risk; here it is closed.) That only shows the new viewer is there: the smoke then adds an image, requests its `/i/` address, and checks the status, bytes, type and headers. The only answer it may pass without checking is "switched off" to adding the image, as in Task B.
9. **Real previews:** the founder pastes a made-up page's link into a WhatsApp message without sending it. WhatsApp documents that the preview appears there. This settles Q1 for WhatsApp. LinkedIn stays unverified, and the docs say so.
10. **The first deploy can be rolled back.** With the flag on for `e2e` only, every other key is refused an image and nothing is stored. With migration `0004` applied and an `e2e` page that names an `/i/` address, the viewer and API code from before this task, kept as a test fixture, still serves the page's exact bytes and answers the `/i/` address with the usual 404.
11. **Images can be stopped without breaking pages.** A non-`e2e` page names its image. With the flag off, and again with PostHog unreachable: adding an image is refused and nothing is stored; the page and its image are still served with exactly their bytes, for `GET` and `HEAD`; taking the page down makes both a 404, and putting it back restores both.

**Deploy:**

1. Before the merge, the executive creates the flag (off) and targets `e2e`.
2. If the run fails, the automatic rollback to before the reader is safe (§7.6).
3. When the run is green **and** its smoke log shows that the image checks ran, roll out to 100. **From here the rollback floor applies.**
4. To stop new images, turn the flag off. Never remove the reader.

**If the founder chooses option B instead:** one committed 1200 × 630 PNG on the viewer at a fixed address, with its own route and the full header set. No table, capability or flag. It is two PRs:

1. The route and the file, with criteria 5, 6 and 9, and a smoke that waits as in criterion 8 and then checks the card's exact bytes, type and headers, for `GET` and `HEAD`. A test shows that the viewer from before this PR still serves a page that names the card, so a rollback of this first deploy is safe.
2. After the first has deployed green, the docs and tool descriptions that name the address, and the rollback floor in `workers/api/README.md`. From here the route and the file stay. There are no new images to stop: a page simply leaves the card out.

**If the founder chooses option C:** it needs its own design first. The same floor would apply.

### Task F: remove the flags

Once each flag has been at 100 for a week without trouble (R-0003 §3.5). What it covers depends on decision 6:

| Decision 6 | Remove | Make mandatory in the smoke |
| --- | --- | --- |
| A | `spectral-revise` and `spectral-preview-images` | Updating, and adding and reading an image |
| B | `spectral-revise` | Updating (the card's check is mandatory from its first PR) |
| D, or Task E not built yet | `spectral-revise` | Updating |

**Acceptance criteria:**

1. No code reads a removed flag, and the "switched off" answers and the smoke's `OFF` results are gone.
2. Updating, and with option A adding images, works while PostHog is unreachable. Authorization is unchanged.
3. With option A, the image reader and its tests are unchanged.

**Deploy:** merge, wait for a green run, and only then delete the flags in PostHog. If the Workers are later rolled back to before this task, the old code finds no flag and treats it as off [V: R-0003 §3.5]: updating and adding images stop, while pages and pictures keep showing. With option A, stopping new images after this task takes a PR that removes adding and keeps the reader (§7.6).

## 11. Left out on purpose

- **A list or search of pages:** not needed to update one, and it would help a thief (§3.2).
- **Merging two agents' changes:** the second agent redoes its change on the new version.
- **Drafts, previews before saving, and links to one fixed version:** `pinned_version` stays in the schema, unused.
- **Locks:** they would need timeouts and clean-up. The version check needs neither.
- **Sending only the changed part of a page:** possible later without changing anything stored.
- **Restoring the database to an earlier time:** it needs its own founder-approved procedure (§6.5).
- **Sweeping files that nothing points to:** they are few and small, and a wrong sweep would delete a real version (§3.3).
- **Erasing by API, new links for a page, and limits per key:** later, if needed.

### Pages with shared state come next (FDN-030)

The founder decided (FDN-030) that the design for stateful pages follows increment 2, and that it must serve both a private action inbox for the founder and the wish list. It is out of scope here. I checked that this design doesn't make it harder [I]:

- **The artifact ID stays the same** through updates, restores, take-downs and any future links. State can belong to it, so updating a page needn't reset what people entered.
- **Versions hold only the page.** Restoring an old version wouldn't turn back its state. An older page may then meet newer state, which that design has to handle.
- **Taking down hides the page through its links.** State will need the same check, and §6.4's erasing steps will need to cover it.
- **"Any of our keys" (decision 1) is about today's pages.** The private inbox needs its own answer to who may read and change it. Nothing here settles that, and option A can be narrowed later.
- **The viewer's isolation is unchanged.** Pages still can't call anything, so how a page reaches its state is fully open. R-0003 decision 7 already says to revisit the accepted risks first.

## 12. Open questions

| # | Question | How it gets settled |
| --- | --- | --- |
| Q1 | Does WhatsApp show our previews, given `noindex`, with and without `og:url` and with no file extension on the image? | Task E, criterion 9, with two made-up pages. LinkedIn isn't tried, so nothing is claimed for it beyond following its documentation, which asks for `og:url`. |
| Q2 | Can the second agent's client send a key to a remote MCP server from its settings, without showing it to the model? | Check that client's documentation once the founder names it (decision 3). If it can't, the founder names another agent whose client can. `curl` run by the founder only helps to find a fault, and Task C's criterion 4 stays pending. |
| Q3 | Do large requests stay inside the Free plan's 10 ms of CPU [V: https://developers.cloudflare.com/workers/platform/limits/]? Returning a 1 MiB page over MCP writes it twice, and an image arrives as base64. | Tasks A and E measure the largest case locally. Their smoke steps also send one page or image of the largest allowed size, read it back, and print the outcome without judging it. If it fails in production, report it: the next step (a lower limit, or Workers Paid at $5 a month) is the founder's. |

## 13. Method

- **Read in the repository:** R-0003, `packages/core`, `workers/api`, `workers/view`, the migration, `scripts/smoke`, `scripts/agent-publish`, `deploy.yml`, `infra/MANUAL.md`, `opencode.jsonc`, and T-0028's result.
- **Read on the web on 2026-12-08,** public pages only and treated as data: the Cloudflare, WhatsApp and LinkedIn pages cited above, and one file of Cloudflare's `workers-sdk` repository.
- **Local model:** `node experiments/T-0029/races.mjs` runs the SQL above through every ordering of competing requests. It includes a take-down receipt that arrives late. It uses SQLite in memory for D1 and a map for R2, and treats each storage call as one step, as the cited documentation allows. It models the design and doesn't test Cloudflare. Tasks B and D repeat the important cases in the Workers runtime.
- **Local runtime check:** two overlapping `batch()` calls with `INSERT … RETURNING id`, through the repository's Wrangler on this machine, with no account (§6.2).
- **Not done:** no call to the production API, no cloud resource, no sign-in, no spending, and no real page read.
