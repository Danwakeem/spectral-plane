---
task: T-0286
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: c88baea6715efbfc31aa955326b0b0a3beb495d4
verdict: pass-with-notes
---

# Verification of T-0286

Both acceptance criteria hold and nothing blocks. Every kind of caller who can take a page down finds the same number at `takedown.id`, and can put the page back with it.

## Commands

In a scratch clone at the reviewed head (hash confirmed), after `npm ci` and `npm run build:app` (both exit 0):

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check` | 0 | |
| `npx vitest run --project workers` | 0 | 2076 passed |

Plus my own throwaway tests in the workers project (not committed), all through the MCP endpoint. All four passed. The file also held one step per file that fails on purpose to print the answers.

## 1 and 2. Following the sentence

For each caller below: `take_down_artifact`, then `get_artifact`, then `take_down_artifact` again, then `get_artifact` again, then `put_back_artifact` with the number read from `get_artifact`.

| Caller | `structuredContent.takedown.id` equals `takedownId` | Second call | Put back |
| --- | --- | --- | --- |
| Account key, own restricted page | yes | `conflict` | works |
| Account key, own public page | yes | `conflict` | works |
| OAuth connection, own page | yes | `conflict` | works |
| Space admin, page another member made | yes | `conflict` | works |
| House key, house page | yes | `conflict` | works |
| `founder` key, a person's page | yes | `conflict` | works |
| `founder` key, house page | yes | `conflict` | works |

After the refused second call the whole `get_artifact` answer was identical (same `takedown`, same `link.revokedAt`). For all but the OAuth case I also counted the rows: still one take-down.

## 3. Who sees `takedown`

No caller who can take a page down gets `takedown: null`. `takedown` is hidden only from the `view` role, which cannot take a page down. A space contributor and a person with an edit grant are refused the take-down (`not_found`).

When the founder took the page down and the owner asks, the owner sees `takedown` with the founder's number and `createdBy: "founder"`. The owner's own take-down is refused (`conflict`), and a put-back with that number answers `taken_down_by_founder`, which says why. That is the existing rule, not something the sentence promises otherwise.

## 4. Other descriptions

It agrees with `put_back_artifact` ("the number take_down_artifact gave, or the latest take-down get_artifact shows") and with the README section "Taking a page down and putting it back", which already gives this advice for a lost answer. One other README line does not agree: suggestion 1.

## 5. `tools/list`

Compared between the merge base (`9f13f242`) and the head for a house key, the `founder` key and an account key, 26 tools each. The only tool that differs is `take_down_artifact`, and with its description masked the lists are byte for byte the same.

## Findings

### Blocking

None.

### Suggestions

1. `workers/api/README.md` line 976 still gives the old wrong advice, for `scripts/agent-artifact`: after exit `3` of `take-down`, "the message says to take the page down again and use the number the new answer gives". Line 973 has the same in brackets. The script's real message (line 283) is already right: run `show`, use its number if the page is down. `result.md` says the README does not repeat the old sentence; that is true of the exact words, not of the advice. It is older than this task and outside its MCP tool.
2. `takedown` stays filled after a put-back (seen for every caller), so a non-null `takedown` does not mean the page is down; `link.revokedAt` does. The sentence is true because it says "when the page is down", but an agent that lost the answer on a page once taken down and put back could misread an old number. "when the page is down (link.revokedAt is set)" would close that.
3. If someone else took the page down in between, `takedown.id` is their number, not this call's. `createdBy` shows whose it is, and the README says to check it. Rare at this stage.
4. The `founder` key on a page its owner took down is not refused: it writes a take-down of its own (tried: 8, then 9; a third call by the founder is `conflict`). That is a first call by the founder rather than "calling this again", and only the founder meets it.
