---
task: T-0283
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 85955bf835d2f511b3e5af729381dd8e6aed7291
verdict: pass
---

# Verification of T-0283

All four acceptance criteria hold and nothing blocks. The nine tools marked read-only change nothing but the daily request count, in the code and when run. I would set none of the 104 hints differently. No real chat app was tried.

## Commands

In a scratch clone at the reviewed head (hash confirmed), after `npm ci` and `npm run build:app`:

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `npx vitest run --project workers` | 0 | 2075 passed |
| `npx vitest run --project view` | 0 | 521 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |
| browser: `chat-preview.test.mjs` | 0 | 70 passed |

## The read-only tools (scratch workers test, not committed)

I compared every D1 table, the R2 list and every KV key, value and expiry before and after the calls. A stand-in browser was bound, so a screenshot asked for by a read would have shown.

- **Calls:** 476 calls of the nine tools, by an account key, an OAuth token, the key and then the OAuth token of a second account that had never called `whoami`, a space viewer's key, a house key and the founder key. The pages were personal, space, public, house, taken down and unknown. Each tool succeeded at least 7 times; the rest were refusals. A bad key was tried as well.
- **Result:** only `abuse_counts` moved, which the contract excludes. No screenshot was asked for.
- **OAuth library, which the worker had not read:** `validateToken` and `unwrapToken` (1.4.2) do one KV `get`, an expiry check and a decryption. They write no last-used time and refresh nothing. We store no last-used time anywhere.
- **`whoami`:** creates no account, space or default. A default space that no longer works is reported as null, not removed.
- **`show_page`:** is `getArtifact` and four fields. Screenshots are asked for only after a publish or a revise.
- **`list_artifacts`, `get_artifact`:** SELECTs only, with no lazy creation or row migration.
- **`wait_for_state`:** each check is one `readState`. The task is written out in its id; there is no Durable Object and no stored waiter.
- **`read_page`:** refuses `write` before anything else.

## My table beside the worker's

Mine rests on my own reading of the capabilities and the store, and on the runs. It was not blind: the README's table is in the diff, so I had seen the worker's values and reasons first. Order: read-only, destructive, idempotent, open world. "Second call" is what a repeat with the same arguments changed when run.

| Tool | Mine | Worker's | Second call |
| --- | --- | --- | --- |
| `publish_artifact` | n n n n | same | another page |
| `get_artifact` | y n y n | same | nothing |
| `read_artifact` | y n y n | same | nothing |
| `revise_artifact` | n y y n | same | nothing (`html` and `fromVersion`) |
| `add_image` | n n n y | same | another picture |
| `take_down_artifact` | n y y n | same | nothing; refused `conflict` |
| `put_back_artifact` | n n y n | same | nothing |
| `set_state` | n y y n | same | nothing (create, overwrite, remove) |
| `read_state` | y n y n | same | nothing |
| `wait_for_state` | y n y n | same | nothing |
| `list_artifacts` | y n y n | same | nothing |
| `create_account` | n n n n | same | another account and key |
| `create_account_key` | n n n n | same | another key |
| `revoke_account_key` | n y y n | same | nothing |
| `suspend_account` | n y y n | same | nothing |
| `restore_account` | n n y n | same | nothing |
| `set_default_space` | n y y n | same | only the row's `set_at` |
| `whoami` | y n y n | same | nothing |
| `add_preview_image` | n n n y | same | another picture |
| `show_page` | y n y n | same | nothing |
| `preview_page` | n y y n | same | nothing, with and without `write` |
| `read_page` | y n y n | same | nothing |
| `list_comments` | y n y n | same | nothing |
| `add_comment` | n n n n | same | another comment |
| `save_comment` | n n n n | same | another comment |
| `set_comment_resolved` | n n y n | same | nothing (resolve and reopen) |

Disagreements: none. The points asked about:

- **`take_down_artifact`:** the refused repeat writes nothing, for the owner and for the founder, so "no additional effect" holds.
- **`revise_artifact`:** a repeat writes no version. It can ask for the screenshot again, of the same version, if the first one failed. That is not a further change to the page.
- **`set_default_space`:** destructive is right by the specification (an overwrite or a delete, not an addition). A repeat renews `set_at`, which is shown nowhere and only orders which default a replaced OAuth grant hands on.
- **`preview_page`:** its `write` is `setState`, so it takes that tool's labels.
- **`add_image`, `add_preview_image`:** one shared handler, and both fetch an outside address with `imageUrl` (read in the code; only `imageBase64` was run). With `imageBase64` nothing outside is reached, but a hint is per tool.
- **Screenshot:** it loads our own viewer's address through our browser binding. Not open world.
- **`create_account_key`:** only adds; at five live keys it refuses rather than replacing one.

## The rest

- **`tools/list` against main (`441aef5`):** regenerated for both. Without `annotations` the two are identical, order included; 26 tools each.
- **README and `result.md` tables:** both equal the live `tools/list` in all 26 rows, titles and hints.
- **The pinned test fails as it should:** one tool's annotations removed, one hint flipped, one hint left out, and a new annotated tool without a row each gave exit 1. Unchanged, exit 0.
- **`scripts/smoke`:** the one changed line runs after the gate that needs four answers from the newly deployed version. As with any check there, an old instance answering after that gate could still fail it; the same line had that exposure before. I see no new way for it to fail on this deploy.

## Findings

### Blocking

None.

### Suggestions

1. **`take_down_artifact`'s description is wrong (confirmed; follow-up).** It says "If you get no answer, call this again and use the number of the new answer: every call is a new take-down". A second call is refused with `conflict` and gives no number. It should say that a repeat is refused, and that `get_artifact` shows the take-down's number. It was wrong before this task, and descriptions were out of scope.
2. **`openWorldHint` on `publish_artifact` and `revise_artifact`.** `false` follows the contract and the specification. Some chat apps may count putting a page on the public web as open world. If one asks for that at a listing review, it is the hint to look at again; nothing to do now.
