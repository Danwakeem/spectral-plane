# T-0215 result

One row of `AGENTS.md` changed (the `app.ts`, `oauth.ts` row of the code map). The rule that anything showing a secret stays a server-rendered form post, with one named exception, is gone. In its place: a secret shown once may be shown on a server-rendered page or in the React app, answered once to a session-only `POST` (form token, `Origin` check, `no-store`), held in memory only, never in browser storage, an address or a log. No code changed.

Checked: `scripts/work-check lint` passes. Not changed: every other rule of `AGENTS.md`.
