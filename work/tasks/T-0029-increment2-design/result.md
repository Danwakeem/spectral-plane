---
task: T-0029
author: architect
---

## Summary

The design is [`docs/research/R-0005-init003-increment2-design.md`](../../../docs/research/R-0005-init003-increment2-design.md). It informs the founder's decisions and makes none.

- **Update at the same link.** An agent with a publish key looks a page up by its link, reads the current version and saves a new one. Existing links already follow the current version, so published pages need no conversion.
- **Nothing is lost.** An update names the version it was based on. If someone else saved first, it is refused, and the same update can safely be sent again. Every version is kept, and restoring adds the old one as the newest.
- **A flaw in increment 1's file names, harmless until now.** Files are named `v<n>.html`, so two agents saving version 2 at once would write the same file, and the refused agent's page could be shown. New versions get random names.
- **Take down and put back.** It uses the `revoked_at` that the live viewer already respects, so a Worker rollback can't show a hidden page again. Putting back names the take-down it undoes, so a late request can't undo a newer one.
- **Preview images.** The agent publishes, adds a picture, and updates the page to name it. The platform still edits nothing.
- **Cost:** no expected change, about $0.85 a month. At 100 times the use, about $11.64 in month 12.

**Confidence:** high on updating, history and take-down, which rest on documented D1 and R2 behaviour and on code already live. Medium on preview images, because no real app has been tried.

## Acceptance criteria

1. **Every scope item is answered.** Revise: §3. Who: §4 and decision 1. History, cost: §5, §8. Existing artifacts: §5.3. Take-down: §6. Preview images: §7. Security: §9. Build plan: §10. Decisions: §1. Open questions, each with how to settle it: §12.
2. **Claims are labelled and cited.** [V] claims link first-party pages read on 2026-12-08, or name the repository file.
3. **Costs** at dogfood scale and at 100 times that, with the arithmetic: §8.
4. **Build tasks A to F** have scope, acceptance criteria, what they need first and how they deploy: §10.
5. **The summary** is §0, about 400 words.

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
ok 4: revise against take-down, 4 orderings: the page stays down, the revision is kept
ok 5: put back against a second take-down, 6 orderings: stays down; alone, it comes back
ok 6: increment 1's clean-up deletes an artifact that has take-downs and images
```

Check 3 is the control: it shows the problem with increment 1's file names.

## Handoff (checkpoint, 2026-12-08)

Work paused here at the executive's request, for new agent tooling and a fresh executive session. This section is for an agent that hasn't seen the earlier conversation.

**Finished:** the report (all sections), the local model, this file, and [PR #50](https://github.com/Danwakeem/spectral-plane/pull/50), with status `in-review`. CI passed on `efda2e3`. The commit that adds this section changes only this file and R-0005 (the FDN-030 note in §11), and its CI run was not waited for.

**Still open:** the independent review, which hasn't started, so there is no `verification.md`. The six founder decisions. Q1 to Q3 in R-0005 §12. No build task has a contract yet.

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
| Take-downs are numbered | A late "put back" can't undo a newer take-down | §6.2 |
| New tables use `ON DELETE CASCADE` | Otherwise the old clean-up fails after a rollback | §6.2 |
| An image is added to a page that already exists | No images without a page, and no clean-up for them | §7.2 |
| Flags on updating and adding images only | Reading is harmless, and take-down must work when PostHog doesn't | §6.3, §10 |

**Sources already checked (2026-12-08):** Cloudflare's pages on D1 (`batch()`, limits, pricing, read replication, foreign keys, Time Travel, conditional updates, retries), R2 (consistency, pricing), Workers (limits, pricing, version metadata), cache control and Browser Run (limits, pricing, screenshots); WhatsApp's and LinkedIn's link preview pages; and Wrangler 4.170.0's deploy output type. R-0005 links the ones it relies on.

**Next steps, in order:**

1. Confirm that CI is green on the PR's head.
2. The executive sends the reviewer (contract, "Reviewer definition of done"; at most three rounds).
3. The assignee fixes any findings in this worktree and branch, `t-0029-increment2-design`, and asks for another review.
4. After a passing verdict relayed by the executive: commit `verification.md` unchanged, set the status to `done`, push, wait for green, and merge as in `work/README.md`, "Delivery". Don't merge before that.
5. The executive takes the six decisions to the founder, then writes the contract for Task A from R-0005 §10. The harness rules of decision 2 must be in place before Task C merges.
6. The executive removes the scratch folder with `scripts/clean-scratch T-0029`. It holds only edit helpers and the PR text.

## Limitations and follow-ups

- The model uses SQLite and a map, not D1 and R2. Build tasks B and D repeat the important cases in the Workers runtime.
- No chat app was sent a link, so real previews are unproven (Q1).
- Whether the largest pages and images stay inside the Free plan's 10 ms of CPU is unmeasured (Q3).
- A stolen publish key could change a page whose link or ID the thief also has. This is visible and can be undone, but it isn't prevented (§9).

## Proposals

**Founder decisions** (R-0005 §1 has the options in plain words):

1. **Who may update a page?** Recommended: any of our publish keys, for a page whose link or ID its holder has.
2. **Which of our own agents may use it?** Recommended: only the executive, as for publishing, and it puts a page back only when the founder asks. This needs a change to `opencode.jsonc` and `.opencode/agents/executive.md` **before Task C merges**. Without it, every agent could run the new command.
3. **A key for a second agent?** Recommended: yes, so that "a different agent updates the page" is shown for real. The founder creates it.
4. **How much history?** Recommended: keep every version; guests see only the newest.
5. **What does "take down" mean?** Recommended: hide it, with undo. Only the founder erases for good, by hand.
6. **What picture does a shared link show?** Recommended: one the agent supplies. One shared card for every page is the cheaper choice.
