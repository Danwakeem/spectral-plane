---
id: R-0018
task: T-0104
title: The management app as a small React app with shadcn/ui, and one preview picture per page
author: architect
date: 2026-12-15
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-012, AP-017, AP-025]
---

# R-0018 The app in React with shadcn/ui, and a picture of every page

You asked on 2026-12-15 for the management app (`app.speck.page`) to become a small React app that uses shadcn/ui directly: a Pages card with a picture of the page at the top, the whole card opening the page, "Archive" instead of take-down, and a hamburger menu on phones. You then decided nine things the same day (§2). This study says what exists, how to build the rest, and what is still yours to decide.

**The answer in short.**

- **Build a static React app with Vite, React Router's loaders and actions, Tailwind 4 and shadcn/ui (Radix underneath), and serve it as Static Assets from the Worker we already have, `spectral-api`.** No new Worker, no new domain, no new product for the app itself. Static asset requests are free and unlimited on both plans. **[read: developers.cloudflare.com, Static Assets billing; inferred for the fit]**
- **The app gets script for the first time, under a strict policy:** script only from our own origin, no inline script, no `eval`, no `'unsafe-inline'` style. One thing needs care: Radix's scroll lock adds a `<style>` element. A per-response style nonce fixes it. **[tried: a prototype in Chromium; with `style-src 'self'` alone, two violations; with a nonce, none]**
- **Sign-in, the Allow screen, the join question, the sign-in callbacks and their error pages stay server-rendered with no script, under today's policy** (your decisions D7, D8). They share the React app's look through one built stylesheet.
- **The app talks to new session-only JSON routes on its own origin** (`/_api/…`), with the same three checks every form has today: the session cookie, the form token and the exact `Origin`. They call the same capabilities the forms call now. Nothing a key or an agent can do changes. **[inferred, §5]**
- **Every page gets a screenshot, taken once per published version, by Cloudflare Browser Run (formerly Browser Rendering), inside its free allowance.** The Free plan gives 10 minutes of browser time a day and refuses more with `429`; it does not bill. We cap ourselves well below that. **[read: developers.cloudflare.com/browser-rendering/limits and /pricing, 2026-12-15]** One fact I could not read: **which Workers plan the account is on.** On Workers Paid, use past 10 hours a month would bill $0.09 an hour; our cap stays under half of that. So the founder confirms the plan before the binding ships (§7.5, task B2).
- **The same screenshot is the page's link preview.** The viewer adds our `og:image` tag when it serves a page that has none of its own, and never otherwise (D4, D5). It is the first time the viewer adds anything to a page, so it is a third-boundary change, built and tested as its own task (B3).
- **Take-down stays exactly as it is; only the word changes to "Archive"** (D1). I recommend "Restore" for put-back.
- **Cost: $0**, if the plan check in §7.5 holds. **[inferred from the pages read, §4.4, §7.5]**

**Already decided by you on 2026-12-15** (§2): D1 Archive is a word only. D2 a screenshot if free. D3 never override an agent's own tag. D4 og:image from the screenshot. D5 the tag is added at serve time. D6 a taken-down page serves nothing. D7 one render, cropped by CSS. D8 sign-in and Allow stay server-rendered. D9 the join question too.

**Decisions still yours** (options and reasons in §14):

| | Decision | Options | Recommended |
| --- | --- | --- | --- |
| **A1** | Build tool | (a) Vite, a plain static build; (b) Cloudflare's Vite plugin building the Worker too; (c) esbuild alone | **(a)** |
| **A2** | How it is served | (a) Static Assets on `spectral-api`, under `/_app/`; (b) a new Worker `spectral-app`; (c) the bundle inside the Worker's code | **(a)** |
| **A3** | How data loads | (a) React Router loaders and actions; (b) TanStack Query | **(a)** |
| **A4** | Roll-out | (a) new pages at `/next/…` behind the flag `spectral-app-react`, old pages unchanged until you accept; (b) the flag swaps the same addresses; (c) a path only, no flag | **(a)** |
| **A5** | Making a key | (a) the button stays a plain form, answered by today's server-rendered "shown once" page; (b) React shows the key from a JSON answer | **(a)** |
| **A6** | The lint for FDN-027 | (a) ESLint with a fixed rule set and inline disables refused; (b) a Bash `grep` script | **(a)** |
| **A7** | The link preview card on X | (a) also add `twitter:card` = `summary_large_image` when the page has no `twitter:card`; (b) `og:image` only | **(a)** |
| **A8** | Words | (a) Archive, Restore, badge "Archived", your own take-down "Removed by Spectral Plane"; (b) Archive, Unarchive | **(a)** |
| **A9** | Archived pages in the list | (a) in the same list with a badge, as today; (b) tabs "Live" and "Archived" | **(a)** |

The reply you can type: **"A1 a. A2 a. A3 a. A4 a. A5 a. A6 a. A7 a. A8 a. A9 a."**

Code is cited at commit `106f715` (`origin/main` plus this task's contract). Outside facts are marked **[read: source]**, all read on 2026-12-15 (§15). Things I ran are **[tried]**; the prototype is in `work/tasks/T-0104-app-react-design/prototype/`. Conclusions are **[inferred]**. What I could not read or verify is in §16. This study proposes; the only decisions in it are the nine you made.

## 1. What exists

**In one line: a server-rendered app with no script, plain CSS that imitates shadcn, forms with three checks each, and Worker code deployed by `wrangler deploy` with no build step of our own.**

### 1.1 Every page and route of the app

All in `handleApp`, `workers/api/src/app.ts` lines 755 to 806, on the app's host only (`isAppHost`, `workers/api/src/host.ts`; `workers/api/src/index.ts` lines 18 to 34). **[read]**

| Route | What it is | Script today |
| --- | --- | --- |
| `GET /` | Home and sign-in (`home`, lines 176 to 187); signed in, it redirects to `/pages` | none |
| `GET /auth/<provider>`, `GET /auth/<provider>/callback` | Start and finish sign-in (`startSignIn`, `finishSignIn`, lines 455 to 492); the "Signed in" page with a meta refresh (`signedInPage`, 502 to 514) | none |
| `POST /auth/join` | The answer to "Is this your account?" (`joinQuestionPage` 517 to 535, `joinAnswer` 538 to 554) | none |
| `POST /auth/sign-out` | Sign out (`signOutRequest`, 556 to 567) | none |
| `GET /pages`, `POST /pages/take-down`, `POST /pages/put-back` | Your pages (`pages` 244 to 267, `pageRow` 203 to 232, `changePage` 394 to 408) | none |
| `GET /keys`, `POST /keys`, `POST /keys/revoke`, `POST /keys/agents/revoke` | Keys and agents (`keys` 326 to 350); the key shown once (`shownKey` 356 to 380) | none |
| `GET /account` and its forms | `account.ts`: ways to sign in, add and remove one, the matching switch, the notice, the profile name and picture (`account` 248 to 278; handlers 285 to 449) | none |
| `GET /account/picture/<id>` | Your own picture, to your session only (`pictureRequest`, `account.ts` 347 to 354) | none |
| `GET /authorize`, `POST /authorize` | The Allow page for an agent, behind `spectral-oauth-connectors` (`authorize` 627 to 680, `decide` 699 to 753) | none |
| `GET /app.css` | The one style sheet (`app-style.ts`) | none |

The OAuth endpoints (`/.well-known/…`, `/oauth/token`) and `/mcp` also answer on the app's host, but they are not pages (`oauth.ts` `isOauthPath`). **[read]**

### 1.2 Sessions, form token and Origin

- **The session** is the cookie `__Host-session`: `Secure`, `HttpOnly`, `Path=/`, `SameSite=Strict` (`app.ts` lines 52, 119 to 123). Its value is looked up on every request; nothing is cached, so a suspension ends it at once (`readSession`, `packages/core/src/capabilities.ts` lines 1886 to 1898). **[read]**
- **The form token** (`csrf`) is derived from the session's secret and written into every form as a hidden field. `readFormSession` (capabilities.ts 1903 to 1910) checks it in the core, so no adapter can forget it. **[read]**
- **The Origin check:** `formOf` (`app.ts` 386 to 392) refuses a post unless `Origin` is exactly `APP_ORIGIN`, the body is `application/x-www-form-urlencoded` and at most 2,048 bytes. A page on `speck.page`, the same site, is refused (line 558). **[read]**
- **`SAME_ORIGIN_POSTS`** (line 91): a meta tag that lowers the referrer policy on pages with forms, so that a form sends its exact origin instead of `null`. **[read]**
- **Separation of credentials:** the cookie routes never read `Authorization`, and `/v1` and `/mcp` never read a cookie (header comment, lines 5 and 6; tested in `workers/api/test/my-pages.test.ts`, "gives the session no access to /v1 or /mcp …"). **[read]**

### 1.3 The header set and policy

`SECURITY_HEADERS`, `app.ts` lines 75 to 80, on every answer of the app **[read]**:

```text
Content-Security-Policy: default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'
Cache-Control: no-store
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

The Allow page adds the OAuth library's `X-Frame-Options` (lines 677 and 678). The smoke checks this whole set on every app answer it fetches (`app_headers_are`, `scripts/smoke` lines 1531 to 1537). **[read]**

### 1.4 Icons and design tokens

- **Tokens:** shadcn's default neutral theme written as CSS custom properties in hex, light and dark by `prefers-color-scheme` (`workers/api/src/app-style.ts` lines 5 to 52). Two of our own: `--destructive-text` and `--field`. **[read]**
- **Rules** (`workers/api/DESIGN.md`, "Rules that do not bend"): no script, no inline style, no outside file; colour that means something comes from a closed set of classes; every value from a person or agent goes through `esc`. **[read]**
- **Icons:** Lucide 1.91.0, the shapes copied by hand into `icons.ts`; brand marks for GitHub and Google from the brands' own files. Every `<svg>` is from that closed set, checked by `test/app-design.test.ts`. **[read: `icons.ts` header; DESIGN.md "Icons and logos"]**

### 1.5 The Pages list today

- **Each card** shows the title, a badge (Shown, Taken down, or "Taken down by the person who runs the service"), Made, Updated, Versions, and the actions: **Open** (a link to `speck.page/a/<linkId>`, `rel="noreferrer"`) and **Take down** for a shown page; **Put back** for one the owner took down; nothing for one the founder took down (`pageRow`, `app.ts` 203 to 232). **[read]**
- **Data:** `listMyPages` (capabilities.ts 2449 to 2478), 50 a page, newest first, with a cursor. Each `MyPage` (2245 to 2259) has `artifactId`, `title`, `createdAt`, `updatedAt`, `versions`, `shown`, `openUrl` ("Not in any API answer"), `putBackId`, `takenDownByFounder`. The query is `listMine` in `workers/api/src/store.ts` 340 to 371. **[read]**
- **Actions:** `takeDownMyPage` and `putBackMyPage` (capabilities.ts 2481 to 2496) call the same `takeDownArtifact` and `putBackArtifact` that HTTP (`/v1/artifacts/<id>/take-down`, `http.ts` line 134) and MCP (`take_down_artifact`, `put_back_artifact`, `mcp.ts` lines 214 and 232) call. **[read]**
- **No picture of the page is shown.** The app's policy would allow its own images (`img-src 'self'`, added by T-0102), but no route serves one for a page. **[read]**

### 1.6 Preview pictures today

- **`addPreviewImage` is `addImage` under its first name** (capabilities.ts 1380 and 1467). It stores a PNG or JPEG in R2 and a row in `images` (`migrations/0004_images.sql`) with only the **SHA-256 of the image id**, and returns `https://speck.page/i/<imageId>`. **[read]**
- **The viewer serves it at `/i/<imageId>`** only while the page's link is live and the owner is not suspended (`workers/view/src/index.ts` lines 79 to 85 and 145; the rule in the core's `viewImage`). **[read]**
- **The viewer adds no `og:image`.** A page has one only if the agent wrote `<meta property="og:image" content="<imageUrl>">` itself, as the tool's words tell it to (`mcp.ts` lines 175 to 185: "For the link's preview, also name the same address in `<meta property="og:image" …>` (1200×630 previews well)"). **[read]**
- **"The platform injects nothing into artifacts"** is the stated rule behind FDN-028 (`packages/core/src/share-metadata.ts` lines 1 to 3). The viewer serves the stored bytes as they are (`workers/view/src/index.ts` lines 146 to 150). D5 changes this, for one tag. **[read]**
- **Since only the hash of an image id is stored, the API cannot rebuild an image's address**, so the app cannot simply show "the page's picture". **[read: `0004_images.sql`; inferred]**

### 1.7 Tests that cover the app

- **In workerd** (`workers/api/test/`): `my-pages`, `keys`, `my-keys`, `account-page`, `app-design`, `sign-in`, `google-sign-in`, `ask-before-joining`, `allow`, `oauth`, `profiles`, `profile-picture`, `takedown`, and others. `my-pages.test.ts` alone holds the Origin, form-token, cross-account, house-account, suspension and escaping rules for the Pages list (cases at lines 99 to 494). **[read]**
- **In Chromium** (`workers/view/browser-test/`): `my-pages`, `app-design` (grid, 390 px, 40 px buttons, a 200-character title), `keys`, `account`, `sign-in`, `google-sign-in`, `allow`, `agents`, `profiles`, `profile-picture-account`, `no-key-from-pages`, `old-address`. They run both Workers under `wrangler dev` (`browser-test/stack.mjs`). **[read]**
- **The smoke** checks the app without a key: home, `/pages`, `/keys`, `/account` without a session, refused posts, the picture route, sign-in's redirect (`scripts/smoke` lines 1543 to 1630). **[read]**

### 1.8 How the Worker is built and deployed

- **No build step of ours.** `wrangler deploy` bundles `workers/api/src/index.ts` itself (`deploy.yml`, step `deploy`). **[read]**
- **`scripts/deploy-guard`** holds `deploy.yml` to a canonical shape, step by step (`STEPS`, line 25). It refuses a `build` setting in any wrangler config (`check_wrangler_config`, lines 295 to 318), and allows Static Assets **only on the viewer**, in exactly one form (`check_assets_setting`, lines 563 to 575), with an allowlist of files on disk (`check_view_assets`, 578 to 603). **[read]**
- **The viewer already serves Static Assets**: `workers/view/wrangler.jsonc` has `"assets": {"directory": "assets", "binding": "ASSETS", "html_handling": "none", "run_worker_first": true}` for the `/_sdk/` files. So the pattern exists in this repository. **[read]**
- **Rollback:** `scripts/deploy-rollback` records each Worker's deployed version before the deploy and rolls back to it when the smoke fails. **[read]**
- **Install:** `npm ci --ignore-scripts` in both workflows. **[read]**

## 2. What you decided on 2026-12-15

These are recorded as decided. The study designs them; it does not reopen them.

| | Your words | What it means here |
| --- | --- | --- |
| **D1** | "Keep take-down as is, just change the word to Archive" | Take-down's behaviour, capability, HTTP route and MCP tool stay exactly as they are. Only the app's words change (§9). |
| **D2** | "Use a screenshot for the preview image if it's free" | The screenshot is the card's picture, on the condition of §7.5. |
| **D3** | "Never override a tag the agent wrote itself" | If the page has its own `og:image` or `twitter:image`, ours is never added and theirs is never changed (§8.2). |
| **D4** | "I feel like the OG tag should have the Preview image, no?" (with D5 to D7) | One picture per page serves both the card and the link preview (§8). |
| **D5** | "Add the tag when the page is served" | The stored html is never rewritten; the viewer adds our tag at serve time (§8.3). |
| **D6** | "A taken-down page should serve nothing, as today" | Take-down removes everything the viewer serves for the page, our screenshot and tag included (§8.5). |
| **D7** | "One render cropped for both sizes" | One screenshot at 1200×630; the card crops it with CSS (§7.3). |
| **D8** | "Keep sign-in and the Allow screen server-rendered" | They stay HTML with no script, under today's policy (§6). |
| **D9** | "Keep the join question server-rendered too" | Likewise. The sign-in callbacks and their error pages follow, as part of the same flow (§6). |

## 3. The shape of the React app

### 3.1 Where it lives

- **`workers/api/app/`**, a new npm workspace (`@spectral/app`) beside the Worker that serves it. Its `package.json` holds the React dependencies, so the Workers' own dependency lists do not grow. The root lockfile stays the only lockfile. **[inferred]**
- Layout:

  ```text
  workers/api/app/
    package.json, tsconfig.json, vite.config.ts, components.json, eslint.config.js
    index.html                 # the Vite entry; the Worker writes the real shell (§4.2)
    src/main.tsx               # router
    src/routes/pages.tsx, keys.tsx, account.tsx
    src/components/ui/…        # shadcn components, copied by its CLI
    src/lib/api.ts             # the only module that calls /_api/
    src/app.css, src/server.css
  workers/api/app-dist/        # the build output; ignored by git, built in CI
  ```
- **The package manager stays npm.** The repository uses npm workspaces and `npm ci` everywhere; nothing here needs another. shadcn's page shows `pnpm dlx`, and names npm as an alternative. **[read: ui.shadcn.com/docs/installation/vite]**

### 3.2 Build tool (A1)

| | Vite, plain static build | Cloudflare's Vite plugin | esbuild alone |
| --- | --- | --- | --- |
| What it builds | the browser bundle only; `wrangler deploy` still bundles the Worker as today | the Worker and the assets together, and writes its own deploy config | the bundle, but no CSS pipeline: Tailwind would need its CLI beside it |
| shadcn's documented path | **yes** ("Vite" install page) **[read]** | yes (it is Vite) | no |
| Fits `deploy-guard` | needs a `build` step and the API's asset setting (§4.5) | replaces how the Worker is built and which config is deployed; the guard's config checks and `deploy-rollback`'s `name=config` pairs would have to change | as the first |
| Dev server | `vite` with hot reload, pointed at `wrangler dev` for `/_api/` | one process | none |

**Recommended (a).** It changes the least: the Worker's build, the guard's config checks and the rollback stay as they are. The plugin is the better tool for a new project, not for this one. **[inferred]**

### 3.3 Dependencies, versions and supply chain

Current versions on npm, 2026-12-15 **[read: `npm view`]**: `vite` 8.4.4, `react` and `react-dom` 19.3.1, `tailwindcss` and `@tailwindcss/vite` 4.3.5, `radix-ui` 1.8.4, `react-router` 8.5.4, `@vitejs/plugin-react` 6.3.1, `shadcn` (the CLI) 4.24.1, `lucide-react` 1.92.0, `tw-animate-css` 1.5.0, `@cloudflare/vite-plugin` 2.0.3, `@tanstack/react-query` 5.108.7.

- **shadcn as intended:** `npx shadcn@latest init`, then `npx shadcn@latest add card dropdown-menu sheet button badge avatar separator`. The CLI copies each component's source into `src/components/ui/`; the CLI is run once by whoever adds a component and is **not** a dependency. **[read: ui.shadcn.com/docs/installation/vite]**
- **shadcn now targets Tailwind v4 and React 19**, colours in OKLCH, `tw-animate-css` instead of `tailwindcss-animate`, a `data-slot` on every primitive, no `forwardRef`. **[read: ui.shadcn.com/docs/tailwind-v4]**
- **What the components need at run time:** Radix primitives, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`. **[inferred: shadcn's components import these; the exact list depends on the components added]**
- **Size of the tree:** the prototype (React, React DOM, `radix-ui`, React Router, TanStack Query, `lucide-react`, the three class helpers; Vite, the React plugin, Tailwind and `tw-animate-css` for the build) installed **122 packages, 83 of them run-time**, 138 MB on disk. The umbrella package `radix-ui` brings every primitive (about 60 `@radix-ui/*` packages); importing the single primitives (`@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, …) instead would cut most of those. Today the root has 10 direct dev dependencies. **[tried]**
- **Exposure, and what limits it:**
  - every version pinned exactly, in the one lockfile; `npm ci --ignore-scripts` already refuses install scripts in both workflows **[read]**;
  - the browser bundle is served from our origin only: nothing loads from a CDN at run time **[inferred]**;
  - **the build runs code from these packages (Vite, its plugins, Tailwind) in the deploy job,** whose later steps hold the Cloudflare token. That is already true of `wrangler`, `vitest` and the rest. A suggestion, not a blocker at this stage: build the assets in a job without the `production` environment and pass them as an artifact. It needs `deploy-guard`'s canonical shape to allow a second job. **[inferred]**
- **Not React Router's framework mode or server rendering**: only its library ("data") mode in the browser. **[inferred]**

### 3.4 TypeScript

- `workers/api/app/tsconfig.json`: `"jsx": "react-jsx"`, `"lib": ["es2024", "dom", "dom.iterable"]`, `"moduleResolution": "bundler"`, `strict`, `noUncheckedIndexedAccess` (as the root), `"paths": {"@/*": ["./src/*"]}` for shadcn's imports. **[read: root `tsconfig.json`; shadcn's Vite page for the alias]**
- `npm run check` becomes `tsc -p tsconfig.json && tsc -p workers/api/app/tsconfig.json`. The root config stays without `dom`, so Worker code cannot use browser types by mistake. **[inferred]**
- The root uses TypeScript 7.0.2 (`package.json`). That it type-checks React 19's JSX types without trouble is **not tried** (the prototype used Vite's own transform, which does not type-check).

### 3.5 Routing and data loading without `useEffect` (A3)

- **One bundle, a client router**: React Router's `createBrowserRouter` with a `loader` and an `action` per route. FDN-027 names "the router" as an allowed way to load data. **[read: AGENTS.md, "Effects and timers"]**
- **One bundle, not one per page:** three or four screens; code-splitting would add chunks that can go missing after a rollback (§4.6). **[inferred]**
- **Why not TanStack Query (A3 b):** it would also work (`useSuspenseQuery`), but it adds a cache with its own rules and a dependency, for three screens whose data the router reloads after each action anyway. **[inferred]**
- **The data flow of the Pages screen:**

  ```text
  /next/pages  ->  loader: GET /_api/session and GET /_api/pages?before=…   (fetch, credentials same-origin)
               ->  <Pages> reads useLoaderData(): {session, pages, next}
  Archive      ->  <fetcher.Form method="post"> {intent: "archive", artifactId}
               ->  action: POST /_api/pages/take-down {csrf, artifactId}  (JSON)
               ->  the router revalidates the loader; the card shows "Archived"
  ```

  No component fetches; no effect runs. A `401` from any loader sends the browser to `/` (a real navigation, `window.location.assign("/")`), as the server-rendered pages redirect today. **[inferred]**
- **The form token** comes from `GET /_api/session` (§5.3), not from the HTML. **[inferred]**

### 3.6 Forms and mutations

- **Archive, Restore, Revoke a key, Revoke an agent, the matching switch, Dismiss, the profile name, the profile picture:** router actions that post JSON to `/_api/…` (§5.3).
- **Stay plain HTML forms inside the React screens,** posting to today's routes, because the answer is a page of its own, not data:
  - **Sign out** (`POST /auth/sign-out`): the answer clears the cookie and sends you home;
  - **Add a way** (`POST /account/add/<provider>`): its answer is a page that refreshes to the provider (`account.ts` 357 to 375);
  - **Make a key** (`POST /keys`), if A5 a: its answer is the server-rendered page that shows the key once (`shownKey`).

  `form-action 'self'` already allows these. **[read: `app.ts` 76; inferred]**

## 4. How it is served, and what it costs

### 4.1 Static Assets on the Worker we have (A2)

```jsonc
// workers/api/wrangler.jsonc, added
"assets": { "directory": "app-dist", "binding": "ASSETS", "html_handling": "none", "run_worker_first": true }
```

- **`run_worker_first: true`**, as on the viewer: every request reaches our Worker first. It serves `env.ASSETS.fetch(…)` only for `/_app/assets/…` **on the app's host**, and adds the header set (§5.2). On `spectral-api`'s other host, and for `/v1`, `/mcp`, `/healthz`, nothing changes. **[read: `workers/view/wrangler.jsonc`; developers.cloudflare.com/workers/static-assets/binding/; inferred for our use]**
- **Why not a new Worker (A2 b):** it would be a new cloud resource, need its own custom domain or route on `app.speck.page` (an `infra/` change), and a service binding back to the API for sessions. **[inferred]**
- **Why not inside the Worker's code (A2 c):** the bundle (about 411 KB, §4.4) would count against the Worker's size limit, and every asset request would run our code anyway, with no gain. **[inferred]**

### 4.2 The shell, asset names and caching

- **Vite builds** `app-dist/assets/index-<hash>.js` and `app-dist/assets/style-<hash>.css` (and `server-<hash>.css`, §6.3), with `base: "/_app/"` and a manifest (`build.manifest: true`). **[tried: the hashed names and `base`; inferred: the manifest]**
- **The Worker writes the HTML shell**, not the asset server: the shell carries a fresh style nonce (§5.1), and only the Worker can decide the flag and the session. It reads the hashed names from Vite's manifest, imported as JSON when `wrangler` bundles the Worker (the build runs first). **[inferred]**
- **Headers:**
  - shell (`/next/*`, later `/pages` etc.): the app's set, `Cache-Control: no-store`;
  - `/_app/assets/*`: `Cache-Control: public, max-age=31536000, immutable` (the name changes with the content), `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Content-Security-Policy: default-src 'none'`.
- **`html_handling: "none"`, no `not_found_handling`:** an unknown `/_app/…` name answers our ordinary "Not found" page. **[inferred]**

### 4.3 What it costs

- **Static asset requests are free and unlimited on both plans; storing assets costs nothing.** With `run_worker_first`, those requests invoke the Worker and count as Worker requests; on the Free plan, over the daily limit they get `429` instead of the asset. **[read: developers.cloudflare.com/workers/static-assets/billing-and-limitations/, last updated 2026-11-12]**
- **Our numbers:** one person, a few page loads a day, each one shell plus two assets plus two or three `/_api/` calls: well under the Free plan's 100,000 Worker requests a day. **[read: developers.cloudflare.com/workers/platform/limits/; inferred for our use]**
- **Limits:** 20,000 asset files per version on Free, 25 MiB a file. We have three or four files. **[read: same]**
- **No new product, no new resource, $0 for the app.** Browser Run is the one new product, for D2; its cost is §7.5.

### 4.4 Bundle size (tried)

The prototype (a Pages card with a picture, a link, an actions menu, a Sheet, Lucide icons, React Router, built by Vite 8.4.4) **[tried]**:

| File | Bytes | gzip -9 |
| --- | --- | --- |
| `index-<hash>.js` | 410,900 | 131,370 |
| `style-<hash>.css` | 11,310 | 3,090 |

Built in under a second. TanStack Query was installed but unused, so tree-shaken. The real app will be somewhat larger; around 150 KB gzipped is a fair expectation **[inferred]**. It is loaded once and then cached for a year.

### 4.5 What `deploy.yml` and the guard must learn

- **`deploy.yml`:** a new step `build`, after `install` and before `record`, with no secrets:

  ```yaml
      - id: build
        if: steps.fresh.outputs.fresh == 'true'
        timeout-minutes: 3
        run: npm run build:app
  ```

  and `STEPS` in `deploy-guard` gains `build` in that place. **[inferred]**
- **`package.json`:** `"build:app": "vite build --config workers/api/app/vite.config.ts"`. `deploy-guard`'s rule on scripts (no deploy, migrate, secret, …; lines 383 to 400) allows it. **[read; inferred]**
- **`deploy-guard`, the assets rule:** `check_assets_setting` today allows assets only on the viewer. It learns a second exact setting for `workers/api/wrangler.jsonc`, `{"directory":"app-dist","binding":"ASSETS","html_handling":"none","run_worker_first":true}`, and a check that `app-dist/` is ignored by git and not committed (it is built fresh in CI). The viewer's rules do not change. **[read: lines 563 to 575; inferred]**
- **`work-check.yml`:** `npm run build:app` before `npm run check`, so the browser tests have the assets; the lint for FDN-027 (§12.1).
- **`wrangler dev`** for the browser tests serves `app-dist` as assets once it exists. **[inferred]**

### 4.6 Rollback: assets and code together

- **"A Worker version includes your code, configuration, and static assets."** A rollback to the recorded version brings back that version's assets. So `deploy-rollback` needs no change. **[read: developers.cloudflare.com/workers/versions-and-deployments/version-skew/]**
- **The one gap:** a tab opened on the new version may ask for a file the old version does not have. "Uploading a file does not add it to other versions' manifests." **[read: same]** With one bundle loaded at start and no lazy chunks, a tab already open has everything it needs; the next load gets the old shell, which names the old files. A shell is `no-store`, so it never names files the serving version lacks. **[inferred]**
- **The smoke** gains: the shell at `/next/pages` without a session redirects to `/` with the app's header set; the shell's script and style addresses answer `200` with the asset headers; `/_api/pages` without a session answers `401` JSON with no cookie set (§12.4). A failure rolls back both Workers, as today.

## 5. Security: nothing gets weaker

### 5.1 The policies, route by route

**Server-rendered pages: unchanged.** Every route of §1.1 that stays HTML keeps exactly today's set (§1.3):

```text
default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'
```

These are: `GET /`, `GET /auth/<provider>`, `GET /auth/<provider>/callback` and every page it answers ("Signed in", the join question, "This question is closed", the hop page), `POST /auth/join`, `POST /auth/sign-out`, `GET` and `POST /authorize`, `POST /keys` (the key shown once, A5 a), `POST /account/add/<provider>` and its "One moment" page, the "Refused", "Not found", "Sign-in is not set up" and "Something went wrong" pages, and, until the cut-over (task B5), today's `/pages`, `/keys` and `/account`.

**The React shell only** (`/next/*`, and after B5 `/pages`, `/keys`, `/account`, `/comments`):

```text
default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<fresh per answer>'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'
```

- **Script:** files from our own origin only. No `'unsafe-inline'`, no `'unsafe-eval'`, no `'strict-dynamic'`. The production bundle has no `eval(` or `new Function` **[tried: searched the built file]**, and Vite's built shell has only `<script type="module" src="…">` **[tried]**.
- **Style:** our own files, plus `<style>` elements that carry the nonce. Why the nonce:
  - **React's `style={…}` props and Radix's positioning** set styles through the DOM's style property, which `style-src` does not block. **[tried: the Sheet set `pointer-events: none` on `<body>` and the menu positioned itself, with no violation]**
  - **Radix's scroll lock** (through `react-remove-scroll-bar` and `react-style-singleton`) adds a `<style>` element when a Sheet or a modal menu opens. Under `style-src 'self'` Chromium blocked it twice. **[tried]**
  - **`react-style-singleton` reads a nonce from `get-nonce`.** The shell carries `<meta name="style-nonce" content="…">`; `main.tsx` calls `setNonce` with it before anything renders. With `'nonce-…'` in `style-src`, the same flows had **no violation**. **[tried]**
  - **What a nonce opens:** only `<style>` elements carrying that value, in that one answer. Nothing can be injected into the shell (it holds no data, §5.4), and script is not nonce-based, so a style nonce cannot be turned into script. **[inferred]**
- **Images:** our own origin only: the screenshot route and your picture (§7, R-0017). **[inferred]**
- **`connect-src 'self'`:** the app may call only `/_api/…` on its own origin. **[inferred]**
- **Not proposed now:** Trusted Types (`require-trusted-types-for 'script'`). React writes no HTML from strings in our code, but whether React Router and Radix work under it is untried. A later hardening, not needed at this stage.

### 5.2 The rest of the header set

- Every answer, HTML, JSON or asset: `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, as today. **[read]**
- Shell and JSON: `Cache-Control: no-store`. Assets: `immutable` (§4.2).
- The shell has no form-bearing HTML of its own, so it does not need `SAME_ORIGIN_POSTS`: `fetch` sends the exact `Origin` on a `POST` whatever the referrer policy. The plain forms inside the React screens (Sign out, Add a way, Make a key) do need the exact `Origin`, so the shell carries `<meta name="referrer" content="same-origin">` as the form pages do today. **[read: `app.ts` 88 to 91; inferred]**
- JSON answers also carry `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. **[inferred]**

### 5.3 The API the React app calls

**Session-cookie JSON routes on the app's own origin, under `/_api/`, answered on the app's host only. Never the publish-key API.**

| Route | Calls (unchanged capability) |
| --- | --- |
| `GET /_api/session` | `readSession`: `{name, displayName, picture, csrf, flags}` |
| `GET /_api/pages?before=` | `listMyPages`, plus `hasPicture` per page (§7.4) |
| `GET /_api/pages/<artifactId>/picture` | the page's screenshot, to the owner's session only (§7.4) |
| `POST /_api/pages/take-down`, `/_api/pages/put-back` | `takeDownMyPage`, `putBackMyPage` |
| `GET /_api/keys`; `POST /_api/keys/revoke`, `/_api/keys/agents/revoke` | `listMyKeys`, `listMyAgents`, `revokeMyKey`, `revokeMyAgent` |
| `GET /_api/account`; `POST /_api/account/remove`, `/matching`, `/dismiss`, `/profile/name`, `/profile/picture/from/<p>`, `/profile/picture/remove` | `listMyWays`, `removeWay`, `setMatching`, `dismissWayNotice`, `setDisplayName`, `setPictureFromProvider`, `removePicture` |

**Rules for every `/_api/` route** (one function, `jsonOf`, beside `formOf`):

1. **The session cookie**, exactly one (`cookieOf`). The route never reads `Authorization`; a request that carries one is refused. **[inferred: as `my-pages.test.ts`'s "refuses a form that carries the person's key as a bearer"]**
2. **`POST` only for changes**, with `Origin` exactly `APP_ORIGIN` (as `formOf`), `Content-Type: application/json` exactly, a body of at most 2,048 bytes, parsed by the strict parser `http.ts` already uses (`strict-json.ts`).
3. **The form token** in the body (`csrf`), checked by the core as today (`readFormSession`, or the capability's own `personOf`). **[read]**
4. **`Sec-Fetch-Site`**, when sent, must be `same-origin`. A browser that sends none still meets rules 1 to 3. **[inferred]**
5. **No CORS headers, ever.** A cross-origin `POST` with `application/json` needs a preflight, which never succeeds; a cross-origin `GET` cannot read the answer. **[inferred: the fetch standard's rules, not re-read today]**
6. **Answers are JSON with fixed `error.code` words**, never the request's text. Nothing is logged (as `app.ts` lines 5 to 7).

**Nothing a key or grant can call grows.** `/_api/` exists only on the app's host and only for a session. `/v1` and `/mcp` do not change and still never read a cookie. The session-only rules of R-0017 §7 (profile, keys, ways to sign in, Allow) stay in the core, where "session only" is decided by `principal.via` being undefined; a new adapter cannot widen them. **[read: R-0017 §7; capabilities.ts `personOf`; inferred]**

**`openUrl` stays out of every API answer but the owner's own list**, as `MyPage` says ("Not in any API answer"). `/_api/pages` is that list, to that session. `my-pages.test.ts`'s rule "never returns it in /v1, /mcp, …" must hold unchanged. **[read]**

### 5.4 Untrusted text: where it is drawn

- **Page titles, display names, key names, agent names, provider names, way labels:** drawn by React as text children (`{page.title}`), which React escapes. In the prototype a title `<img src=x onerror=alert(1)> "Q3 plan"` showed as that text. **[tried]**
- **Never:** `dangerouslySetInnerHTML`; a value as a `href` other than the viewer link the core built (`openUrl`); a value as a class name or style. The lint refuses `dangerouslySetInnerHTML` outside `src/components/ui/` (§12.1).
- **The shell holds no data at all**, only the nonce and the hashed file names. Data arrives as JSON and is drawn by React. **[inferred]**
- **The Sheet's and menu's labels** ("Actions for {title}") are text props, escaped the same way. **[tried]**
- **The server-rendered screens** keep `esc` (`app.ts` line 73). **[read]**

### 5.5 What the script-less pages protected, and how each stays protected

| Protected today by having no script | How it stays |
| --- | --- |
| An injected `<script>` cannot run | Script only from our own files; no inline script, no eval (§5.1) |
| Sign-in, the callbacks and the join question cannot be changed by our own code going wrong | They stay server-rendered under today's policy (D8, D9) |
| The Allow screen shows exactly what the library checked, and its form posts the handle | Unchanged (D8) |
| No data leaves the page | `connect-src 'self'`, `img-src 'self'`, `form-action 'self'`, no CORS |
| No framing | `frame-ancestors 'none'` everywhere, as today |
| A key is shown once and never kept | A5 a: the same server-rendered page, the same `no-store` |

### 5.6 The three boundaries

- **Publish keys:** unchanged. No key is ever in a JSON answer, a cookie, the shell or the router's data (A5 a). Revoking goes through the same `revokeMyKey` with the same checks. **[inferred]**
- **Take-down:** unchanged in behaviour (D1). The new route calls `takeDownMyPage`, which calls `takeDownArtifact`; the same refusals (`not_found`, `conflict`, `taken_down_by_founder`) map to the same words. Every take-down test in `my-pages.test.ts` gets a JSON twin. **[read; inferred]**
- **What the public viewer serves:** unchanged by the app. **Changed by D4 and D5**, by one tag and one picture address, in its own task (B3, §8), with D6's rule.

## 6. Server rendering, screen by screen

| Screen | Stays server-rendered | Why |
| --- | --- | --- |
| Home and sign-in | **yes (D8)** | security-critical; works with no script |
| Sign-in callbacks, "Signed in", "One moment" (hop), sign-in errors | **yes (follows D9)** | part of the same flow; they set and spend cookies and must work in any browser |
| Join question and its answer | **yes (D9)** | it joins accounts |
| Allow and its answers | **yes (D8)** | it grants an agent access |
| The key shown once | **yes, if A5 a** | a publish key, one boundary; the page exists and is tested |
| Refused, Not found, Something went wrong | **yes** | they answer form posts and unknown routes |
| Pages, Keys and agents, Account, (later) Comments | **React** | the screens you asked to restyle |

### 6.1 One look for both

- **One Tailwind source of truth.** `src/app.css` holds the shadcn theme (§11.1). A second entry, `src/server.css`, imports the same theme and uses Tailwind's `@source` to scan the server templates (`workers/api/src/app.ts`, `account.ts`), so the utility classes they use are built. **[inferred: Tailwind 4 has `@source`; not tried here]**
- **The server pages link the built `server-<hash>.css`** by its name from the manifest, instead of `/app.css`. `app-style.ts` is deleted at the cut-over. Their markup moves from our class names (`.card`, `.badge`) to shadcn's classes, by hand, without script. **[inferred]**
- **A smaller first step** (task B1): keep `/app.css` for the server pages and only change its token values to the new theme's. **[inferred]**

## 7. The Pages card

### 7.1 What it looks like

A shadcn **Card**: the screenshot at the top, then the title, a badge, "Updated 3 Dec 2026 · 4 versions", and an actions button (`…`) at the bottom right. One column on a phone, two or three on a wide screen, as today.

### 7.2 One link, one menu, keyboard and screen reader

- **The whole card opens the page in a new tab**, by a "stretched link": the title is the only `<a href="{openUrl}" target="_blank" rel="noopener noreferrer">`, and a CSS `::after` on it covers the card. The card itself is not a link, so the menu is not inside an `<a>`. `noreferrer` as today; `noopener` as asked (implied by `noreferrer`, kept explicit). **[tried: the pattern in the prototype; inferred: the rules]**
- **The actions button** sits above the stretched area (`relative z-10`) and opens a shadcn **DropdownMenu**: "Archive", or "Restore". A click or key on it never reaches the link. **[tried: the menu opened from the button without opening the link]**
- **Keyboard:** Tab reaches the title link ("{title}, link, opens in a new tab", from a visually hidden "(opens in a new tab)"), then "Actions for {title}" (a button). Enter on the link opens the page; Enter or Space on the button opens the menu; arrows move in it; Escape closes it and returns focus to the button (Radix's behaviour). **[inferred: Radix's documented behaviour, not re-read today]**
- **No link** for an archived page, or a page whose link was not kept (today's note, `app.ts` line 225): the title is plain text and the card is not clickable.
- **The picture** is `alt=""`: the title next to it names the page. **[inferred]**

### 7.3 One render, cropped by CSS (D7)

- **The render:** a viewport of **1200 × 630** CSS pixels, `deviceScaleFactor` 1, not full-page, JPEG. 1200×630 is the size our own tool words give for previews (`mcp.ts` line 183). **[read]**
- **The card shows the same file** in a box of the same shape, `aspect-ratio: 1200 / 630`, with `object-fit: cover; object-position: top`. At this shape the crop removes nothing; if the card's shape changes later, the crop takes the sides first and keeps the top. **[inferred]**
- **What a tall page loses:** everything below the first 630 pixels at 1200 wide. The card and the link preview show the page's top only: its header, title and first section. A page designed for phones is shown as a desktop browser draws it. **[inferred]**

### 7.4 Where the picture comes from, and what shows until it exists

**Recommended order (D2, with the fallbacks you asked for):**

1. **Our screenshot** of the current version, when it exists.
2. **Else, the agent's own preview picture**, when the page names one of its own images in `og:image`. At publish, the same parse that decides the tag (§8.2) records the image's id hash if the address is `https://speck.page/i/<id>` and that image belongs to this page. **[inferred]**
3. **Else, a placeholder:** a soft gradient from a closed set of six, chosen in code by a hash of the artifact id (as the initials marks, R-0017 §2.5), with the page's first letter as escaped text. Never generated SVG, never colour from data. **[inferred]**

**Where the card's picture is served:** `GET /_api/pages/<artifactId>/picture` on the app, to the owner's session only, from R2, with `Cache-Control: private, max-age=86400` and a version in the address (`?v=<version>`). The app's `img-src 'self'` covers it. The card does not load `speck.page/i/…` or `speck.page/a/…/preview.jpg`: that would need `img-src https://speck.page` in the app, and would fail for an archived page. **[inferred]**

### 7.5 The screenshot: cost, limits and safety

**What Cloudflare's pages say** (Browser Run, called Browser Rendering until April 2026) **[read: developers.cloudflare.com/browser-rendering/pricing/ (modified 2026-11-20), /browser-rendering/limits/, /browser-rendering/workers-bindings/ (modified 2026-10-15), /browser-run/quick-actions/screenshot-endpoint/ (modified 2026-12-15), changelog 2026-05-28; all read 2026-12-15]**:

| | Workers Free | Workers Paid |
| --- | --- | --- |
| Browser time | **10 minutes a day** | 10 hours a month included, then **$0.09 an hour** |
| Concurrent browsers (sessions only) | 3 | 10 included, then $2.00 each |
| Quick Actions (a screenshot is one) | one request every 10 seconds | (not read) |
| Over the daily limit | **`429`, "Browser time limit exceeded for today", blocked until the next UTC day** | billed |
| Availability | "Available on Free and Paid plans" | same |

- **Hours are rounded:** 1,800 seconds or more of a month rounds up to an hour; 1,799 or less rounds down. A Quick Action that fails with `waitForTimeout` is not charged. Quick Actions are billed for browser time only, not for concurrent browsers. **[read: pricing]**
- **From a Worker:** a `browser` binding and `env.BROWSER.quickAction("screenshot", {url, viewport, …})`; no API token; compatibility date `2026-03-24` or later (ours is `2026-11-01`). The pages name no step to enable the product and no permission for the deploy token. **[read: workers-bindings; changelog 2026-05-28]**
- **The `X-Browser-Ms-Used` header** is returned in all Quick Actions responses. **[read: pricing]**

**Is it free at our scale? Yes on the Free plan, by Cloudflare's own refusal; yes on Paid, by our cap.**

- **On Free:** over 10 minutes a day is refused, not billed. The pages do not say in so many words that a Free account "is never charged", so this rests on the stated `429` and on no overage rate for Free. **[read; inferred]**
- **On Paid:** our own cap (below) keeps us at most at 6 minutes a day, about 3 hours a month, inside the 10 included. **[inferred]**
- **Which plan the account is on, I could not read** (§16). R-0001 priced production on Paid; `infra/MANUAL.md` records Images on its Free plan but not the Workers plan. **So the founder confirms the plan before task B2 merges,** as for Images (`infra/MANUAL.md`, "Founder's check"). If it is Paid, the cap is what keeps it at $0, and B2's tests must show the cap holds.

**Staying inside it, by design:**

- **When:** once per published version, never per view. After a publish or a revise succeeds, the API Worker asks for one screenshot in `ctx.waitUntil`. Only the newest version is shot; a version replaced before its turn is skipped. **[inferred]**
- **Our cap, counted in D1:** at most **40 screenshots a day** for the service and **10 for one account**, and at most **360,000 ms** (6 minutes) of reported browser time a day, from `X-Browser-Ms-Used` (or 15,000 ms counted per call if the header is absent). Past either, no call is made that day. **[inferred]**
- **Catch-up without timers:** the nightly cron that already runs (`wrangler.jsonc` `triggers`, `17 3 * * *`) shoots current versions that have no screenshot yet, within what is left of the day's cap. FDN-027's timer rule is about waiting in product code; a scheduled job is not a timer. **[read: `index.ts` `scheduled`; inferred]**
- **Where it is stored:** the existing R2 bucket, `screenshots/<artifactId>/<version>.jpg`; the previous version's file is deleted when the new one is stored. Two add-only columns on `versions`: `screenshot_key` and `preview_slot` (§8.3). Not in `images`, so it does not count against a page's 30 pictures. **[inferred]**
- **What shows until then, or when the allowance is used up:** the agent's own picture, else the placeholder (§7.4). Nothing waits on the screenshot.

**Safety of rendering an untrusted page:**

- **It loads the public address, `https://speck.page/a/<linkId>`**, as any visitor would, so the viewer's own policy applies: `sandbox allow-scripts`, no request to any other site, `connect-src` only `/s/`, `frame-ancestors 'none'` (`workers/view/src/header-constants.ts` lines 11 to 27). Rendering from `html` instead would drop that policy, so we never do. **[read; inferred]**
- **No cookies, headers or credentials of ours** are passed (`cookies`, `setExtraHTTPHeaders`, `authenticate` are never set). The browser runs on Cloudflare, not inside our Worker. **[read: the endpoint's options; inferred]**
- **A deadline:** `gotoOptions: {waitUntil: "networkidle2", timeout: 10000}`. A page that never settles costs at most that, and our cap counts it. **[read: the options exist; inferred: the values]** (The page's prose says 4,500 ms in one place and its example 45,000; I did not settle which is the limit, §16.)
- **What it can show:** only what the page shows anyone with its link. A deceptive page makes a deceptive picture of itself, which is no more public than the page. **[inferred]**
- **What it touches:** a page that uses shared state (`/s/`) reads it as any visitor; screenshots never write. **[inferred]**
- **Local development and tests:** the binding is replaced by a stand-in that returns a fixed JPEG; no test calls Browser Run. **[inferred]**

## 8. One picture for the card and the link preview

### 8.1 What changes in what the viewer serves

- **Today** the viewer serves a page's stored bytes and nothing else, and adds no `og:image` (§1.6). **[read]**
- **After D4 and D5** it serves, for a page that has no preview tag of its own and has a screenshot:
  - the page's bytes with **our tags added at one fixed place**, and
  - **one new address**, `https://speck.page/a/<linkId>/preview.jpg`.
- **This is a third-boundary change.** It is its own task (B3), `risk: boundary`, after the screenshot exists in the app (B2).

### 8.2 "Already has one" (D3)

- **Decided once, at publish and revise, never at serve time,** by a real HTML parse: the same `HTMLRewriter` pass that already checks share metadata (`share-metadata.ts`, `present`), which "never reads tags in comments or in the text of scripts, styles and other raw-text elements" (lines 5 and 6). **[read]**
- **It counts as the page's own** if any `<meta>` element anywhere in the page has a `property` or `name` attribute that, trimmed and lower-cased, is `og:image`, `og:image:url`, `og:image:secure_url`, `twitter:image` or `twitter:image:src`. **Whatever its content**: empty, malformed, not ours, or several of them. Theirs is never changed, and ours is never added beside it. **[inferred]**
- **A tag inside a comment, a script or a style** is not a tag (the parser does not see it; preview crawlers do not either). **[read: share-metadata.ts; inferred for crawlers]**
- **If the parse fails, or the page has no explicit `<head>` start tag,** we record "add nothing": the page is served exactly as stored, as today. **[inferred]**
- **`twitter:card`** is recorded separately: if the page has its own, we never add one (A7).

### 8.3 Serve time (D5)

- **Stored per version:** `versions.preview_slot` (`0` add nothing; `1` add `og:image`; `2` add `og:image` and `twitter:card`), set at publish; and `versions.screenshot_key`, set when the screenshot is stored. The viewer's existing call `resolve(linkId)` (`workers/api/src/view.ts`) already reads that version to find the html; it returns the two values beside the bytes. **No extra storage read and no parse to decide.** **[read: view.ts; inferred]**
- **The viewer adds the tags only if `preview_slot` is 1 or 2 and `screenshot_key` is set.** Otherwise it streams the stored bytes as today.
- **What is added, exactly** (the only variable parts: the link id from the request path, already matched as a link id by `resolve`, and the version, an integer):

  ```html
  <meta property="og:image" content="https://speck.page/a/LINKID/preview.jpg?v=7"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
  ```

  (the last tag only for slot 2). It is fixed text built in code; nothing from the page goes into it. **[inferred]**
- **Where:** immediately after the page's first `<head …>` start tag, by `HTMLRewriter`'s `prepend` on the first `head` element, as `html`. That is the one serve-time pass, and only for pages with a slot. **[inferred]**
- **Everything else is the stored bytes.** The viewer test proves it: served bytes, with the one added string removed, equal the stored bytes; a page with slot 0 is byte for byte as stored. Whether `HTMLRewriter` passes every untouched byte through unchanged (for example odd encodings or a byte-order mark) is **not tried**; the test decides, and a page it would change gets slot 0. **[inferred]**
- **CPU:** a streaming pass that stops changing after the first `<head>`. The viewer's own tests measure nothing of CPU today; a page is at most 1 MB (`MAX_HTML_BYTES`, capabilities.ts line 12). **[read; inferred]**
- **FDN-028's rule** "the platform injects nothing into artifacts" (share-metadata.ts line 2) gets one exception: this tag, by your decision. The comment and README change with B3.

### 8.4 The picture's address

- **`GET https://speck.page/a/<linkId>/preview.jpg`:** the current version's screenshot. It answers only when `/a/<linkId>` answers (a live link, an owner who is not suspended), through a new RPC `resolvePreview(linkId)` with the same rule as `resolve`. **[inferred]**
- **Under `/a/`, so `robots.txt` already allows it** for the preview bots and no others (`workers/view/src/index.ts` lines 60 to 73: `Allow: /a/`). **[read]**
- **Headers:** the viewer's fixed set, as for `/i/` (`no-store, no-transform`, `nosniff`, `noindex`), and `Content-Type: image/jpeg`. **[read: `picture` and `SECURITY_HEADERS`]**
- **`?v=<version>`** is ignored by the server. It changes with each version, so link previews that cache by address show the new picture. **[inferred: crawlers' caching is not read]**
- **No new secret:** the address is built from the link id the person already holds. No image id needs to be stored in clear.

### 8.5 A taken-down page serves nothing (D6)

- **On take-down,** `resolve` already answers null, so `/a/<linkId>` answers the plain "Not found", and the tag is never served. `resolvePreview` uses the same rule, so `/a/<linkId>/preview.jpg` answers the same "Not found", exactly as `/i/<imageId>` does today. **[read: view.ts, index.ts; inferred]**
- **Nothing is deleted** by take-down: the screenshot stays in R2, unserved, as the page's html and pictures do today. **[inferred]**
- **Put-back** makes the link live again: the page, its tag and its screenshot answer again, for the same version. No new screenshot is taken. **[inferred]**
- **The owner still sees the picture in the app** (§7.4), on the app's own session-only route. That is not the public viewer.
- **B3 must test it:** after a take-down, `/a/<linkId>`, `/a/<linkId>/preview.jpg` and the page's `/i/…` all answer the unknown-link answer; after put-back they answer again; a founder's take-down likewise. The smoke adds the take-down half (§12.4).

## 9. "Archive" for take-down (D1)

- **What take-down does today:** the page's link answers as an unknown link; the take-down gets a number; nothing is deleted (`takeDownArtifact`, capabilities.ts 722 to 738). **Put-back** undoes exactly the latest take-down by its number; a founder's take-down only the founder undoes (746 to 775). **[read]**
- **Decided (D1): no behaviour change.** The capability, `POST /v1/artifacts/<id>/take-down`, `take_down_artifact` and `put_back_artifact` keep their names and behaviour. **[decided]**
- **Only the app's words change** (A8 a):

  | Where | Today | Proposed |
  | --- | --- | --- |
  | Button | Take down | **Archive** |
  | Button | Put back | **Restore** |
  | Badge | Taken down | **Archived** |
  | Badge | Taken down by the person who runs the service | **Removed by Spectral Plane** |
  | After Archive | "The page was taken down. Its link now answers as an unknown link." | "The page is archived. Its link now answers as an unknown link." |
  | After Restore | "The page was put back. Its link works again." | "The page is restored. Its link works again." |

- **Why "Restore":** it is the usual pair of "Archive" and says what happens. "Unarchive" (A8 b) is clearer about being the opposite, but reads as jargon. **[inferred]**
- **The agent's words stay "take down"**, so an agent and the app say different words for one thing. The README's "Your pages" section says "Archive (take down)" once to tie them. **[inferred]**
- **A9:** archived pages stay in the same list with their badge (a), as today; tabs (b) hide them until asked, which helps only with many pages.

## 10. Navigation

- **Wide screen:** a top bar of shadcn **Button**s (`variant="ghost"`) as links: the brand, **Pages**, **Keys**, **Account**, and **Comments** once R-0016's C11 page exists; the current one marked `aria-current="page"`; at the right your picture or initials (shadcn **Avatar**), your name, and **Sign out**. **[inferred]**
- **Phone (under 768 px):** a hamburger button **at the left** ("Open menu", Lucide `menu`) opens a shadcn **Sheet** from the left with every section and Sign out. Tested in the prototype: the Sheet opened, locked scrolling, closed on Escape. **[tried]**
- **Not shadcn's Sidebar component:** for four links a Sheet is enough, and the Sidebar's own hook may use an effect (not checked; the lint would say). **[inferred]**
- **Sign out stays a `POST` with the form token**: a plain `<form method="post" action="/auth/sign-out">` with the token from `/_api/session`, inside the bar and the Sheet. It works the same with or without the app's script. **[read: `signOutRequest`; inferred]**

## 11. Look

### 11.1 Theme and tokens

- **shadcn's "neutral" base colour, in OKLCH, light and dark,** as its `init` writes them into `app.css`. Our `--background: #fafafa` and the card's white match neutral's look today. **[read: shadcn tailwind-v4 page; inferred]**
- **Dark mode by `prefers-color-scheme`**, as today, with no switch, so no script decides it: Tailwind 4's `dark:` variant follows the media query by default. **[inferred]**
- **Our two extra tokens stay**: `--destructive-text` and `--field`, re-checked for contrast (DESIGN.md's #666666 rule).
- **Font:** the system stack, no font file. **[read: DESIGN.md]**

### 11.2 Proposed text for `DESIGN.md` (not edited; for task B1)

> **Rules that do not bend.**
> - The React app (`workers/api/app/`) loads script and style only from its own origin. No inline script, no `eval`, no `style=` in markup we write; the one inline style is Radix's scroll lock, under a per-answer nonce. The server-rendered pages (sign-in, its callbacks and errors, the join question, Allow, the key shown once, messages) have no script at all.
> - Every value from a person, an agent or a provider is drawn as React text or through `esc`. Never `dangerouslySetInnerHTML`, never a class name, a style or a URL from data, except the viewer link the core builds.
> - Colour that means something comes from a component's variant chosen in code (`<Badge variant="secondary">`), never from data.
> - Components are shadcn/ui's, added with `npx shadcn@latest add`, kept as the CLI wrote them unless a rule here needs a change, and that change is noted at the top of the file.
> - Icons come from `lucide-react` at one pinned version, chosen in code. Brand marks stay in `icons.ts`, on their brand's button only.
> - Every button is at least 40 px tall on a phone.
>
> **Tokens.** shadcn's neutral theme in OKLCH, in `app/src/app.css`, light and dark by `prefers-color-scheme`; plus `--destructive-text` and `--field`. The server pages use the same theme through `server.css`.
>
> **Which button.** As today, with Archive in the place of Take down: it lives in the card's menu, not beside a safe button.

### 11.3 The chat view stays as it is

**Recommended: leave `page-preview.html` as it is.** It is one file inside a chat app, under the host's policy, sent as a resource of a few tens of KB (66,068 bytes since T-0096). A React bundle of about 130 KB gzipped would more than triple it, and T-0096 showed the Claude app blocks requests to our origin, so nothing could be loaded later. It shares no screen with the management app. **[read: R-0017 §3.5 for the size; T-0096 result; inferred]**

## 12. Tests and checks

### 12.1 The lint for FDN-027 (A6)

The first React change adds this to `.github/workflows/work-check.yml`, after "Types and lint":

```yaml
      - name: React rules (FDN-027)
        run: npx --no-install eslint --no-inline-config --max-warnings 0 workers/api/app/src
```

`workers/api/app/eslint.config.js`, the whole rule set:

```js
import tseslint from "typescript-eslint";
const EFFECTS = "^use(Layout|Insertion)?Effect$";
export default [
  { ignores: ["**/*.test.*", "**/test/**"] },
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "react", importNames: ["useEffect", "useLayoutEffect", "useInsertionEffect"], message: "FDN-027: no effects." }] }],
      "no-restricted-syntax": ["error",
        { selector: `MemberExpression[property.name=/${EFFECTS}/]`, message: "FDN-027: no effects." },
        { selector: `MemberExpression[computed=true][property.value=/${EFFECTS}/]`, message: "FDN-027: no effects." },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "DESIGN.md: never markup from a string." },
      ],
      "no-restricted-globals": ["error", "setTimeout", "setInterval"],
      "no-restricted-properties": ["error",
        { object: "window", property: "setTimeout" }, { object: "window", property: "setInterval" },
        { object: "globalThis", property: "setTimeout" }, { object: "globalThis", property: "setInterval" },
        { object: "self", property: "setTimeout" }, { object: "self", property: "setInterval" },
      ],
    },
  },
];
```

- **`--no-inline-config`** makes every `eslint-disable` comment ineffective, so the rules cannot be suppressed in a file (AGENTS.md: "Don't add an exception or a lint suppression"). **[inferred: ESLint's documented flag, not re-read today]**
- **It covers our own code, including the shadcn components copied into `src/components/ui/`.** If one of them uses an effect, the lint fails and that component is replaced or rewritten. Library code in `node_modules` (React Router, Radix) is not ours. **[inferred]**
- **It adds** `eslint` and `typescript-eslint` as dev dependencies. A6 b, a Bash `grep`, adds none, but is fooled by `import * as R from "react"; R["use" + "Effect"]`. **[inferred]**

### 12.2 Types

`npm run check` type-checks the app with its own config (§3.4).

### 12.3 Browser tests of what a person sees and does

- **Kept, and pointed at the new screens at the cut-over, never dropped:** `my-pages`, `app-design`, `keys`, `account`, `agents`, `profiles`, `profile-picture-account`, `no-key-from-pages`. Each keeps its assertions and changes only its selectors and words. Until B5 they run against the old pages, and twins run against `/next/…`. **[inferred]**
- **Unchanged:** `sign-in`, `google-sign-in`, `allow`, `old-address` (server-rendered).
- **New, in B1:**
  - the card: clicking the picture or the title opens `speck.page/a/…` in a new tab with no `opener`; the menu button opens the menu and does not open the link; keyboard: Tab, Enter, Escape;
  - Archive and Restore from the menu; the link answers as unknown, then works again;
  - at 390 px: the hamburger at the left opens the Sheet with every section and Sign out; no sideways scroll; 40 px buttons;
  - **no CSP violation** on any screen, in light and dark, with the Sheet and the menu open (the prototype's check, `prototype/csp-check.mjs`);
  - a title of `<img src=x onerror=…>` shows as text;
  - a form from another site with the right token and id changes nothing (today's test, as JSON).
- **workerd tests** for every `/_api/` route: no session, wrong Origin, wrong content type, missing or wrong token, an `Authorization` header, another account's id, a founder's take-down, an oversized body. Copied from `my-pages.test.ts`'s cases, which stay.

### 12.4 The smoke

- **B1:** `/next/pages` without a session: `303` to `/`, the app's header set; with the flag off, the unknown-route answer. `/_app/assets/<name>` from the shell: `200`, `immutable`, `nosniff`. `/_api/pages` and `/_api/session` without a session: `401` JSON, no cookie. `POST /_api/pages/take-down` without a session or Origin: refused.
- **B3:** publish the e2e page with no `og:image`; once its screenshot exists, `/a/<linkId>` has our tag and `/a/<linkId>/preview.jpg` is a JPEG; take it down: both answer "Not found"; put back: both answer again. A page with its own `og:image`: ours is absent. The smoke does not wait on a screenshot: if none exists yet, it says so and passes that step. **[inferred]**

## 13. Build tasks, in order

1. **B1. The React app's tooling, policy and lint, and the Pages screen at `/next/pages`** (`risk: boundary`: a new adapter that calls take-down).
   - **Build:** the workspace, Vite, Tailwind, shadcn (card, dropdown-menu, sheet, button, badge, avatar, separator); the build step in `deploy.yml` and `deploy-guard`; the API's asset setting; the shell with its policy and nonce; `/_api/session`, `/_api/pages`, take-down and put-back; the card with the **placeholder** picture; the menu with Archive and Restore; the top bar and Sheet; the ESLint step; the flag `spectral-app-react`, failing closed (off: `/next/…` and `/_api/…` are unknown routes); the smoke steps; the README; `DESIGN.md` per §11.2. Old `/pages`, `/keys`, `/account` untouched.
   - **Acceptance:** you sign in, open `/next/pages`, see your pages as cards, open one in a new tab by clicking it, archive and restore one from the menu; on a phone the hamburger menu works; no CSP violation; every existing test passes unchanged; flag off, nothing new answers.
   - **Founder steps:** A1 to A4, A6, A8, A9; turn the flag on for yourself; look at it in light and dark, on a phone.
2. **B2. Screenshots in the app** (`risk: standard`: a new product binding; the viewer does not change).
   - **Build:** the `browser` binding (and `deploy-guard` taught it); the migration for `versions.screenshot_key` and `preview_slot`; the shot after publish and revise in `waitUntil`; the cap in D1; the catch-up in the nightly cron; R2 storage and deletion of the previous file; the agent's-own-picture fallback; `/_api/pages/<id>/picture`; a stand-in binding for tests.
   - **Acceptance:** a newly published page shows its screenshot on its card; an old page shows one after the nightly run; with the cap reached or Browser Run answering `429`, cards show the fallback and nothing fails; a revise replaces the picture; another account's session gets the unknown route for the picture.
   - **Founder steps:** **the plan check of §7.5** (Workers plan; if Paid, agree that the cap keeps it at $0); D2's condition recorded in `infra/MANUAL.md`.
3. **B3. The link preview: our `og:image` at serve time** (`risk: boundary`: what the public viewer serves).
   - **Build:** `preview_slot` decided at publish (§8.2); `resolve` returns the slot and whether a screenshot exists; the viewer's `prepend`; `/a/<linkId>/preview.jpg` and `resolvePreview`; FDN-028's comment, the README and the tool words ("if you write no `og:image`, the page's screenshot is used").
   - **Acceptance:** a page without its own tag gets exactly our tags after `<head>`, and is otherwise byte for byte as stored; a page with an `og:image` or `twitter:image` of its own, even empty or doubled, gets nothing; a page with no `<head>` gets nothing; **take-down: the page, the picture address and the page's `/i/` pictures answer "Not found"; put-back: all answer again; the founder's take-down likewise**; a Slack or iMessage link preview shows the screenshot.
   - **Founder steps:** A7; paste a link into Slack and into a chat to see the preview.
4. **B4. Keys and agents, and Account, in React** (`risk: boundary`: revoking publish keys).
   - **Build:** `/next/keys` and `/next/account` with their `/_api/` routes; Make a key as a plain form to today's page (A5 a); Add a way as a plain form.
   - **Acceptance:** every case of `keys`, `my-keys`, `account-page`, `profiles` and `profile-picture-account` holds on the new screens; no key appears in any JSON answer.
   - **Founder steps:** A5.
5. **B5. The cut-over, and what is deleted** (`risk: standard`).
   - **Build:** `/pages`, `/keys`, `/account` serve the React shell; `/next/*` redirects to them; the server-rendered screens use `server.css`; the flag is removed.
   - **Deleted:** `pages`, `pageRow`, `keys`, `keyRow`, `agentRow`, `agentsSection`, `top`, `account`, `wayRow`, `profileCard`, `avatar` and the HTML-answering handlers they replace (`changePage`, `revokeKey`, `revokeAgent`, the `/account/*` forms now under `/_api/`); `app-style.ts` and `/app.css`; the Lucide entries of `icons.ts` no server page uses. **Kept:** everything in §6's "stays" rows, `POST /keys`, `POST /account/add/<provider>`, `POST /auth/sign-out`, the picture route.
   - **Acceptance:** every browser test passes against the new screens with its assertions unchanged; old addresses still work.
   - **Founder steps:** say you accept the new screens.
6. **With C11's task: the Comments page** in React, using the same top bar and `/_api/` rules. A line in that contract, not a task of its own.

## 14. Decisions for you

- **A1, build tool.**
  - (a) Vite, a plain static build into `app-dist/`; the Worker is bundled by `wrangler` as today.
  - (b) Cloudflare's Vite plugin: one tool for both, but it takes over the Worker's build and config, which the deploy guard and rollback are built around.
  - (c) esbuild alone: already installed, but no CSS pipeline for Tailwind and not shadcn's documented path.

  **Recommended (a).**
- **A2, served how.**
  - (a) Static Assets on `spectral-api`, `run_worker_first`, under `/_app/`: free, no new resource, rolls back with the code.
  - (b) A new Worker `spectral-app`: a new resource and an `infra/` change for its address.
  - (c) The bundle in the Worker's code: counts against its size, no gain.

  **Recommended (a).**
- **A3, how data loads.**
  - (a) React Router's loaders and actions: one dependency for routing and data, no effects.
  - (b) TanStack Query: a cache of its own and one more dependency.

  **Recommended (a).**
- **A4, roll-out.**
  - (a) `/next/…` behind `spectral-app-react`: old and new side by side; the flag turns the new off at once without a deploy.
  - (b) The flag swaps the same addresses: no comparison side by side.
  - (c) A path only: anyone signed in sees it as soon as it ships.

  **Recommended (a).**
- **A5, making a key.**
  - (a) A plain form to today's server-rendered page that shows the key once: the publish-key code does not change.
  - (b) React shows the key from a JSON answer: one screen less, but a key in JavaScript memory and a new path to test.

  **Recommended (a).**
- **A6, the FDN-027 lint.**
  - (a) ESLint with the rule set of §12.1 and inline disables refused.
  - (b) A Bash `grep`: no dependency, easily fooled.

  **Recommended (a).**
- **A7, the X card.**
  - (a) Also add `twitter:card` = `summary_large_image` when the page has none, so X shows the large picture.
  - (b) `og:image` only: X may show a small card or none. **[inferred: X's fallback to `og:image` is not read]**

  **Recommended (a).**
- **A8, words.**
  - (a) Archive, Restore, "Archived", "Removed by Spectral Plane".
  - (b) Archive, Unarchive.

  **Recommended (a).**
- **A9, archived pages.**
  - (a) In the same list with a badge, as today.
  - (b) Tabs "Live" and "Archived".

  **Recommended (a).**

## 15. Sources

All read on **2026-12-15**. Web pages were read through a fetch tool that returns a summary with quotations, and the Cloudflare documentation search; both treated as data.

- **Cloudflare:**
  - developers.cloudflare.com/workers/static-assets/billing-and-limitations/ (last updated 2026-11-12): "Requests to static assets are free and unlimited", "no additional cost for storing Assets", the `run_worker_first` note for the Free plan.
  - developers.cloudflare.com/workers/platform/pricing/ (static asset requests free; examples).
  - developers.cloudflare.com/workers/platform/limits/ (Free: 100,000 requests a day; 20,000 asset files a version, 25 MiB a file; 64 MiB Worker size).
  - developers.cloudflare.com/workers/static-assets/binding/, /workers/wrangler/configuration/ (`run_worker_first` true or an array; `html_handling`; `not_found_handling`).
  - developers.cloudflare.com/workers/versions-and-deployments/version-skew/ ("A Worker version includes your code, configuration, and static assets"; "Uploading a file does not add it to other versions' manifests").
  - developers.cloudflare.com/browser-rendering/pricing/ (modified 2026-11-20), /browser-rendering/limits/, /browser-rendering/workers-bindings/ (modified 2026-10-15), /browser-run/quick-actions/ (last updated 2026-11-13), /browser-run/quick-actions/screenshot-endpoint/ (modified 2026-12-15), changelog "Use Browser Run Quick Actions directly from Workers" (2026-05-28) and "Browser Rendering is now Browser Run" (2026-04-15).
- **shadcn/ui:** ui.shadcn.com/docs/installation/vite (the steps, `@tailwindcss/vite`, the `@/*` alias, `shadcn@latest init` and `add`); ui.shadcn.com/docs/tailwind-v4 (Tailwind v4 and React 19 for new projects, OKLCH, `tw-animate-css`, `data-slot`, no `forwardRef`).
- **npm registry:** `npm view <package> version` for the versions of §3.3.
- **Tried:** the prototype in `work/tasks/T-0104-app-react-design/prototype/` (Vite 8.4.4 build; sizes; a Chromium run under the strict policy, with and without the style nonce; escaping of a hostile title).
- **Ours at `106f715`:** `workers/api/src/app.ts`, `account.ts`, `app-style.ts`, `icons.ts`, `oauth.ts`, `http.ts`, `index.ts`, `host.ts`, `view.ts`, `mcp.ts`, `store.ts` (`listMine`), `wrangler.jsonc`, `DESIGN.md`, `migrations/0004_images.sql`; `packages/core/src/capabilities.ts` (`readSession`, `readFormSession`, `MyPage`, `listMyPages`, `takeDownArtifact`, `putBackArtifact`, `takeDownMyPage`, `putBackMyPage`, `addImage`), `share-metadata.ts`; `workers/view/src/index.ts`, `header-constants.ts`, `wrangler.jsonc`; `.github/workflows/deploy.yml`, `work-check.yml`; `scripts/deploy-guard`, `deploy-rollback`, `smoke`; the tests listed in §1.7; `docs/research/R-0017-profiles.md`; R-0001 §4.5; `infra/MANUAL.md` (Images).

## 16. What I could not read or verify

- **Which Workers plan the Cloudflare account is on.** Not recorded in the repository; I made no call to Cloudflare to look. The $0 claim for screenshots rests on it: on Free by Cloudflare's refusal, on Paid by our cap. Task B2's founder step checks it.
- **That a Free account can never be billed for Browser Run.** The pages say the daily limit is refused with `429` and give no Free overage rate; they do not say "never billed" in words.
- **The REST/Quick Actions rate limit on Paid**, and whether `X-Browser-Ms-Used` is on the binding's answer (the page says "all Quick Actions … responses"; the binding returns a response, but I did not run it).
- **The screenshot endpoint's real navigation limit:** its prose says 4,500 ms and its example 45,000 ms.
- **How long one screenshot takes**, so how many fit in 10 minutes. The cap of §7.5 assumes up to 15 seconds each; not measured.
- **Byte size of a 1200×630 JPEG screenshot.** Not measured.
- **That the browser binding needs no permission on the deploy token** and no step in the dashboard: the pages name none; not tried.
- **`HTMLRewriter` passes untouched bytes through exactly** in every case (encodings, byte-order marks). Not tried; B3's byte-for-byte test decides.
- **How preview crawlers treat our tag**: X's fallback from `twitter:image` to `og:image`, whether crawlers read tags in the body, how long they cache by address. Not read on their pages.
- **That TypeScript 7.0.2 type-checks the React app** cleanly, and that ESLint and `typescript-eslint` work with it. Not tried.
- **Whether the shadcn components we need use `useEffect`** (and its `use-mobile` hook). Not checked; the lint will.
- **Tailwind 4's `@source` for the server templates** and Vite's manifest import into the Worker: not tried.
- **Radix's keyboard behaviour** is from my knowledge of its documented behaviour, not re-read today; the prototype checked only opening and Escape.
- **Whether `vite`, Tailwind's native parts and their optional platform packages install and run under `npm ci --ignore-scripts` on the CI runner**: tried only on this machine (Node 22, `npm install --ignore-scripts`), not with the repository's Node 26 or in CI.
- **The cookie and CORS rules** of §5.3 (rules 4 and 5) are from the standards as I know them, not re-read today.
