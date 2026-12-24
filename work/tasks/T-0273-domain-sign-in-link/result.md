# T-0273 result

## What was built

- **The link.** A connected domain's home has **Sign in**, the app's outline button, at the right of the heading row from 40rem and under the domain's name on a narrower screen. Its address is `<APP_ORIGIN>/pages?domain=<stored host name>` (in production `https://app.speck.page/pages?domain=…`), `rel="noopener"`, same tab. `APP_ORIGIN` is the viewer's existing var; no `wrangler.jsonc` changed. The card styles in `site-home.ts` are now scoped to `li a`, so the link does not take them.
- **The capability.** `findMyDomainSpace` (`packages/core`): session only; `{space: <id>}` only for a shared space the caller belongs to that owns that live domain, otherwise `{space: null}`. It reads the caller's spaces before the domain, whatever the name. Route: `GET /_api/domain/space?domain=`. No key, `/v1` route or MCP tool.
- **The app.** The Pages loader replaces `/pages?domain=…` with `/pages?space=<id>` or `/pages` (a lookup that fails also goes to `/pages`).
- **Arriving signed in.** The click is cross-site, so the Strict session cookie is not sent. The existing hop (T-0123; `/pages` was already in `HOP_ADDRESSES`) covers it. The session and its cookie are unchanged.
- **Signed out.** Only `normalHost(domain)` is kept, as `domain=<name>` in the existing `__Host-authorize` cookie, with nothing looked up. `resumeTarget` accepts exactly `domain=<name already in stored form>` and builds `/pages?domain=<name>` on the app. It cannot name another host.
- A person's own (Personal) domain answers `null`: their Pages screen at `/pages` is that space.

## Acceptance criteria

1. `browser-test/domain-react.test.mjs` (one added step): from the viewer's own home answer at the domain's address, the click lands on `/pages?space=<id>` with the picker on that space, and Back returns to the domain. Only the link's origin is rewritten to the local app. A scratch run, not committed, also showed: the first request without the session cookie and the hop's with it; signed out, through the GitHub stand-in, to the same space; a stranger with the live, an unknown and a malformed name on `/pages` with identical screen text. Roles and the "no" cases byte for byte: `workers/api/test/app-domain-sign-in.test.ts`.
2. `workers/view/test/sites.test.mjs`: the home's only links are Sign in and the card; no owner id, page id or link id; the exact header set assertion is as before; no script.
3. `app-domain-sign-in.test.ts` and `allow.test.ts`: only a host name is kept; other text never becomes an address. Cookie attributes, form-token and `Origin` checks untouched.
4. In a clean clone with `npm ci` (the shared `node_modules` lacks a package and has an older wrangler): `npm run check` 0; `npm run lint:react` 0; `scripts/deploy-guard` 0; `--project workers` 0 (81 files, 2061 tests); `--project view` 0 (19 files, 521 tests); browser `domain-react` and `sites` 0.
5. `shots/home-phone-dark.png`, `shots/home-wide-dark.png` (untracked; made-up pages, placeholder pictures).

## Existing assertions changed

None. Added to: `sites.test.mjs` (the links), `allow.test.ts` (one test), `domain-react.test.mjs` (one step; its `homeStatus` now shares a helper that also returns the body).

## Not done

- No `scripts/smoke` step: production has no live domain to read a home from.
- The browser step adds a few seconds (under the 15 s that would need saying).
- Not tried in Safari or Firefox. A browser that sends no `Sec-Fetch-Site` gets no hop: a signed-in person arriving from the domain is treated as signed out and signs in again, as for other app links.
