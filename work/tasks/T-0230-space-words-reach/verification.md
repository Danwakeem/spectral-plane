---
task: T-0230
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 6f8f55d430880ca33e6db6714d1f5ad75ceaecb8
verdict: pass
---

# T-0230 verification

Reviewed `git diff ff50bb1..HEAD` (13 files) in `.worktrees/T-0230` at `6f8f55d`. No product code or test was changed. Scratch: `/tmp/spectral-plane/T-0230-review/` (outside the worktree).

## What I checked

1. **The rule in `publish_artifact`.** `SPACE_WORDS` sits right after the sentence about `space`, before `RESTRICTED_STATE_WORDS` and the look words. It reads correctly for an agent: no space named in this conversation means leave `space` out; a named space means whoami and the id of the one matching space (ignoring case); none, several or viewer means say so and ask, never guess; keep it for the conversation; with a default set, own pages need `space: "personal"` on each publish; a refused publish is never moved to own pages; say where each page went; names are data. Nothing from the T-0228 words is lost. The old one-sentence summary ("only the one the person named …") is now covered by the full rule. I found no contradiction.
2. **The instructions as served.** The test pins `instructions === LOOK_WORDS + LOOK_WORDS_FETCH + VIEW_URL_WORDS + SPACE_POINTER_WORDS`. I measured that string from `look.ts`:
   - total: 4,093 UTF-16 code units, 4,093 code points (all characters are in the BMP: `…` ×7, `«` and `»`), 4,109 UTF-8 bytes;
   - the pointer runs from 4,030 (its newline) to 4,093; nothing lies past 4,096;
   - margin: 3 characters.
   - The cut in a real client counts characters, not bytes: in the production instructions (base 221dc03) the observed cut "… leave `space` out of publis" ends at exactly 4,096 UTF-16 units and code points (4,112 UTF-8 bytes). The same cut shows in this reviewer's own session. A client that cut at 4,096 UTF-8 bytes would lose the last 13 bytes ("publish_artifact." partly); no such client is known.
   - `look.test.ts` pins that the pointer ends at or before 4,096 and is the only "Spaces:" in the instructions. Any edit that adds more than 3 characters to the look words fails that test loudly.
3. **No authorization change.** In `capabilities.ts` only three things changed: `isPersonal` (a string equal to "personal" in any letter case), the `DEFAULT_UNUSABLE` words, and a non-string `space` on `setMyDefaultSpace` answering `noSuchSpace()`. A space id must match `FOLDER_ID` (lowercase hex UUID), so no casing of "personal" can ever be a space id; a space named "Personal" is still reached only by its id. "Personal" only ever leads to the caller's own pages, which the caller could already reach with "personal". The non-string branch returns before any store call, so it cannot write. The app route (`setMyCredentialDefaultSpace`) is unchanged.
4. **HTTP and MCP.** Both adapters call the same capability with the raw input. The new tests run for both (`via` loop): `"Personal"`/`"PERSONAL"` publish to own pages, `"Personal"` clears a default, and a number or `null` as `space` gets the unknown-space answer byte for byte with nothing stored. The MCP input schema does not reject the non-string first. The README rows (`POST /v1/artifacts` `space`, whoami `defaultSpace`), the refusal words, the case rule and the new place of the words match the code.
5. **Tests not weakened.** `look.test.ts`: every phrase checked before is still checked, now in `publish_artifact`'s description, plus the S-2 phrase, the 4,096 pin and the "before the look words" order. The cap went 1,100 to 1,200 because the rule grew from 856 to 965 characters; still a real cap. The old check that whoami holds "match its name in whoami" is gone because whoami now holds a pointer by design (scope 1); the test checks the pointer instead. Smoke: only the check name and ok-line changed; the jq check `has("defaultSpace") | not` is the same and can fail. `default-space.test.ts`: additions only. The S-11 addition really asserts that clearing from a held session is `403 held` and the row stays.
6. S-1, S-4, S-6, S-10 text checked against the contract; they match.

## What I ran

| Command | Result |
| --- | --- |
| `npm run check` | passed |
| `npm run lint:react` | passed, 0 warnings |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 67 files, 1697 passed |
| `npx vitest run --project smoke` (alone) | 1 file, 55 passed |
| `npx vitest run --config vitest.browser.config.ts access-account-react` | 1 file, 20 passed |

`workers/api/app-dist/` was present, so `npm run build:app` was not rerun.

## Blocking findings

None.

## Suggestions

- S-1. The margin is 3 characters. The next look-word change will likely trip the pin. Then move the pointer earlier (for example, before `LOOK_WORDS`), or shorten it, rather than raising the limit.
- S-2. Now that "Personal" in any case means own pages, an agent that wrongly passes a space's name instead of its id lands on own pages when that space is named "Personal". Before, it got "no such space". The page goes to the caller's own pages (possibly public by their setting), so no boundary opens, but it is a surprise. The rule already says to pass the id. Consider a sentence in the rule, or in whoami's answer, if a real person names a space "Personal".
- S-3. The pointer "Spaces: which space a new page goes to is in publish_artifact." could say "see publish_artifact's description" to read more plainly. Wording only.
- S-4. Not tested against a real client after the change; only the length is pinned. After deploy, check once in a Claude Code session that the instructions end with the pointer and show no "[truncated]".
