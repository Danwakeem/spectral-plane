# T-0120 result

**Deliverable:** `docs/research/R-0020-sharing-visibility-organizations.md`. Docs only: no product code, test or governance file changed.

## What it recommends

- **Model:** a page keeps one owner, a person. It gains a visibility, public (every page today, stored as NULL) or restricted, and grants to a person or an organization, each view or edit. Organizations have owners and members only, hold no keys, and own no pages for now (V3).
- **Serving a restricted page:** only where we already know who you are: the app's page view (R-0019's sandboxed frame address, session-gated) and the agent's chat view. `speck.page` serves public pages only. A restricted page's `/a/`, `preview.jpg` and `/s/` give the unknown-link answer, through one SQL condition in the API's store; `workers/view` is untouched. A signed address on `speck.page` and a session on the viewer's origin are compared and not recommended.
- **Authorization:** one `roleOf` function in the core (§5.3), with every capability's answer for owner, editor, viewer, organization member, stranger and link holder (§5.4).
- **Inviting:** by an invite link, recorded as the founder's decision of 2026-12-16. Single-use (V4), 7 days, revocable, stored as a SHA-256, made by a plain form post shown once, accepted explicitly after sign-in. Never silent, and never a key.
- **Build tasks:** B1 private/public for your own pages; B2 share with a person by link; B3 collaborators' agents; B4 organizations.
- **Founder decisions:** V1 to V6, all recommended (a).

## What I tried

`prototype/proto.mjs` (run `node proto.mjs` in `work/tasks/T-0120-sharing-design/prototype/`; output in `run-output.txt`, the same text on two runs). It ran in Chromium 156.0.8078.4, headless, with the popup blocker on. One Node server stands for the app, the viewer and another site on `*.localhost`. It tried:

- (a) the app with the frame: a grantee sees the page, the frame is opaque, `/i/` loads with no cookie, a non-grantee and an unknown id get the same 404, and a cookieless bot gets `303 /`. Links out are refused in the frame. An app that opens a link at once on the frame's message also opened a tab when the frame posted with no click, so the design uses the app's own Open button.
- (b) a signed address: the page reads its token, and the copied address opens for another person.
- (c) a viewer cookie with `Lax` and with `Strict`: no cookie from opaque-origin requests; with `Lax` a hostile public page can navigate to your private page; with `Strict` a link from a chat does not work; `COOP` severs another site's window.

## What I could not verify

- Firefox and Safari.
- A headed browser's popup blocker for scenario a4.
- Real chat-app unfurlers.
- HTTPS on the real hosts.
- The R-0019 frame address is not built yet; B1 depends on it.
- The D1 rows read by `roleOf`'s join are estimated, not measured.

T-0119 is not on `main`, so it was not read.
