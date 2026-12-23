# T-0232 result

## What an allowed agent can do in spaces today
An agent is `user:<account>` with `via: "oauth"`: never a house or founder caller (`auth.ts`, the token branch of `authenticate`). Every page capability asks `roleOf` (`capabilities.ts`), so it reaches what the person's account reaches and no more. No boundary problem was found, so the stopping condition did not apply.

| The person on the page | The agent can | Code |
| --- | --- | --- |
| Contributor or Admin of a space | publish into it | `publishArtifact`, `spaceAccess(..., "edit")`, `spaceWriterSql` |
| Viewer of its space, or a view invite | list, read, read data, comment (also pages written by others) | `listArtifacts`, `readArtifact`, `readState`, `addComment` |
| Contributor of its space, or an edit invite | also revise, write data, resolve comments, add pictures | `reviseArtifact`, `setState`, `setCommentResolved`, `addImage` |
| Admin of its space, or the page's owner | also take down and put back, also on an archived page | `takeDownArtifact`, `putBackArtifact`, `actableState(..., "reach")` |

No agent tool invites, moves a page, changes visibility or makes a space. So the old words "It can never see ... other people's pages" were already false for pages shared by an invite, not only for spaces.

## The sentences (`reachWords` in `workers/api/src/app.ts`)
**Old:** "It can publish pages, and read, change and take down your pages. It can never see your keys, your sign-in or other people's pages."

**New, a member of any shared space (any role):** "It can publish to your own pages and to any space where you can publish, and read, change and take down your own pages. In your spaces, and on pages shared with you, it can read and comment, and change or take down pages where your role allows it. It can never see your keys or your sign-in, or pages you cannot open."

**New, in no shared space:** "It can publish pages, and read, change and take down your pages. It can read and comment on pages shared with you, and change those you may edit. If you join a space later, it can publish and work there as your role allows. It can never see your keys or your sign-in, or pages you cannot open."

Chosen for a person with no shared space: pages shared by invite are named (they exist without spaces), and one sentence about spaces joined later, because the Allow lasts and would cover them. No control is shown. A Viewer-only member gets the first wording and no control.

## The choice
- `GET /authorize`: `allowSpaces({accountId, clientId})` gives membership, the Contributor/Admin spaces and the preselected one. The account is the session's; only the client id comes from the request. One `<select name="space">` "New pages go to": `personal` and, in an `optgroup` "Shared spaces" (so a space named "Your own pages" cannot pass for the first option), each space by escaped name. The note: "The agent uses this when you name no space. You can change it on Access, and the agent can when you tell it."
- Preselected: the default the reconnect would carry (same rows and order as the carry, `agentDefaultSpaceOf`), if it is one of the choices; else "Your own pages".
- It travels only in the form post, with the form token, the handle and `Origin` checks as before.
- `POST /authorize`, after the grant: `setAllowedAgentDefaultSpace`. No field: carry as T-0231. A space where the person is Contributor or Admin now (`spaceAccess`, then `setDefaultSpace`, which checks again in the writing statement): set. Anything else, `personal` included: no default, nothing carried, the same answer.
- Deny, a bad form and a held session never reach it.
- If the grants cannot be read, or the Allow would be refused, no control is shown, so the default carries as before.
- With a control shown, each page load makes one more KV list.

Other changes: a `select` style in `app-style.ts`; `agentDefaultSpaceOf` on the store; no migration; `workers/api/README.md` (Allow page, default space, the "No scopes" line).

## Behaviour that differs from T-0231, as the contract asks
A default the person can no longer publish to used to be carried (publishes then refuse). With the control shown it now preselects "Your own pages", and pressing Allow leaves the agent with no default, so it publishes to their own pages.

## Tests
- `workers/api/test/allow.test.ts`: 8 new tests. Changed assertion: in "shows who asks ...", `toContain("never see your keys")` became the whole new no-space paragraph, plus no `<select`. The `decide` helper takes an optional `space`.
- `workers/view/browser-test/allow.test.mjs`: one existing test takes one more step (a space is chosen; the new token's publish lands in it). Its name changed and it gained assertions; none were removed.
- No smoke step.

Shown to fail without the change: with the six source files restored to `HEAD` and the new tests kept, 8 of 39 failed (7 new tests and the changed assertion). "Deny, a refused form and a held session set nothing" passes without the change, since nothing could be set before; with the held refusal mutated to `if (false)` it failed (200 for 403). The browser step failed (timeout on the missing control) with `app.ts` restored to `HEAD`.

## Commands and results
| Command | Result |
| --- | --- |
| `npm run check` | passed |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npm run lint:react` | passed |
| `npx vitest run --project workers` | 67 files, 1712 tests passed |
| `npx vitest run --project smoke` (alone) | 55 passed |
| `npx vitest run --config vitest.browser.config.ts allow` | 5 passed |

## Screenshots (local test stack, scale 2)
- `/tmp/spectral-plane/T-0232/shots/allow-phone.png` (390 wide)
- `/tmp/spectral-plane/T-0232/shots/allow-desktop.png` (1280 wide)

## Question for the founder
Should a person be able to limit which spaces one agent reaches (for example "this agent only in Household")? Today every allowed agent reaches everything the person does; the choice added here sets only where a page goes when no space is named.

## Suggestions (not done)
- The Access screen still says an allowed agent can "publish, read, change and take down your pages" (`workers/api/app/src/routes/access.tsx`), out of scope here.
- Two spaces with the same name look the same in the list.

## Not verified
- Nothing on production or with a real AI tool; the select was not tried on a real phone, in dark mode or with a screen reader.
- The preselection reads the grants from a KV list, which in production may not show a grant written moments ago. A reconnect that soon could preselect "Your own pages", and Allow would then drop the default. Local KV shows writes at once, so this was not reproduced.
- A default changed on Access or by the old connection while the Allow page is open is replaced by what the form says.
