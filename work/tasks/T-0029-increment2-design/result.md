---
task: T-0029
author: architect
---

## Summary

The design is [`docs/research/R-0005-init003-increment2-design.md`](../../../docs/research/R-0005-init003-increment2-design.md). It informs the founder's decisions and makes none.

- **Update at the same link.** An agent with a publish key looks a page up by its link, reads the current version and saves a new one. Existing links already follow the current version, so published pages need no conversion.
- **Nothing is lost.** An update names the version it was based on. If someone else saved first, it is refused, and the same update can safely be sent again. Every version is kept, and restoring adds the old one as the newest.
- **A flaw in increment 1's file names, harmless until now.** Files are named `v<n>.html`, so two agents saving version 2 at once would write the same file, and the refused agent's page could be shown. New versions get random names.
- **Take down and put back.** It uses the `revoked_at` that the live viewer already respects, so a Worker rollback can't show a hidden page again. Putting back names the take-down it undoes, and each take-down's answer holds the number of its own row, so a late request can't undo a newer one. Restoring the database to an earlier time is ruled out until the founder approves a separate procedure.
- **Preview images.** The agent publishes, adds a picture, and updates the page to name it. The platform still edits nothing. Once a public page names a picture, the code that serves it must stay deployed, and a flag stops new ones.
- **Cost:** no expected change, about $0.85 a month. At 100 times the use, about $12.71 in month 12, passing the $15 budget in month 16 ($15.16). This uses R2's new storage price, $0.0185 per GB-month, which applies to us from 2027-03-15.

**Confidence:** high on updating, history and take-down, which rest on documented D1 and R2 behaviour and on code already live. Medium on preview images, because no real app has been tried.

## Acceptance criteria

1. **Every scope item is answered.** Revise: §3. Who: §4 and decision 1. History, cost: §5, §8. Existing artifacts: §5.3. Take-down: §6. Preview images: §7. Security: §9. Build plan: §10. Decisions: §1. Open questions, each with how to settle it: §12.
2. **Claims are labelled and cited.** [V] claims link first-party pages read on 2026-12-08, or name the repository file.
3. **Costs** at dogfood scale and at 100 times that, with the arithmetic: §8.
4. **Build tasks A to F** have scope, acceptance criteria, what they need first and how they deploy: §10.
5. **The summary** is §0, about 425 words.

## How to verify

```bash
node experiments/T-0029/races.mjs
scripts/work-check lint
```

The model's output:

```text
ok 1: two revisers, 20 orderings: one saved, one refused, history intact
ok 2: a retry and a rival, 4554 orderings: one copy, each told the truth
ok 3: control with increment 1's file names: 12 of 20 orderings show the refused agent's page
ok 4: revise against take-down, 10 orderings: the page stays down, the revision is kept
ok 5: put back against a second take-down, 12 orderings: stays down; alone, it comes back
ok 6: increment 1's clean-up deletes an artifact that has take-downs and images
ok 7: late receipt, 10 orderings: in the 5 where B's take-down came between, conflict and still hidden
ok 8: control with a later MAX(id): 3 of 10 orderings show a page that B had taken down
```

Checks 3 and 8 are controls: they show the problem with increment 1's file names, and with reading a take-down's number afterwards.

## Review round 1

The verdict was fail, on `ff2996b`. R-0005 is now revision 2.

| Blocker | Change | Where |
| --- | --- | --- |
| 1. The take-down receipt could be someone else's | The answer is the `id` that the request's own `INSERT … RETURNING id` gives in the batch result. D1 documents each part, and the form was run locally in Cloudflare's runtime. The model delays the receipt and checks the stale undo's conflict and that the page stays hidden | §6.2, Task D criteria 2 and 3, model checks 5, 7 and 8 |
| 2. A live database restore could show taken-down pages | No restore in this increment. Any restore needs a separate founder-approved procedure that stops serving and writing until take-downs, migrations and history are reconciled | §6.5, Task B |
| 3. A rollback could break public preview images | A rollback floor: once images are on for any key but `e2e`, the reader stays in both Workers. The flag stops new images. The pipeline's automatic rollback needs no change, only the order "green run first, then switch on". The shared card has the same floor | §7.6, Task E criteria 10 and 11 and "Deploy" |

**Cost:** checked against Cloudflare's price notice and its R2 pricing page, and recalculated with its billing rules (daily peak, averaged, rounded up). Month 15 comes to $14.545, shown as $14.55; the review has $14.54.

**Suggestions taken:**

- Exact retry answers, with the cases to test (§3.4, Task B 3), and what a repeated take-down does (§6.2).
- Task F for each choice in decision 6, and what a rollback does after the flags are deleted.
- A founder's `curl` doesn't count as the second agent; the criterion stays pending (Task C 4, Q2).
- The smoke may skip only when the first step says "switched off" (Task B 10, Task E 8), and it checks the `/i/` answer itself.
- Byte-exact reads with a byte order mark and with and without a trailing newline (Task A 1, Task C 2).
- Clean-up tests check files as well as rows (Task B 8, Task E 7). Wording on links in responses and on `robots.txt`.
- LinkedIn is stated as unverified (Task E 9, Q1).

**Suggestions declined:**

- **A sweep for leftover test files, and special handling of writes to expired test pages.** The leftovers are few, small and unreachable, and no real page is affected. A sweep is new code that deletes files, so a mistake in it could delete a real version. The smoke changes only pages made in the same run. The report now says which files can stay (§3.3, §7.3).
- **A LinkedIn check.** Nothing in the design depends on it. It would need a signed-in account and a way to check that I haven't verified.
- **More cases in the local model** (a later base, restore, storage failures). Task B tests them in the Workers runtime, which is better evidence than the model.

## Handoff

For an agent that hasn't seen the earlier conversation.

**Finished:** the report, the local model, this file and [PR #50](https://github.com/Danwakeem/spectral-plane/pull/50), with status `in-review`. Round 1's findings are answered above.

**Still open:** review round 2 of at most 3. The six founder decisions. Q1 to Q3 in R-0005 §12. No build task has a contract yet.

**Choices, and why:**

| Choice | Why | Where |
| --- | --- | --- |
| `baseVersion` is required and checked inside the D1 transaction | A check before the write can race | §3.3 |
| Random file names for new versions | With `v<n>.html`, the refused agent's file can replace the winner's | §3.3 |
| A retry is recognised by same bytes, author and title | No idempotency key to create or store | §3.4 |
| Pages are found by link, and there is no list | A person has the link; a list would help someone with a stolen key | §3.2 |
| The `e2e` key and the other keys can't touch each other's pages | That key is in CI, and the nightly clean-up deletes its pages | §4 |
| Restore adds a version that points to the old file | Version numbers never go down, and nothing is copied | §5.2 |
| Take-down sets `links.revoked_at`, with no new column on `artifacts` | Code already live respects it, so a rollback can't show the page | §2, §6 |
| Take-downs are numbered, and the answer holds the request's own number | A late "put back" can't undo a newer take-down | §6.2 |
| No database restore | It would show taken-down pages and forget updates | §6.5 |
| The image reader has no flag and stays deployed | Public pages name its addresses, and the platform can't edit them | §7.6 |
| New tables use `ON DELETE CASCADE` | Otherwise the old clean-up fails after a rollback | §6.2 |
| An image is added to a page that already exists | No images without a page, and no clean-up for real ones | §7.2 |
| Flags on updating and adding images only | Reading is harmless, and take-down must work when PostHog doesn't | §6.3, §10 |

**Sources already checked (2026-12-08):** Cloudflare's pages on D1 (`batch()`, return objects, limits, pricing, read replication, foreign keys, Time Travel, conditional updates, retries), R2 (consistency, pricing, the 2027 price change), Workers (limits, pricing, version metadata), cache control and Browser Run (limits, pricing, screenshots); WhatsApp's and LinkedIn's link preview pages; and Wrangler 4.170.0's deploy output type. R-0005 links the ones it relies on.

**Next steps, in order:**

1. Confirm that CI is green on the PR's head.
2. The executive sends the reviewer for round 2 (contract, "Reviewer definition of done"; at most three rounds). `verification.md` is in the worktree, uncommitted.
3. The assignee fixes any findings in this worktree and branch, `t-0029-increment2-design`, and asks for another review.
4. After a passing verdict relayed by the executive: commit `verification.md` unchanged, set the status to `done`, push, wait for green, and merge as in `work/README.md`, "Delivery". Don't merge before that.
5. The executive takes the six decisions to the founder, then writes the contract for Task A from R-0005 §10. The harness rules of decision 2 must be in place before Task C merges.
6. The executive removes the scratch folder with `scripts/clean-scratch T-0029`. It holds only edit helpers and the PR text.

## Limitations and follow-ups

- The model uses SQLite and a map, not D1 and R2. Build tasks B and D repeat the important cases in the Workers runtime.
- No chat app was sent a link, so real previews are unproven (Q1). LinkedIn stays unproven after Task E as well.
- There is no approved way to recover a damaged production database. R-0005 §6.5 rules out a live restore and doesn't design the procedure.
- Undoing the latest take-down shows the page even if someone else had also taken it down earlier (§6.2).
- R-0001, R-0003 and R-0004 still quote R2's old storage price. They are records of their date and were not changed; R-0005 §2 notes it for R-0003.
- Whether the largest pages and images stay inside the Free plan's 10 ms of CPU is unmeasured (Q3).
- A stolen publish key could change a page whose link or ID the thief also has. This is visible and can be undone, but it isn't prevented (§9).

## Proposals

**Founder decisions** (R-0005 §1 has the options in plain words):

1. **Who may update a page?** Recommended: any of our publish keys, for a page whose link or ID its holder has.
2. **Which of our own agents may use it?** Recommended: only the executive, as for publishing, and it puts a page back only when the founder asks. This needs a change to `opencode.jsonc` and `.opencode/agents/executive.md` **before Task C merges**. Without it, every agent could run the new command.
3. **A key for a second agent?** Recommended: yes, so that "a different agent updates the page" is shown for real. The founder creates it.
4. **How much history?** Recommended: keep every version; guests see only the newest. At 100 times the use, this passes $15 a month in month 16, not month 19 as first reported.
5. **What does "take down" mean?** Recommended: hide it, with undo. Only the founder erases for good, by hand.
6. **What picture does a shared link show?** Recommended: one the agent supplies. One shared card for every page is the cheaper choice. With either, what serves the picture has to stay once public pages use it.
