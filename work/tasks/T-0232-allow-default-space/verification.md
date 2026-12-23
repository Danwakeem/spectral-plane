---
task: T-0232
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 210050c3efc2d6b2072456fdee4e91b750279974
verdict: pass
---

# T-0232 verification

No blocking findings.

## What I checked

**1. The sentences are true.** I connected an agent through the real Allow page and token endpoint, and called the tools on a page another person wrote in a space:

| The person's role | publish into the space | read | comment | revise | take down |
| --- | --- | --- | --- | --- | --- |
| Viewer | refused | ok | ok | refused | refused |
| Contributor | ok | ok | ok | ok | refused |
| Admin | ok | ok | ok | ok | ok |
| Not a member | refused | refused | refused | refused | refused |

This matches "change or take down pages where your role allows it" and "pages you cannot open". From the code (`roleOf`, `actableState`), an invite gives view or edit and never take-down, which the words also fit. An OAuth caller never gets the house or founder reach. The words are plain enough, but the paragraph for a member is long (S-3).

**2. Only the person's own form sets a space.** `authorize` passes the session's account and the client id to `allowSpaces`, nothing else. `space` on the authorize address does not preselect (their test, and a mutation that makes it do so fails). `?space=` on the address of the POST sets nothing. The value is read after the `Origin`, form token, held and handle checks. It is not in the redirect to the client. I recorded the KV writes of an Allow with a space chosen: the space id was in none. No code logs or sets a cookie from it.

**3. Forged values.** A usable space, a Viewer-only space, a non-member space, an unknown id, junk, `personal`, 1,200 characters, an upper-case id and an id with a leading space gave one identical answer (status, headers, cookies and body, after replacing the code and the consent cookie's name). Only the usable one stored a row. A form over 2 KB is refused (403) with no grant. With two `space` fields the first counts and is checked like any other. The role is checked by `spaceAccess` and again in the writing statement; a publish still checks it.

**4. Refusals set nothing.** Deny, wrong form token, wrong `Origin` and held session (their test); limit (409), suspended (403) and a used page (400) (my probes). None stored a row. The Deny test passing without the change is fine: nothing could be set before, and it fails when the held check is removed.

**5. Reconnect.** The carried default is preselected; "Your own pages" clears it; no field carries as in T-0231. The worker's two notes are both **notes, not blocking**:
- (i) KV list lag. The carry of T-0231 reads the same list, so it had this limit already. The result is the person's own pages, never someone else's space, and the page shows it before Allow. I did not reproduce it.
- (ii) An unusable default is dropped. The contract asks for exactly this, and the page shows "Your own pages" before Allow. See S-1.

**6. Names and headers.** Names are escaped in the option text; the group label is fixed text. They are cut to 100. No script. The test helper checks the exact content security policy on every answer, and the header code is unchanged.

**7. Tests and README.** Mutations in a scratch copy, run against `allow.test.ts` (39 tests):

| Mutation | Result |
| --- | --- |
| Viewer spaces listed | 3 failed |
| A forged value carries the old default | 2 failed |
| Name not escaped | 1 failed |
| Nothing preselected | 1 failed |
| `space` in the address preselects | 1 failed |
| No field does not carry | 5 failed |
| Held check removed | 1 failed |
| Unusable default passed on as `preselected` | none; same page, as no option has that id |
| First role check lowered to view | none; the writing statement still refuses |
| Name not cut | none (S-4) |

The changed sentence assertion is stricter than before. In the browser test, the `whoami` 200 check was replaced by a publish with the same token, which proves more; the result says no assertion was removed, which is not exact. The README matches the behaviour.

## What I ran

| Command | Result |
| --- | --- |
| `npm run check` | passed |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `npx vitest run --project workers` | 67 files, 1712 tests passed |
| `npx vitest run --project smoke` (alone) | 55 passed |
| `npx vitest run --config vitest.browser.config.ts allow` | 5 passed |

## Blocking findings
None.

## Suggestions
- S-1. When the replaced agent had a default the person can no longer publish to, say so by the control. Today it quietly becomes "Your own pages". If the person can publish in no space at all, no control is shown and the unusable default is still carried, so publishes refuse: the two cases differ.
- S-2. The Access screen still uses the old words (`workers/api/app/src/routes/access.tsx`, noted by the worker). Align them in a later task.
- S-3. Split the member paragraph into two or three short lines. It also does not say that the agent can comment on the person's own pages.
- S-4. The cut of a long space name has no test. Fine at this stage.
- S-5. If D1 fails while the default is read for the preselection, the whole Allow page answers 500, while a KV failure only hides the control. It could hide the control too.
- S-6. Two spaces with the same name cannot be told apart in the list (noted by the worker).

## Not verified
- Production, a real AI tool, a real phone, dark mode and a screen reader. I looked at the worker's phone screenshot only.
- KV list lag in production, and two requests racing a role change.
