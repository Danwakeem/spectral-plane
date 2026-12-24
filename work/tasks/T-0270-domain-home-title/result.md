# T-0270 result

- `workers/view/src/site-home.ts`: the heading is "Spectral Plane"; the stored host name is a subtitle (`p.host`, small and muted, escaped as before); the tab title is `<domain> · Spectral Plane`.
- `workers/view/test/sites.test.mjs`: the one assertion on the old heading now reads the new heading, subtitle and tab title.
- `workers/view/README.md`: the route table says the same.

Checked: `npx vitest run --project view` in a clean clone with `npm ci`: 521 passed, exit 0. Nothing else changed: what is listed, the cards, the headers and policy, no script.

Made by the executive (a markup and style change at the founder's request).
