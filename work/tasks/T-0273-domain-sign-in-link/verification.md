---
task: T-0273
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 87666408db11b1077dc605522f1141622824ec55
verdict: pass
---

# T-0273 verification

No blocking finding. Three suggestions.

Rebased after the review onto `c7d856e` (#330, documents only): `git range-diff` shows every commit unchanged, so the verdict stands. The runs below were made at `ff3d88f`, before the rebase, and were not repeated.

## Acceptance criteria

1. **Met.** In Chromium against both local Workers: a signed-out member who clicks Sign in on the domain's home and signs in through the GitHub stand-in lands on `/pages?space=<id>` with the picker on that space. A signed-in stranger with the live name, an unknown one and three malformed ones ends on `/pages` each time, with the same screen text and the same sequence of requests. A signed-out stranger with the live name also ends on `/pages`.
2. **Met.** The home's only new link is Sign in, built with `URL` and escaped, with the host name alone. No script. The diff touches neither the viewer's headers nor its policy, and the exact header assertions pass unchanged.
3. **Met.** See "Redirect and session" below. Cookie attributes, the form token and the `Origin` checks are not in the diff.
4. **Met.** See "Runs". No existing assertion was changed.
5. **Met.** Both screenshots are there, untracked, and show what the contract asks.

## What I attacked

- **Redirect and session.** 31 values of `domain`: `//`, `\`, `@`, `%2f`, double escapes, `#`, `?`, newlines, NUL, schemes, `..`, Cyrillic and punycode look-alikes, full-width characters, upper case, trailing dots, 5,000 characters, IP addresses, repeated parameters.
  - Signed out: always `303` to `/`, with either no cookie or `domain=<[a-z0-9.-]+>`.
  - The cross-site hop: always refreshes to `/pages` on the app's own origin, with nothing that breaks out of the attribute.
  - `resumeTarget`: the one new accepted text is `domain=<name in stored form>`, always to `/pages?domain=`. Any other text goes where it went before.
  - Signed in, the loader only goes to `/pages` or `/pages?space=<id the server answered>`.
  - The parameter never reaches the code that makes a session, so it cannot fix or swap one.
- **Enumeration.** The "no" cases are byte for byte alike, headers included. Unknown and live-but-not-a-member take the same two reads; a malformed name skips the second, which tells the asker only what they typed. Signed out, nothing is looked up. The route is under the session rate limit like every `/_api/` route.
- **Authorization.** A viewer gets the space; the same viewer, once removed, gets `null` on the next request. A suspended account gets `401`, a key `403`. `/v1/domain/space` is `404`, and only `app-react.ts` calls the capability, so there is no MCP tool.
- **Cards.** Old and new source, the same four cards, light and dark, at 320, 390 and 1280: the computed styles of the list are equal at rest, hovered and focused. First-card screenshots in those three states are pixel-identical at 320 and 1280. At 390 about 300 to 365 channel values differ by at most 9 of 255, because the list starts 52px lower; with the link hidden they are identical too. The empty list is pixel-identical. No sideways scroll.
- **Existing behaviour.** Signed out, `/pages`, `/pages?space=`, `/account?domain=` and `/access?domain=` answer as before and set no cookie. Back does not loop. A browser with no `Sec-Fetch-Site` gets no hop and signs in again, as for other app links.
- **Leftovers.** The diff has none: `packages/core/src/index.ts` gains one line and `workers/api/test/domain-standin.ts` is unchanged.
- **READMEs** match the code.

## Mutations (each reverted)

| Mutation | Tests |
| --- | --- |
| `findMyDomainSpace` skips the membership check | fail |
| It answers `not_found` for a name that is not live | fail |
| `resumeTarget` accepts any text after `domain=` | fail |
| `resumeTarget` without `normalHost` | fail |
| `resumeTarget` goes to `//<domain>` | fail |
| Signed out, the raw parameter is kept | fail |
| The home's link carries an extra parameter | fail |

## Suggestions (not blocking)

1. Any site can send a signed-out person to `/pages?domain=…`, which replaces a waiting `__Host-authorize`: someone part-way through allowing an agent would have to start again. `/open/`, `/pages/<id>` and `/spaces/<id>` already do this, so it is not new.
2. The comment above `resumeTarget` still speaks of "the one other kept text"; there are now five.
3. Not tried in Firefox or Safari, by the worker or by me.

## Runs (scratch clone at `ff3d88f`, `npm ci`)

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | exit 0 |
| `npm run build:app` | exit 0 |
| `npx vitest run --project workers` | first run exit 1: 2 failed, 2059 passed. Second run exit 0: 2061 passed |
| `npx vitest run --project view` | 521 passed, exit 0 |
| `npx vitest run --project smoke` | 55 passed, exit 0 |
| Browser: `domain-react`, `sites` | 2 passed, exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |

The two failures were in `workers/api/test/images.test.ts`, which this branch does not touch: "refuses the 101st picture" passed its 5 s limit, and the test after it then found two leftover calls. I was running mutations and browser tests on the same machine at the time; the second run, alone, was clean. I take load as the cause but did not reproduce it.
