---
task: T-0233
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 41dd3cc015ab6e986d64998498a95bbaf066fcf7
verdict: pass
---

# T-0233 verification

No blocking findings.

## What I checked
1. **The sentences are true.** Compared with `roleOf`, `actableState`, `addComment`, `publishArtifact` and `takeDownArtifact`. An agent acts with the person's own role, and the closing "as your role allows" / "where you can" covers the limits (a Viewer cannot publish; only an owner or a space Admin takes down). Nothing false is claimed and no right is denied. The Access sentence is true but shorter than the whole truth (suggestion 1).
2. **The replace note.** It comes from `mayAllowAgent`, which lists only the session account's live grants and keeps those of this client. Another account's grant of the same client, and this account's grant of another client, do not show it. The unusable-default line names no space, also when the space was deleted.
3. **The hidden field.** The POST handler is unchanged. `personal` only leads to "no default, nothing carried". Forged values set nothing. Deny with a `space` value stored nothing (probed). Refused Allows return before the default is set (read in the code). With no usable space, Allow leaves the new grant with no default (probed with a deleted space; the tests cover a Viewer).
4. **The unknown-space answer.** Every refusal of a named space on publish and set-default uses the one new function. The bytes are the same for a Viewer, a non-member, an unknown id, an account id, junk and an empty value, over HTTP and MCP. Over MCP a value that is not a string is refused by the schema, as before. Other routes keep `no such space`. The two `scripts/smoke` lines match.
5. **A failed read.** The page answers 200 with no control when the spaces, the carried default (tests) or the KV list (probed) fails. Allow then carries as with no field. If the KV list also fails at Allow, the handler answers 503 as before.
6. **The extra KV list.** Probed: one load for a person with one grant does one list, one get and one put. The put was there before and needs a session too, so a load was already a counted KV write. The list tells the person only about their own account. No cost or boundary concern at this stage.
7. **The page.** No script. The security headers are as pinned by the tests. The new text is fixed; space and client names are still escaped. The React change is text only, and the lint passes.
8. **Tests and README.** The changed assertions are only the changed words and bytes. The README matches the code. I looked at the phone screenshot of the reconnect and the Access screenshot: both read well.

## What I ran
| Command | Result |
| --- | --- |
| `npm run check` | passed |
| `npm run lint:react` | passed |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `npx vitest run --project workers` | 67 files, 1718 tests passed |
| `npx vitest run --project smoke` (alone) | 55 passed |
| `npx vitest run --config vitest.browser.config.ts allow access-account-react` | 2 files, 25 tests passed |

`app-dist` already held the new Access sentence, so I did not build it.

Mutations, in a scratch copy, against `allow`, `default-space` and `spaces-agents` (85 tests). Each was caught:

| Mutation | Failed |
| --- | --- |
| The note shown on every allowed page | 1 |
| Grants of any client count as this one | 3 |
| No hidden `space=personal` | 1 |
| The unusable default never reported | 2 |
| A failed read throws | 2 |
| Publish gives the old answer for an unusable space | 10 |
| Set-default gives the old answer for a value that is not a string | 3 |

## Suggestions (none blocks)
1. The Access sentence leaves out commenting, and pages shared with the person outside a space. The Allow page covers both. Adding "comment on" would bring them closer.
2. "The old one stops working" can take up to about a minute, as Access says of a revoked agent. Fine for a short page.
3. A house key, which has no person, is told to pass `personal`, which gives it the same answer again. This keeps the answer one answer; no person meets it.

## Not verified
Production, a real AI tool, a real phone, dark mode, a screen reader, KV list lag, and `scripts/smoke` against production. I read the unusable-default lines as HTML, not in a browser.
