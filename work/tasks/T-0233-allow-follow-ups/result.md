# T-0233 result

## What changed
- `workers/api/src/app.ts`: the replace note, the unusable-default line (with `space=personal` as a hidden field where there is no control), the shorter paragraph.
- `packages/core/src/capabilities.ts`: `allowSpaces` also answers `replaces` and `lostDefault`, and no longer fails when a read fails; `noSuchSpaceToAgent` for `publishArtifact` and `setMyDefaultSpace`.
- `workers/api/app/src/routes/access.tsx`: the sentence. `scripts/smoke`: the two expected lines. `workers/api/README.md`.

## The words
Allow page, before "It can never see your keys or your sign-in, or pages you cannot open." (same paragraph):
- **In any shared space:** "It publishes to your own pages and your spaces, and reads, comments on, changes and takes down pages, as your role allows."
- **In none:** "It publishes pages as you, and reads, comments on, changes and takes down pages where you can."

Against the founder's sketch: "It works with pages as you can:" is left out, because a person can also move pages and change who sees them, which an agent cannot; "as your role allows" stands at the end so that it covers publishing too (a Viewer's space is one of "your spaces"). "If you join a space later" is dropped: "as you" and "where you can" stay true after a join.

- **Reconnect:** "You already allow this agent. Allowing again replaces that connection: the old one stops working."
- **Old default unusable, with the choice:** "The old connection's default space can no longer be used, so new pages go to your own pages unless you choose a space."
- **Old default unusable, no choice:** "The old connection's default space can no longer be used, so new pages will go to your own pages."
- **Access:** "An agent you allow can publish, read, change and take down your own pages, and pages in the spaces you belong to as your role allows, until you revoke it or it goes unused for 30 days. Connecting the same agent again replaces its earlier connection. A revoked agent can keep working for up to about a minute."

## The unknown-space bytes
`{"error":{"code":"not_found","message":"no such space. For the person's own pages pass space \"personal\"; whoami lists the spaces."}}`
HTTP `404`; over MCP the same object. Only publish and set-default. A `space` that is not a string never reaches the MCP tools (their schema refuses it), as before. Every other route still says `no such space`.

## Changed assertions (the words or bytes changed)
- `allow.test.ts`: the two pinned paragraphs (no space; member).
- `default-space.test.ts`: the two places that pinned the old bytes of set and publish.
- `spaces-agents.test.ts`: the publish assertions use `UNKNOWN_PUBLISH_SPACE`; the list ones keep the old bytes.
- `scripts/smoke`: the two unknown-space lines (publish, set default).

## Choices and limits
- Each signed-in load of the Allow page now reads the account's grants (one KV list), also where there is nothing to choose.
- Where the spaces cannot be read, the page uses the member words.
- Without a `space` field (an old open page), a reconnect still carries, as T-0231.
- A grant from an Allow whose code was never used (10 minutes) also shows the replace note.
- Two spaces with the same name still look the same in the list (S-6, left as is).

## Verification
| Command | Result |
| --- | --- |
| `npm run check` | passed |
| `npm run lint:react` | passed |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 67 files, 1718 tests passed |
| `npx vitest run --project smoke` (alone) | 55 passed |
| `npx vitest run --config vitest.browser.config.ts allow access-account-react` | 25 passed |

Fails without the change: with `capabilities.ts` and `app.ts` restored to `HEAD` and the new tests kept, 20 of the 85 tests in `allow`, `default-space` and `spaces-agents` failed, among them every new one. No new browser test.

Screenshots (local stack, scale 2), in `/tmp/spectral-plane/T-0233/shots/`: `allow-reconnect-phone.png`, `allow-reconnect-desktop.png`, `access-desktop.png`. Made with a temporary browser test that was removed.

## Not verified
Production, a real AI tool, a real phone, dark mode, a screen reader, KV list lag (a grant made moments ago may not show the note). The unusable-default lines were not looked at in a browser. `scripts/smoke` against production.
