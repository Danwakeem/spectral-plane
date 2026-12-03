---
id: R-0003
task: T-0011
title: INIT-003 increment 1 design and scoped Cloudflare deploy credentials
author: architect
date: 2026-12-02
revision: 3.2 (founder decisions recorded; staging → e2e → prod pipeline)
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-009, AP-002, AP-008, AP-012, AP-017, AP-024, AP-025]
---

# R-0003 INIT-003 increment 1: design and deploy credentials

## Revision history

| Rev | Change |
| --- | --- |
| 1 | First design. Verification failed for three reasons: (B1) it missed per-Worker account tokens and understated what a legacy token can do; (B2) one credential reached prod from unreviewed dev code; (B3) it overstated guest-data isolation. |
| 2 | B1: per-Worker **Editor** tokens (§3.1) and a corrected leak table (§3.3). B2: separate dev and prod **accounts**; the prod credential exists only in a `main`-only GitHub environment (§3.2, §3.4). B3: narrowed guarantees, a list of what is not guaranteed, the sandbox reduced to `allow-scripts`, a fail-closed header invariant, and test requirements (§1.5, §7). Also: R2 checkout and D1 `batch` atomicity are now documented (old Q1 and Q4 closed); link minting is reconciled with hash-only storage (§1.4). |
| 3 | B2: the prod secret is released only after the **founder approves each deployment** as a required reviewer on the GitHub environment. The trigger is push to `main` only, the branch rule is exactly `main`, and the checkout is immutable. The design states exactly what the founder approves, and Task D checks the protection without a real secret (§3.2, §3.4). B3: G3 now covers only the listed, tested mechanisms. WebRTC is disclosed as N4, with `webrtc 'block'` added as an unrelied-on hardening. Suggestions: G4 is scoped to Worker-controlled responses; the API probe in Task B is now a navigation; N3 and the "any other Worker" wording are clarified. |
| 3.1 | **Founder direction:** no manual approval gate. Every push to `main` deploys to prod automatically (AP-024). The required-reviewer and self-review gate is removed, along with the `plan` approval job. Kept: the `main`-only environment secret, the push-to-`main`-only trigger, the `ci-local` workflow guard, separate accounts, and checkout of the exact pushed commit. The residual risk is stated as founder-accepted, with compensating controls proposed (§3.2). Decision 3 is recorded as direction. Task D now verifies the branch restriction (§7). |
| 3.2 | **Founder decisions recorded in §8 (2026-12-02).** Decision 3 changed the pipeline to staging, then e2e, then prod:<br>• `deploy.yml` with `deploy-dev` → `e2e` → `deploy-prod`, serialized, on the same SHA;<br>• a third token (CI staging) in a `main`-only GitHub environment `dev`;<br>• staging Workers, D1 and R2 in "speck - dev", separate from the agents' `-dev` resources;<br>• shared storage reach disclosed, with the e2e defined as a quality gate;<br>• the guard and Task D updated.<br>Also: resource names now carry an `-<env>` suffix, and a $1 budget alert is recommended. |

## 0. Summary

- **Workers.** Two Workers per environment:
  - `spectral-api` is the control plane. It holds one `publishArtifact` capability with HTTP and MCP adapters, and its D1 and R2 bindings.
  - `spectral-view` is the artifact origin. It has no storage bindings and reads through one RPC method.
- **Two Cloudflare accounts (founder decision 1).**
  - **Prod** is the existing account that holds `speck.page`.
  - **Dev** is a new free account used only on `workers.dev`.

  Separate accounts are needed because any Worker can be deployed with bindings to *any* storage in its account, with no permission on that storage [V]. Within one account, dev code could therefore always reach prod data. Two accounts also put dev artifacts on a different *site* from prod.
- **Three credentials, all account API tokens with Workers *Editor* on named Workers only, plus D1 Write in their own account:**

  | Credential | Workers | Lives | Runs |
  | --- | --- | --- | --- |
  | Local dev | Editor on `spectral-api-dev`, `spectral-view-dev` ("speck - dev") | Locally, used through `scripts/agent-deploy` | Worktree code |
  | CI staging | Editor on `spectral-api-staging`, `spectral-view-staging` ("speck - dev") | **Only** in the GitHub environment `dev`, restricted to `main` | Merged code, on every push to `main` |
  | Prod | Editor on `spectral-api`, `spectral-view` ("speck - prod") | **Only** in the GitHub environment `production`, restricted to `main` | The same commit, only after the staging e2e passes (decision 3) |

  No credential is account-wide over Workers. None can create or delete Workers, and none has zone, DNS, billing, member or token permissions. The two dev-account credentials share runtime reach to all storage in that account (§3.2).
- **Isolation, stated narrowly (§1.5).** Artifact pages get **no API authority**. They cannot read other origins' data. The enumerated, tested channels are blocked: fetch, XHR, WebSocket, EventSource, beacon, ping, form, frame, popup and worker. Two channels remain open: **self-navigation** and **WebRTC**, which `connect-src` does not govern. Either can carry out anything the page holds, including what a guest types into it. Increment 1 accepts this (decision 7) because artifacts hold only what the publisher put in them, and the platform injects nothing.
- **Fail-closed invariant:** every Worker-generated viewer response that is not an SDK asset (200, 404, 405, 500, HEAD) carries the full security header set. Tasks B and C test navigation, routing and failure paths explicitly.
- **DIS-006:** self-host pinned `@ui-sdk/web` under `/_sdk/` as static assets, with no redirects (`html_handling: "none"`), a file-type allow-list, and `Access-Control-Allow-Origin: *` on `/_sdk/*` only.
- **Cost:** about **$0.85/month** (the approved domain). R2 needs a subscription checkout in each account first (decision 4).

**Key to labels.** **[V]** marks a verified fact; its source was retrieved 2026-12-02 unless stated. **[I]** marks an inference, **[A]** an assumption and **[R]** a recommendation.

## 1. Architecture

### 1.1 Workers and origins

```text
 agents (HTTP / MCP clients)                       guests (browsers)
          │ Authorization: Bearer <publish key>             │ GET /a/<linkId>
          ▼                                                 ▼
 ┌───────────────────────────┐   service binding   ┌───────────────────────────┐
 │ spectral-api (API origin) │◄────── RPC ─────────│ spectral-view (artifact   │
 │  core: publishArtifact    │  resolve(linkId)    │  origin)                  │
 │  adapters: HTTP, MCP      │                     │  /a/<linkId>  → HTML+CSP  │
 │  bindings: D1, R2, secret │                     │  /_sdk/...    → static    │
 └───────────────────────────┘                     │  no D1/R2 bindings        │
                                                   └───────────────────────────┘
```

**`spectral-api` routes:**

- `POST /v1/artifacts`: publish.
- `GET /v1/artifacts/{artifactId}`: metadata, with no view URL (§1.4).
- `POST /mcp`: MCP Streamable HTTP, stateless.
- `GET /healthz`.

It sends no `Access-Control-Allow-Origin` and no `Set-Cookie` on any response.

**`spectral-view` routes:**

- `GET|HEAD /a/{linkId}`: the artifact.
- `GET|HEAD /_sdk/...`: static assets.
- `GET|HEAD /robots.txt`: `Disallow: /`.
- Any other method: 405.
- Any other path: 404.

It reads with `env.API.resolve(linkId)` on a named `WorkerEntrypoint`. Service bindings let "one Worker … call into another, without going through a publicly-accessible URL" [V: https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/].

**Why the split [R]:**

- AP-008 requires a separate boundary for untrusted content.
- A viewer bug cannot write or enumerate storage.
- R2 and D1 bindings have no read-only mode [I].

**Other settings:**

- Both Workers set `"preview_urls": false`. With `workers_dev` enabled, Version URLs are on by default [V: https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/], and each is an extra hostname.
- R2 public access (`r2.dev`) stays off.

### 1.2 Capability core and adapters (AP-009)

```ts
publishArtifact(
  input: { title: string; html: string },
  ctx:   { principal: AgentPrincipal; now: Date; store: ArtifactStore; viewBase: URL }
): Promise<Result<{ artifactId: string; version: 1; viewUrl: string },  // viewUrl returned only here (§1.4)
                  ValidationError | Unauthorized>>
getArtifact(input: { artifactId: string }, ctx): Promise<Result<ArtifactMeta, NotFound | Unauthorized>>
```

- **Validation** happens in the core. `html` must be at most 1,048,576 UTF-8 bytes, and `title` 1–200 code points; these are the T-0004 limits. The content type is fixed to `text/html; charset=utf-8`.
- **Authorization:**
  - Each call needs an `AgentPrincipal`.
  - Both adapters resolve it from `Authorization: Bearer <publish key>`.
  - The key's SHA-256 is checked against the Worker secret `PUBLISH_KEY_HASHES`.
  - This exists so a public endpoint cannot host phishing HTML (decision 6). It is not increment 3's human sign-in.
- **MCP adapter:**
  - It uses `createMcpHandler`, which "creates a callable stateless MCP request handler from an MCP SDK v2 server factory" and needs no Durable Object or session [V: https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/].
  - Its package versions are `agents` 0.34.1 and `@modelcontextprotocol/server` 2.4.0 [V: registry.npmjs.org]. Expect churn, so keep the adapter thin.
- **HTTP adapter:** a plain `fetch` handler, with no framework. The framework choice is still open per AGENTS.md.

### 1.3 Storage (AP-014)

| Store | Holds | Why |
| --- | --- | --- |
| **R2** `spectral-artifacts-<env>` (`dev` and `staging` in the dev account, `prod` in the prod account; §2) | `artifacts/<artifactId>/v<n>.html`, immutable | Free egress [V: https://developers.cloudflare.com/r2/pricing/]. Immutable per-version keys suit increment 2. |
| **D1** `spectral-<env>` (same three environments) | `artifacts`, `versions`, `links` | Transactional. The free plan allows 10 databases [V: https://developers.cloudflare.com/d1/platform/pricing/]. |
| KV | not used | Eventually consistent [I]. |

```sql
CREATE TABLE artifacts (id TEXT PRIMARY KEY, title TEXT NOT NULL, current_version INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL);
CREATE TABLE versions  (artifact_id TEXT NOT NULL REFERENCES artifacts(id), version INTEGER NOT NULL,
                        r2_key TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY (artifact_id, version));
CREATE TABLE links     (link_hash TEXT PRIMARY KEY, artifact_id TEXT NOT NULL REFERENCES artifacts(id),
                        pinned_version INTEGER,            -- NULL = follow current_version (increment 2)
                        created_at TEXT NOT NULL, revoked_at TEXT);
```

- **Publish order:**
  1. Put the R2 object.
  2. Insert `artifacts`, `versions` and `links` in one D1 `batch()`.

  D1 `batch()` "runs the statements in order in one SQLite transaction … If a statement fails or D1 cannot commit the transaction, none of the changes in the batch take effect" [V: https://developers.cloudflare.com/d1/worker-api/d1-database/]. The worst case is therefore an orphan blob, never a dangling row.
- **R2 requires a subscription.** "You need a Cloudflare account with an R2 subscription. If you do not have one … Complete the checkout flow to add an R2 subscription … R2 is free to get started with included free monthly usage. You are billed for your usage on a monthly basis" [V: https://developers.cloudflare.com/r2/get-started/]. The docs do not say whether checkout requires entering a payment method. The free allowance is not a spending cap. This is decision 4.
- **Fallback if decision 4 is "no":** store the HTML in D1 (a `versions.html` column). The maximum row or BLOB size is 2,000,000 bytes, and each database is limited to 500 MB on Free [V: https://developers.cloudflare.com/d1/platform/limits/]. That is about 2,500 versions of 200 KB. Treat it as a stopgap, kept behind the same `ArtifactStore` interface so moving to R2 later changes only the adapter.

### 1.4 Link scheme and the view URL

- **Format:**
  - `linkId` is 130 bits from `crypto.getRandomValues`, written as 26 characters of lowercase Crockford base32.
  - The URL is `https://<artifact-origin>/a/<linkId>`.
  - The internal `artifactId` (UUIDv7) never appears in public URLs.
- **Only `SHA-256(linkId)` is stored.** The plaintext link exists in exactly one place: the publish response.
  - `publishArtifact` mints the link inside the same D1 batch and returns `viewUrl` once.
  - `getArtifact` returns metadata and link status (created and revoked timestamps), **never a URL**. The server cannot reconstruct one.
  - A publisher who loses the URL republishes. Re-minting links is increment 3 (guest links).
- **Logging rule:**
  - Never log a full `/a/<linkId>` path or a `viewUrl`.
  - The viewer logs at most `link_hash[0:8]`.
  - Leave Workers invocation and request logging off for `spectral-view` unless the founder accepts that Cloudflare-side logs may hold capability URLs [I].
- **Lookup:** unknown, revoked and malformed ids all return the same 404 (§1.5 invariant).
- **Headers:** `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` keep links out of referrers, indexes and shared caches.

### 1.5 API origin and artifact origin: what is guaranteed

**Facts:**

- [V] `workers.dev` is in the PRIVATE section of the Public Suffix List [https://publicsuffix.org/list/public_suffix_list.dat]. The site of `x.<sub>.workers.dev` is therefore `<sub>.workers.dev`, and all Workers in **one account** are same-site but cross-origin. Hostnames have the form `<worker>.<account-subdomain>.workers.dev` [V: https://developers.cloudflare.com/workers/configuration/routing/workers-dev/].
- With two accounts (decision 1), the dev site is `<devsub>.workers.dev` and the prod site is `<prodsub>.workers.dev`. They are different sites [I, from the PSL rule]. `speck.page` is not on the PSL.

**Viewer security header set.** These headers go on every response except `/_sdk/*`, and are set in Worker code. `_headers` applies to static-asset responses only [V: https://developers.cloudflare.com/workers/static-assets/headers/], so it cannot cover `/a/*`.

```http
Content-Security-Policy: sandbox allow-scripts; default-src 'none';
  script-src 'unsafe-inline' https://<artifact-origin>/_sdk/; style-src 'unsafe-inline' https://<artifact-origin>/_sdk/;
  img-src data: blob: https://<artifact-origin>/_sdk/; font-src data: https://<artifact-origin>/_sdk/;
  media-src data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none';
  object-src 'none'; base-uri 'none'; frame-ancestors 'none'; webrtc 'block'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Robots-Tag: noindex, nofollow
Cache-Control: no-store
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()
```

The CSP is one header line, wrapped here for reading.

**The sandbox is reduced to `allow-scripts` only.** Revision 1 also granted `allow-forms`, `allow-popups`, `allow-modals` and `allow-downloads`; all are removed. Without `allow-popups`, `window.open` and `target=_blank` cannot create new browsing contexts [I, from the HTML sandboxing flags: https://html.spec.whatwg.org/multipage/browsers.html#sandboxing]. Without `allow-same-origin`, the document "is treated as being from a special origin that always fails the same-origin policy" [V: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe]. The CSP `sandbox` directive applies this to the response itself, and it works only as an HTTP header, not in `<meta>` [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox]. Our Worker sets the header, so artifact HTML cannot remove it.

**What the design guarantees.** Each guarantee is tested in Task B (§7).

| # | Guarantee | Enforced by |
| --- | --- | --- |
| G1 | **No API authority.** An artifact cannot make a request that the API treats as authenticated. | The API authenticates only with a bearer header held by agent clients. Browsers never attach it automatically. No cookies exist for any Spectral host, and the API never sets them. A navigation or request to the API from an artifact is therefore anonymous. |
| G2 | **No reading of other data.** The artifact cannot read cookies or storage of the artifact origin, other artifacts, or API responses. | Opaque origin. No ACAO on `/a/*` or the API. Unguessable link ids. |
| G3 | **These enumerated mechanisms are blocked, and Task B tests each one. This is not a claim that no other channel exists (see N4).** fetch, XHR, WebSocket, EventSource, `sendBeacon` and `<a ping>` are blocked by `connect-src 'none'`. Form submission is blocked by `form-action 'none'`. Frames are blocked by `frame-src 'none'` and `frame-ancestors 'none'`. Workers are blocked by `worker-src 'none'`. Popups are blocked because `allow-popups` is absent. Subresources are limited to `/_sdk/`, `data:` and `blob:`. | CSP and sandbox |
| G4 | **Fail-closed headers on Worker-controlled responses.** No response *generated by the `spectral-view` Worker* lacks the header set above. This covers 200, 404, 405, 500 and HEAD; `/_sdk/*` static assets are excluded. Non-200 bodies are fixed text, never artifact bytes. Platform or edge failures (Cloudflare error pages when the Worker does not run) are outside G4. They cannot carry artifact bytes, because artifact bytes exist only in R2 and reach a response only through Worker code [I, from the architecture]. | One `withSecurityHeaders()` wrapper around the whole handler, including the top-level `catch` (§7 Task B tests) |

**What it does not guarantee:**

- **N1: top-level self-navigation.** Script can set `location`, `<meta http-equiv=refresh>` is not blocked when scripts are allowed, and a guest can click a link. Any of these can carry data in a URL to any server. CSP has no navigation directive the design can rely on [I]. Exfiltratable data is **whatever the page holds**: its own source and link, browser fingerprint data, and **anything a guest types or pastes into it**.
- **N2: resource hints and DNS prefetch.** CSP source lists govern prefetch and preconnect, but browser DNS-prefetch behaviour varies. The design does not rely on them as a boundary.
- **N3: requests into `/_sdk/`.** These can carry data in the path or query string, but only to our own static assets. The application does not log `/_sdk/` request data, though Cloudflare's provider-layer telemetry may still record requests [I]. The path space never redirects (§4).
- **N4: WebRTC and other connectivity outside `connect-src`.** CSP3 treats WebRTC separately: "The webrtc directive restricts whether connections may be established via WebRTC", with `'allow'` or `'block'` [V: https://w3c.github.io/webappsec-csp/#directive-webrtc]. `connect-src 'none'` does not cover it, and neither does blocking camera or microphone. MDN's browser-compat data for CSP lists no `webrtc` entry [V: https://github.com/mdn/browser-compat-data/blob/main/http/headers/Content-Security-Policy.json, retrieved 2026-12-02], so browser support is not established. The policy sends `webrtc 'block'` as hardening, but **nothing relies on it**. An artifact script may still be able to open ICE/STUN/TURN connections, or a data channel, and send out anything the page holds. G1 does not depend on this: a WebRTC peer receives no Spectral credentials. Any other browser connectivity not governed by the directives in G3 falls under N4 too.

**Increment 1 decision (decision 7) [R]: accept N1–N4.**

- Increment 1 artifacts are public-by-link pages that contain only what their publisher put in them.
- The platform puts nothing else into an artifact document: no cookies, tokens, guest identity or platform data.
- A guest typing into an artifact is in the same position as typing into any web page whose author they do not know.

**Revisit before** living artifacts with shared state, private artifacts or human sign-in (increment 3). Options then:

- An interstitial or platform frame that states the author.
- Per-artifact subdomains under a PSL-listed `speck.page`.
- Restricting navigations via a wrapping frame.

**Increment 3 constraint, not foreclosed:**

- The control plane with cookies must live on a custom domain that is neither under `speck.page` nor on `workers.dev`.
- Session cookies use `__Host-`, which are "only sent to the host that set them" [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie], plus `SameSite`.
- G1 depends on there being no ambient credentials, not on `SameSite` or on site separation. Increment 3 must re-establish it explicitly, for example with CSRF tokens and an `Origin` check.
- **Rule for increment 1:** never set a cookie on any `workers.dev` or `speck.page` host.

**Known side effect [I]:** in an opaque origin, `localStorage` and cookies inside artifacts fail. That is acceptable for increment 1, which has no living state.

## 2. Environments

| Env | Account | API origin | Artifact origin | D1 / R2 | DNS |
| --- | --- | --- | --- | --- | --- |
| dev (agents' local deploys) | "speck - dev" | `spectral-api-dev.<devsub>.workers.dev` | `spectral-view-dev.<devsub>.workers.dev` | `spectral-dev` / `spectral-artifacts-dev` | none |
| staging (CI, from `main` only; decision 3) | "speck - dev" | `spectral-api-staging.<devsub>.workers.dev` | `spectral-view-staging.<devsub>.workers.dev` | `spectral-staging` / `spectral-artifacts-staging` | none |
| prod | "speck - prod" (holds `speck.page`) | `spectral-api.<prodsub>.workers.dev` (decision 5) | `speck.page` (Custom Domain) | `spectral-prod` / `spectral-artifacts-prod` | created by Cloudflare when the Custom Domain is attached |

- **Subdomains:** each account's `<sub>` is set once in the dashboard [V: workers-dev page].
- **Browser Integrity Check:** it applies to every `workers.dev` request and cannot be turned off. Some default library User-Agents get **error 1010 before the Worker runs** [V: same page]. Agent clients must send a descriptive User-Agent, and Task A tests this.
- **Prod DNS.** Do not create any of this now.
  - The Custom Domain `speck.page` on `spectral-view`: "Cloudflare will create DNS records and issue necessary certificates on your behalf". Custom Domains do not support wildcards [V: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/].
  - Optional `www`: a proxied `AAAA 100::` record plus a redirect rule [V: same page].
  - [R] Anti-spoofing records, because the domain sends no mail: TXT `v=spf1 -all`, `_dmarc` with `v=DMARC1; p=reject`, and a null MX `0 .`. This is general email practice.
- **Custom Domain attachment.** Adding, updating or removing Routes or Custom Domains needs "`Editor` access to the Worker and `Workers Routes Write` permission for every affected zone". After that, "you can deploy new Worker versions with only `Editor` access, as long as the deployment does not add, update, or remove that connection" [V: https://developers.cloudflare.com/workers/authorization/workers/]. The founder attaches the domain once (Task D). The prod config carries no `routes`.

## 3. Credential design

### 3.1 Per-Worker Editor tokens (B1)

[V] Cloudflare documents Workers roles that can be granted "across all Workers in the account or only to selected Workers", to members and to API tokens [https://developers.cloudflare.com/workers/authorization/workers/; announced https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/]. On the same authorization page:

- **Editor:** "Can read, update, deploy, and rename existing Workers, including script content, settings, schedules, versions, deployments, and observability. Cannot create or delete Workers."
- "You cannot grant per-Worker access to a Worker that does not exist yet. Creating new Workers requires product-level `Admin` access."
- Minimum roles for Wrangler: `wrangler deploy` of an existing Worker, `versions upload`/`deploy`, `rollback` and `secret put`/`delete` each need "`Editor` for that Worker".
- Bindings: "You do not need separate permissions on the bound resources to deploy the Worker."
- The legacy **Workers Scripts Edit** is replaced by "`Editor` at the Workers product scope", which is account-wide.
- "Product-level Workers roles do not grant access to other Developer Platform products such as R2, D1, KV …"
- "Custom Domains do not currently support per-Worker roles."
- Wrangler must authenticate with an **account-owned** API token to use granular permissions; "`wrangler login` … does not currently support granular authorization" [V: https://developers.cloudflare.com/workers/authorization/].

**Per-Worker Editor is preferred over legacy Workers Scripts Edit.** The option holds.

**D1 has no per-database role for tokens in the public docs.** API tokens support "where available, resource-level permissions" [V: https://developers.cloudflare.com/workers/authorization/]. I found no D1 resource-level role. D1 access is therefore **product-level, meaning every D1 database in the account**:

- The D1 query API accepts `D1 Metadata Read`, `D1 Read` or `D1 Write` [V: https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/].
- The legacy name **D1 Edit** shows as **D1 Write** in the second table of the permissions reference [V: https://developers.cloudflare.com/fundamentals/api/reference/permissions/], and "`Edit` is full CRUDL" [V: https://developers.cloudflare.com/fundamentals/api/get-started/create-token/].
- If the token dialog offers D1 at product scope with the **Editor** role ("Cannot create or delete resources" [V: authorization overview]), prefer it to Write.

**Bootstrap (founder, once per account):**

1. Create the two Workers by name. Per-Worker scope needs them to exist, so a dashboard "Hello World" with the exact name is enough.
2. Create the D1 database and, after decision 4, the R2 bucket.
3. Create the token.

Agents never need Workers Admin.

### 3.2 Two credentials, two accounts (B2)

[V] Bindings need no permission on the bound resource. An Editor on *any* Worker can therefore deploy code bound to *any* D1 database, R2 bucket or KV namespace in the **same account**, and read or write it at runtime. In one account, a dev credential executed by unreviewed worktree code would always reach prod data. Per-Worker scoping cannot fix this; only an account boundary can.

| | **Local dev credential** (agents) | **CI staging credential** (decision 3) | **Prod credential** |
| --- | --- | --- | --- |
| Token | Account API token (`cfat_`) in "speck - dev", `spectral-dev-deploy` | Account API token in "speck - dev", `spectral-staging-deploy` | Account API token in "speck - prod", `spectral-prod-deploy` |
| Permissions | Workers **Editor** on `spectral-api-dev` and `spectral-view-dev`. D1 Editor if offered, else **D1 Write** (product scope). | Workers **Editor** on `spectral-api-staging` and `spectral-view-staging`. D1 Editor if offered, else **D1 Write** (product scope). | Workers **Editor** on `spectral-api` and `spectral-view`. D1 Editor if offered, else **D1 Write** (product scope). |
| Zone, user, billing, members, tokens | none | none | none |
| Expiry | 90 days | 90 days | 90 days |
| IP filter | none | none | none (GitHub-hosted runners have no fixed IP [A]) |
| Where it lives | `~/.config/spectral-plane/cloudflare-dev.json` (0600), already covered by the harness denies on `~/.config/spectral-plane/*` | **Only** in the GitHub environment `dev`, restricted to exactly `main` | **Only** in the GitHub environment `production`, restricted to exactly `main` (§3.4) |
| Who runs code with it | `scripts/agent-deploy` running **worktree** code, which is unreviewed | Jobs `deploy-dev` and `e2e` of `.github/workflows/deploy.yml`, on every push to `main` | Job `deploy-prod` of `deploy.yml`, only after `e2e` passed for the same commit |
| Manages (API) | the two `-dev` Workers; every D1 database in "speck - dev" | the two `-staging` Workers; every D1 database in "speck - dev" | the two prod Workers; every D1 database in "speck - prod" |
| Reaches at runtime through bindings [V: bindings need no permission] | **all** storage in "speck - dev", **including staging D1 and R2** | all storage in "speck - dev", including the agents' dev storage | all storage in "speck - prod" |

**Effect on the staging/dev split (decision 3).**

- Per-Worker Editor keeps each dev-account credential from **managing** the other's Workers [V]. Local worktree code cannot deploy or roll back `spectral-*-staging`, and CI cannot touch `spectral-*-dev`. `scripts/agent-deploy` only knows the `-dev` configs.
- **Storage is not separated.** D1 Write is account-wide [V], and bindings reach any storage in the account [V]. Unreviewed local code can therefore read, change or delete **staging data** (`spectral-staging`, `spectral-artifacts-staging`).
- What this can do: corrupt staging data, making the e2e fail (a false red), or with contrived effort make it pass on tampered data.
- What it cannot do: change the code under test, which is deployed only by CI from `main`, or reach prod.
- The e2e is therefore a **quality gate on merged code, not a security boundary**. I accept this for increment 1 [R].
- A clean separation would need a third account ("speck - staging"). I do not recommend that now; it is listed as a later option, not a decision.

All tokens have a 90-day expiry. The founder rotates them by creating a new token, swapping the file or secret, and revoking the old one.

**Why prod deploys run in CI rather than through a local wrapper:**

- Any worktree process running as the same OS user can read any file that user can read.
- A local prod token file would therefore be reachable by the dev path's npm packages, which is exactly the B2 exposure.
- A branch rule alone is not enough:
  - It filters refs, not triggers. GitHub warns that privileged `pull_request_target` and `workflow_run` jobs "when used with the checkout of an untrusted pull request, expose the repository to security compromises" [V: https://docs.github.com/en/actions/reference/security/secure-use].
  - Code merged to `main` includes much more than workflow YAML: the lockfile, `package.json`, wrangler configs, migrations and source all run with the token.

  The trigger restriction and the `ci-local` guard (§3.4) close the trigger gap. Nothing closes the input gap without a human gate, and the founder has directed that there be none (decision 3).

**What protects the prod secret:**

- **Branch restriction.** The environment allows exactly `main`. "Secrets stored in an environment are only available to workflow jobs that reference the environment" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments]. A job from any other ref cannot reach the secret.
- **Trigger restriction.** The deploy workflow runs on push to `main` only. The `ci-local` guard forbids privileged triggers anywhere in the repository.
- **Admin-only settings.** Environment settings are repository administration, which the bot lacks (FDN-005/007). Agents cannot change the restriction, and agents never use `--admin`.

**Founder-accepted residual risk (decision 3).** **Anything merged to `main` runs with the staging credential, and then with the prod credential, on the next push.** That includes source, dependencies, `package.json`, the lockfile, wrangler configs, build config, migrations and workflow files. A malicious or compromised dependency, or a flawed change that passes review, can therefore use the prod token's full power (§3.3) without a human seeing it first. The controls are:

- branch protection (PR required, no direct pushes to `main`);
- required CI (`work-check`, including the `ci-local` workflow guard);
- independent verification for each task (AP-024);
- the staging deploy and e2e (decision 3).

The e2e catches **broken** changes before prod. It does **not** stop a deliberately malicious one: code that behaves on the happy path, or that uses the token during install or deploy, reaches prod anyway. Staging data can also be tampered with from local dev (above). There is no human gate between merge and deploy.

**Cheap compensating controls (proposals only, none adds a human gate):**

- **Pinned toolchain:** `wrangler` at an exact version, and `npm ci --ignore-scripts`, which installs only what the committed lockfile names. Lockfile changes then show up in PR diffs and verification.
- **Lockfile check in `ci-local`:** fail if the lockfile was changed without a matching `package.json` change, or if it contains a non-registry `resolved` URL.
- **Post-deploy prod smoke test with automatic rollback:** this is in addition to the staging e2e.
  - After deploying, the workflow requests prod `/healthz` and fetches a canary artifact link.
  - It checks the §1.5 header set.
  - On failure, it runs `wrangler rollback` for the affected Worker, which needs only `Editor` on that Worker [V: https://developers.cloudflare.com/workers/authorization/workers/]. It also fails the run so the executive sees it.

  This catches broken deploys, not deliberately malicious ones.

**Residual risk of the dev credential, disclosed for approval.** Worktree code can read the dev token and use its full power inside the dev account: dev Workers, dev D1 and dev R2. The dev account holds only test data and `workers.dev` hosts on a different site from prod.

### 3.3 What a leaked token can and cannot do (corrected)

The three tokens are symmetric, each within its own account and Workers. The CI staging token's row entries apply to "speck - dev". For prod, "attached domain" means `speck.page`.

| A leaked token **can** | A leaked token **cannot** |
| --- | --- |
| Update, deploy, roll back, **rename** and change settings of **its two named Workers** [V: Editor]. Prod: serve attacker HTML on `speck.page` through `spectral-view`, the most serious impact. Renaming would break the `workers.dev` hostnames. | Create or delete Workers, or **manage** any other Worker in the account directly: no API access to its code, settings or deployments [V: Editor, per-Worker scope]. Code it deploys may still interact with other Workers at runtime, through service bindings or plain HTTP. |
| Through code it deploys, reach **at runtime** any D1 database, R2 bucket's objects, KV namespace or other bindable resource **in that account** [V: bindings need no permission]. It cannot administer buckets or namespaces that way [I]. | Reach **another account** (the account boundary) |
| Read the **plaintext of existing secrets** (`PUBLISH_KEY_HASHES`) by deploying code that keeps the binding and prints it. The secrets API returns only name and type, but secrets are runtime bindings [I, per reviewer citation of https://developers.cloudflare.com/workers/configuration/secrets/]. It can also overwrite secrets. | Change the account's `workers.dev` **subdomain**. Subdomain Update accepts only "Workers Admin" or "Workers Scripts Write" [V: https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/methods/update/]. This is a change from revision 1, where the legacy token *could*. |
| Run any SQL on, and (with legacy D1 Write) create or delete, **any D1 database in that account** [V: query API accepts D1 Write; Edit is CRUDL]. That exposes artifact metadata and link *hashes*, not working links (§1.4). | Change **DNS** or zone settings, create ordinary zone **routes**, or touch the Registrar or SSL/WAF. These need separate zone permissions such as DNS Write and Workers Routes Write, which neither token has [V: permissions reference]. |
| Cause **usage charges** in its account, if R2 has been subscribed (decision 4) or Workers Paid is enabled: a hostile Worker can generate billable R2 operations or requests [I]. On Workers Free, requests above 100,000/day fail rather than bill [V: https://developers.cloudflare.com/workers/platform/limits/]. | Read or change **billing**, the payment profile or subscriptions, which need Billing permissions [V: permissions reference] |
| **Possibly** change or remove the Custom Domain on `speck.page`. **Discrepancy in the docs:** the authorization guide requires Editor *plus* zone Workers Routes Write and says Custom Domains do not support per-Worker roles [V], but the Domains Update API reference lists "Workers Editor / Workers Admin / Workers Scripts Write" as accepted, with no zone permission [V: https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/update/]. The public docs do not settle this, so the table does not promise "no Custom Domain impact". The prod token is reachable only by code merged to `main` (§3.2, §3.4). | List, add or remove **account members**, or create or list **API tokens** (separate Account Settings, Memberships and API Tokens permissions) [V: permissions reference] |

**Detection:** account tokens use the scannable `cfat_` prefix [V: https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/].

### 3.4 Dev wrapper `scripts/agent-deploy`, and the prod workflow

**The dev wrapper** is Bash per FDN-008. It has fixed verbs and **no prod mode**:

```text
scripts/agent-deploy deploy  api|view        # wrangler deploy --config workers/<w>/wrangler.jsonc --env dev
scripts/agent-deploy migrate                 # wrangler d1 migrations apply spectral --remote --env dev
scripts/agent-deploy secret  NAME            # value from stdin; NAME on a fixed allow-list
scripts/agent-deploy verify                  # GET /accounts/<id>/tokens/verify
```

Behaviour:

- **Fails closed** without the dev token file. There is no fallback to OAuth.
- **Refuses risky configs:**
  - a config with a `build` section, because the command "is executed in the `sh` shell" [V: https://developers.cloudflare.com/workers/wrangler/custom-builds/];
  - `routes` or `custom_domain`;
  - an `account_id` that differs from the dev account;
  - any `.env` or `.dev.vars` file, because Wrangler reads system variables from `.env` [V: https://developers.cloudflare.com/workers/wrangler/system-environment-variables/].
- **Runs with a clean environment:** `env -i` with only `HOME`, a fixed `PATH`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and `WRANGLER_SEND_METRICS=false`.
- **Redacts output** matching `cfat_…`.
- **Tested offline** by `scripts/agent-deploy.test.sh` with a stubbed `wrangler`, in `ci-local`.

These measures prevent accidental exposure only. As §3.2 discloses, the dev token is exposed to worktree code by design.

**The deploy workflow `deploy.yml` (decision 3): staging, then e2e, then prod.**

- **Trigger:** `on: push: branches: [main]` only. There is no `workflow_dispatch`, `pull_request_target`, `workflow_run` or tag trigger.
- **Concurrency:** `concurrency: { group: deploy, cancel-in-progress: false }`. Pushes are serialized, so a later push cannot redeploy staging while an earlier commit's e2e is running against it.
- **GitHub environments (founder).** Both are configured the same way:
  - **Deployment branches and tags:** "Selected branches and tags", with one rule matching exactly `main` and no tag rules. "The deployment branch or tag rule is matched against the GITHUB_REF of the workflow run" [V: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments].
  - **No required reviewers** (decision 3).
  - **Secrets:**
    - `dev` holds the CI staging token and `E2E_PUBLISH_KEY`, a publish key whose hash is in `spectral-api-staging`'s `PUBLISH_KEY_HASHES`.
    - `production` holds the prod token.
    - None of these is a repository or organization secret, and none is the agents' local dev token.
- **Jobs**, each starting with `actions/checkout` at `ref: ${{ github.sha }}` with `persist-credentials: false`, then `npm ci --ignore-scripts`. Every job therefore works on exactly the pushed commit:
  1. **`deploy-dev`** (`environment: dev`):
     - the config refusals;
     - `wrangler d1 migrations apply spectral-staging --remote`;
     - `wrangler deploy --env staging` for `api`, then `view`.
  2. **`e2e`** (`environment: dev`, `needs: deploy-dev`). This is a light happy-path suite against the staging URLs, with a descriptive User-Agent (Browser Integrity Check, §2):
     - publish over **HTTP** with `E2E_PUBLISH_KEY` and get a `viewUrl`;
     - publish over **MCP** (`publish_artifact`) and get a `viewUrl`;
     - fetch both view URLs: 200, the published bytes, and exactly the §1.5 security header set;
     - one negative check: publishing without a key returns 401.

     Its artifacts accumulate in staging, which is negligible against the free tiers in §6. There is no browser or Playwright run; Task B owns those tests.
  3. **`deploy-prod`** (`environment: production`, `needs: e2e`). It first asserts that `${{ github.sha }}` equals the SHA that `deploy-dev` recorded as a job output. Then:
     - the config refusals;
     - `wrangler d1 migrations apply spectral-prod --remote`;
     - `wrangler deploy` for `api`, then `view`;
     - optionally, the prod smoke test and rollback proposed in §3.2.
- **Failure behaviour.** If `deploy-dev` or `e2e` fails, `deploy-prod` does not run, because GitHub skips jobs whose `needs` failed. The run and the commit's status turn red, and prod stays on the last good deploy. Staging may be left on the failing commit. The next green push to `main` deploys both. There is no retry or bypass path.
- **Static guard in `ci-local`** (an offline Bash check, added with Task D):
  - `deploy.yml` is the only workflow that may reference `environment: dev` or `environment: production`.
  - No workflow may use `pull_request_target` or `workflow_run`.
  - `deploy.yml` has exactly the push-to-`main` trigger: no `workflow_dispatch`, no tags.
  - `deploy.yml` has the `concurrency` group above.
  - Every job pins checkout to `github.sha`.
  - The `production` job has `needs: e2e`, and `e2e` has `needs: deploy-dev`.
  - Neither `deploy-prod` nor `e2e` sets `if: always()`, `continue-on-error` or any other condition that bypasses failure.

  A failing check blocks the merge (FDN-005).

Cloudflare's own CI guide uses repository secrets with `cloudflare/wrangler-action` [V: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/]. We use a `main`-restricted **environment** secret instead.

Founder actions (decision 3):

- Create the environment with the settings above.
- Store the secret there.
- Approve the workflow file, which changes CI.

**Harness rules (proposal; `opencode.jsonc` not edited):**

```jsonc
{ "action": "shell", "resource": "*scripts/agent-deploy *", "effect": "allow" },
{ "action": "shell", "resource": "*node_modules/.bin/wrangler*", "effect": "deny" },
{ "action": "shell", "resource": "npm exec wrangler*", "effect": "deny" },
{ "action": "shell", "resource": "npm exec -- wrangler*", "effect": "deny" },
{ "action": "read", "resource": "~/Library/Preferences/.wrangler/*", "effect": "deny" },  // Wrangler OAuth cache [I]
{ "action": "read", "resource": "~/.wrangler/*", "effect": "deny" },
{ "action": "shell", "resource": "*.wrangler/config*", "effect": "deny" },
{ "action": "read", "resource": "*.dev.vars*", "effect": "deny" }
```

- **Founder:** run `wrangler logout` on this machine if you have ever logged in. OAuth is not granular [V, above] and would bypass the wrapper.
- `npm run dev` (local `wrangler dev`, local bindings) needs no credential.

## 4. DIS-006: UI SDK loading

The SDK is `@ui-sdk/web` (AP-013). Its artifact guide loads `<script type="module" src="https://cdn.jsdelivr.net/npm/@ui-sdk/web@<version>/browser/web.js">` pinned to an exact version [V: https://ui-sdk.dev/docs/guides/claude-artifacts]. It is Apache-2.0, with latest `0.1.0-beta.23` [V: https://registry.npmjs.org/@ui-sdk%2Fweb].

| | Pinned CDN | **Self-host on the artifact origin [R]** |
| --- | --- | --- |
| Durability | Third party | Every version we have served stays available |
| Guest privacy | jsDelivr sees guests | No third party |
| CSP | Adds a jsDelivr path. Paths are relaxed after redirects, and the host serves all of npm. | Only `https://<artifact-origin>/_sdk/` |
| Cost | $0 | $0: "Requests to static assets are free and unlimited" [V: https://developers.cloudflare.com/workers/platform/pricing/] |

**Self-hosting rules:**

- **Paths and versions.** Assets live at `/_sdk/@ui-sdk/web@<exact version>/…`. Versions are added by PR from an allow-list, never `latest`. LICENSE and NOTICE ship alongside.
- **File types.** Only `.js`, `.mjs`, `.css`, `.woff2` and `.map` files are vendored. No `.html` or `.svg` file can ever be served there as a same-origin document.
- **No redirects.** Set `"html_handling": "none"`. The default `auto-trailing-slash` issues `307` redirects, and `none` disables that [V: https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/ and https://developers.cloudflare.com/workers/wrangler/configuration/]. No redirect may ever exist in `/_sdk/` (§1.5 N3).
- **The asset directory holds only `_sdk/`,** so `/a/*` and every other path go to the Worker. The Worker serves no file system.
- **`_headers` for `/_sdk/*`:**

  ```text
  /_sdk/*
    Access-Control-Allow-Origin: *
    Cross-Origin-Resource-Policy: cross-origin
    Content-Security-Policy: sandbox; default-src 'none'
    Cache-Control: public, max-age=31536000, immutable
    X-Content-Type-Options: nosniff
  ```

  - The `sandbox` CSP covers direct navigation to an SDK file. It has no effect when the file is loaded as a subresource [I].
  - ACAO is needed because module scripts are fetched in CORS mode and a sandboxed document sends `Origin: null` [I; tested in Task C]. ACAO appears **only** on `/_sdk/*`, never on `/a/*`.

**Resulting artifact CSP:** see §1.5. It uses the explicit origin rather than `'self'`, because how `'self'` behaves in a sandboxed document was not verified [I].

## 5. Toolchain proposal (not decisions)

| Item | Proposal |
| --- | --- |
| Runtime | Node.js 26, pinned in `.nvmrc` and `engines`. This matches the T-0004 benchmark. |
| Package manager | npm 11 with a committed lockfile. Install with `npm ci --ignore-scripts`. Still open per AGENTS.md. |
| Layout | One workspace: `packages/core`, `workers/api`, `workers/view` (AP-008) |
| Workers CLI | `wrangler` pinned exactly at 4.170.0 [V: npm latest, 2026-12-02] |
| Tests | Vitest 5 with `@cloudflare/vitest-plugin` 1.10.2, which runs tests "inside the Workers runtime" and "replaces `@cloudflare/vitest-pool-workers`" [V: https://developers.cloudflare.com/workers/testing/vitest-integration/]. Playwright (Chromium) for §7's browser tests. |
| CI | `scripts/ci-local` gains a Node step (`npm ci --ignore-scripts && npm run check && npm test`), and the workflow gains `setup-node`. Prod deploy is a separate workflow (§3.4). Both need executive or founder approval because they touch CI. |

## 6. Cost (increment 1, dogfood scale)

**Assumptions [A]:**

- 300 publishes/month.
- 30,000 views/month (1,000/day).
- 200 KB mean HTML; all versions kept.
- 10 API reads/day.
- The prod account carries the load. The dev account carries test traffic far below the free tiers.

| Meter | Usage (arithmetic) | Free allowance [V] | Cost |
| --- | --- | --- | --- |
| Worker requests | 1,000 views + 300/30 publishes + 10 reads = **1,020/day** | 100,000/day | $0 |
| Static assets (SDK) | about 1,000/day | free and unlimited | $0 |
| R2 storage | 300 × 0.2 MB = **0.06 GB** added per month | 10 GB-month | $0 |
| R2 Class A / B | **300** / **30,000** per month | 1M / 10M per month | $0 |
| D1 rows read / written | about 3 × 1,000 = **~3,000/day** / 3 × 10 = **30/day**, before index overhead | 5M / 100k per day | $0 |
| Domain (FDN-003) | $10.20/year ÷ 12 | n/a | **$0.85** |
| **Total** | | | **≈ $0.85/month** of $15 |

**Headroom:**

- Views alone could grow to (100,000 − 20) ÷ 1,000 ≈ **100×** before the Workers Free daily limit. All requests together reach it at (100,000 ÷ 1,020) ≈ 98×.
- Retained R2 storage passes 10 GB after about 10 ÷ 0.06 ≈ 167 months.
- On Free, exhausting the limit returns errors rather than charges (R-0001 §4.5).

**What could incur charges:**

1. Workers Paid: a $5.00/month minimum [V: pricing page]. Not needed for increment 1.
2. **R2:** the subscription checkout (decision 4) means usage above the free tier is billed at $0.015/GB-month, $4.50 per million Class A and $0.36 per million Class B [V: R2 pricing]. The free allowance is not a cap.
3. **GitHub Actions** for prod deploys: free for public repositories [A: GitHub's published policy, not verified in this task].

## 7. Implementation plan (smallest first)

**Task A: core, API Worker and dev deploy (dev account, workers.dev only).**

Scope:

- `packages/core`, including link minting.
- `workers/api` with the HTTP and MCP adapters, D1 migrations, R2 binding and `PUBLISH_KEY_HASHES`.
- `scripts/agent-deploy` and its offline test.
- The `ci-local` Node step.

Acceptance criteria:

1. One core function serves both adapters (Vitest plugin).
2. The T-0004 validation edge cases pass.
3. 401 or `isError` without a valid key.
4. No ACAO and no `Set-Cookie` on any API response.
5. `viewUrl` is returned only by publish; `getArtifact` never returns it; only `link_hash` is stored.
6. A test asserts that no log line contains `/a/` followed by a link id.
7. `agent-deploy.test.sh` passes, including the refusals and the absence of any prod mode.
8. After founder bootstrap: one `agent-deploy deploy api` succeeds with the per-Worker Editor token. Record whether D1 Write was required.
9. `curl` and one MCP client with a descriptive User-Agent reach `/healthz` without a 1010 error.

Needs from the founder: decisions 1, 2, 4 and 6, and the dev-account bootstrap (§3.1). This task does not need the prod account or a domain.

**Task B: viewer and isolation tests (dev account).**

Scope:

- `workers/view` with `/a/<linkId>` via RPC.
- The `withSecurityHeaders()` invariant.
- `robots.txt`.
- `preview_urls: false`.

Acceptance criteria, each as a test:

1. **Fail-closed headers.** Each of these returns the exact §1.5 header set, with fixed non-artifact bodies on non-200 responses:
   - GET and HEAD on `/a/<valid>`, `/a/<unknown>`, `/a/<revoked>`, `/a/<malformed>`, `/a/`, `/` and `/anything`;
   - a forced 500 (fault injection in the test environment, plus an RPC failure);
   - POST, which returns 405.

   HEAD responses have no body.
2. **Routing.** `spectral-view` has no D1 or R2 binding (asserted from config). No response under `/a/*` carries ACAO.
3. **Browser (Playwright, against `wrangler dev` and the deployed dev viewer), using a local sink server:**
   - (a) fetch, XHR, WebSocket, EventSource, `sendBeacon`, `<a ping>`, form submit, `window.open`, `target=_blank`, iframe, a worker, and `img`/`script`/`link` to the sink all produce **no request at the sink**.
   - (b) `document.cookie` and `localStorage` fail.
   - (c) **G1 probe by navigation.** The artifact navigates itself (`location = <API origin>/__probe`, with a test-only probe route or a recording proxy in front of the API). The test asserts the request **arrived** with no `Authorization` header and no `Cookie` header, and that the API treated it as unauthenticated (401 on an authenticated route). A blocked `fetch` cannot prove anonymous arrival, which is why the probe is a navigation.
   - (d) **WebRTC (N4) is pinned:** an `RTCPeerConnection` with a data channel to a local STUN/TURN sink. The test records whether the browser blocked it under `webrtc 'block'` and asserts that recorded outcome, so a change is noticed. It does not assert a guarantee.
   - (e) **Navigation behaviour is pinned (N1):** a script `location` change and a meta refresh *do* reach the sink. The test asserts this so that any browser or policy change is noticed, and it records the outcome in the test name.

**Task C: self-hosted SDK.**

Scope: vendor one allow-listed `@ui-sdk/web` version, with `_headers`, `html_handling: "none"` and the file-type allow-list. Add a publish-time rejection of non-vendored SDK versions.

Acceptance criteria:

1. A sample artifact renders an SDK component under the sandbox CSP with no CSP violations.
2. Removing ACAO in a test makes it fail.
3. **Routing:** no request under `/_sdk/` (with or without a trailing slash, `index.html`, or unknown files) ever returns 3xx. Unknown paths return 404. A direct navigation to an SDK file carries `CSP: sandbox`.
4. The asset directory contains no `.html` or `.svg` files.
5. LICENSE and NOTICE are present.

**Task D: prod on speck.page (prod account).**

Scope:

- Founder:
  - prod bootstrap and staging bootstrap (§3.1, decision 8);
  - the GitHub environments `dev` and `production`, each with a `main`-only branch policy and its secrets (decision 3);
  - attaching `speck.page` to `spectral-view`;
  - the anti-spoofing DNS records.
- `deploy.yml` (staging, then e2e, then prod), the e2e suite and the `ci-local` guard.

Acceptance criteria:

1. Task B's tests pass against `https://speck.page`.
2. A second prod deploy leaves the Custom Domain attached (Q2).
3. The prod secret is never present in the local environment or files.
4. **The environment restriction is verified without using the prod secret:**
   - (a) `scripts/agent-gh api repos/Danwakeem/spectral-plane/environments/{dev,production}` and their `deployment-branch-policies` show, for **each** environment, a custom branch policy whose only rule is `main` (type branch, no tags), and no required reviewers. The latter is the recorded direction.
   - (b) The `ci-local` static guard passes. Each of these fixture workflows makes it fail:
     - one adding `pull_request_target`, `workflow_dispatch` or a tag trigger;
     - a second workflow referencing `environment: dev` or `environment: production`;
     - a `deploy-prod` job without `needs: e2e`;
     - an `e2e` job without `needs: deploy-dev`;
     - `if: always()` or `continue-on-error` on either gated job;
     - a missing `concurrency` group;
     - a checkout not pinned to `github.sha`.
   - (c) A run from a non-`main` ref that names `environment: production`, put on a throwaway branch by a test PR and never merged, is rejected by the branch policy before any step runs. That proves the secret is not released off `main`.
5. **Pipeline behaviour:**
   - (a) The first green run shows `deploy-dev` → `e2e` → `deploy-prod`, with the same SHA logged by all three.
   - (b) The e2e suite fails when run locally against a staging-like `wrangler dev` with the security headers removed, or with the publish key wrong. This proves it can go red.
   - (c) The skip-on-failure path is covered by the guard's `needs` assertions and GitHub's `needs` semantics. It is not exercised by a deliberately failing merge to `main`.
6. **Separation:** `scripts/agent-deploy` refuses any `-staging` config. A dry check with the local dev token shows that a deploy to `spectral-api-staging` is refused by Cloudflare (per-Worker Editor). That check is run once by the founder or recorded from Task A's token.
7. The dogfood artifact is published by an agent and viewed by the founder as a guest.

## 8. Founder decisions (decided 2026-12-02)

1. **Two Cloudflare accounts.**
   - **Decided:** done by the founder. The existing account is renamed **"speck - prod"** and holds `speck.page`. A new account **"speck - dev"** exists.
   - **Caveat (unverified):** if "speck - prod" holds other Workers, storage or D1 databases, the prod token's runtime and D1 reach (§3.3) includes them. I have not verified the account's contents and cannot without account access.
2. **Tokens.**
   - **Decided:** approved as in §3.2: Workers Editor on the named Workers, D1 Editor if offered (else D1 Write), 90 days, and no zone, user, billing, member or token permissions. The local dev token is used only through the wrapper; the prod token lives only in a GitHub environment.
   - **Consequence of decision 3:** a third token of the same shape, the **CI staging token** (`spectral-staging-deploy`, Editor on the two `-staging` Workers in "speck - dev"), is needed. It is stored only in the GitHub environment `dev` (§3.2).
3. **Pipeline.**
   - **Decided:** every push to `main` first deploys to staging in "speck - dev", then runs a light happy-path e2e against it, and deploys the **same commit** to prod only if the e2e passes. There is no human gate (AP-024).
   - Design: §3.4 `deploy.yml`, with `deploy-dev` → `e2e` → `deploy-prod`, serialized runs, and checkout pinned to `github.sha`.
   - GitHub environments `dev` and `production` are each restricted to exactly `main`, with no reviewers.
   - Failure in staging or the e2e means no prod deploy and a red run.
   - The local dev and CI staging credentials manage separate Workers but share storage reach in "speck - dev". The e2e is a quality gate, not a security boundary (§3.2).
   - **Founder-accepted residual risk:** anything merged to `main` runs with the staging and then the prod credential (§3.2).
4. **R2.**
   - **Decided:** approved. The founder will complete the R2 subscription checkout in both accounts and set a billing notification.
   - **Recommended threshold:** a Cloudflare **budget alert** of **$1** of usage-based spend in each account. Budget alerts are account-wide dollar thresholds on usage-based spend, sent once per billing period, and "informational only. They do not pause or limit usage" [V: https://developers.cloudflare.com/billing/manage/budget-alerts/].
   - **Why $1:** expected usage-based spend is $0 (§6; the $0.85/month domain is a registration, not usage). Any charge therefore signals a leak or runaway usage long before the FDN-006 budget of $15/month is at risk.
   - **Optional second alert:** $5 per account. Both accounts at $5 is $10, which stays under $15 with the domain included.
5. **Prod API origin.**
   - **Decided:** as stated: `spectral-api.<prodsub>.workers.dev` now. Move to a second domain (never under `speck.page`) before increment 3, or earlier if Browser Integrity Check blocks agent clients.
6. **Per-agent publish keys.**
   - **Decided:** yes. The e2e uses its own key, `E2E_PUBLISH_KEY`, in the `dev` environment (§3.4).
7. **Residual egress.**
   - **Decided:** N1–N4 (§1.5) are accepted for increment 1. The rule is that the platform injects nothing into artifacts. Revisit before living artifacts or increment 3.
8. **Dashboard bootstrap.**
   - **Decided:** neutral subdomain names, chosen by the founder. The rest of the list stands, plus the staging resources from decision 3.

   **Bootstrap checklist:**

   | Where | What |
   | --- | --- |
   | "speck - dev" | Choose `<devsub>`. |
   | | Workers `spectral-api-dev`, `spectral-view-dev`, `spectral-api-staging`, `spectral-view-staging` (placeholders by name). |
   | | D1 `spectral-dev`, `spectral-staging`. |
   | | R2 checkout, then buckets `spectral-artifacts-dev` and `spectral-artifacts-staging`. |
   | | Budget alert at $1 (optional second at $5). |
   | | Tokens `spectral-dev-deploy` (to the local file) and `spectral-staging-deploy`. |
   | "speck - prod" | Choose `<prodsub>`. |
   | | Workers `spectral-api`, `spectral-view`. |
   | | D1 `spectral-prod`. |
   | | R2 checkout, then bucket `spectral-artifacts-prod`. |
   | | Budget alert at $1 (optional second at $5). |
   | | Token `spectral-prod-deploy`. |
   | | Attach `speck.page` to `spectral-view` at Task D. |
   | GitHub | Environment `dev`: branch policy exactly `main`, no reviewers. Secrets: the staging token, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY`. |
   | | Environment `production`: branch policy exactly `main`, no reviewers. Secrets: the prod token and `CLOUDFLARE_ACCOUNT_ID`. |
   | This machine | `wrangler logout` (decision 9). |

   The free plan allows 10 D1 databases per account [V: D1 pricing]. The dev account uses 2.
9. **Harness rules and `wrangler logout`.**
   - **Decided:** approved (§3.4).
10. **Toolchain and CI changes.**
    - **Decided:** approved (§5). This includes the `ci-local` Node step and `deploy.yml` (§3.4).

## 9. Open questions

- **Q2.** Does `wrangler deploy` without `routes` leave a dashboard-attached Custom Domain alone? The authorization guide implies yes: "as long as the deployment does not add, update, or remove that connection". Exact CLI behaviour is unverified. Task D tests it.
- **Q3.** Does `wrangler deploy` with an account token that has per-Worker Editor and `CLOUDFLARE_ACCOUNT_ID` need anything else, for example to read account metadata? Is D1 Editor offered at product scope? Task A records both.
- **Q6.** The Custom Domain permission discrepancy (§3.3). It can be settled only by Cloudflare or by an account test, which is outside this contract.
- **Closed in revision 2:**
  - Q1: R2 needs a subscription checkout [V]; whether a payment method is needed remains undocumented.
  - Q4: D1 `batch()` is one transaction [V].
  - Q5: moving the zone is no longer needed, since prod stays in the existing account.

## 10. Method

- **Sources:** I read the Cloudflare docs (`index.md` endpoints, the docs search, and the API reference "Accepted Permissions" sections), the PSL raw file, MDN and the npm registry on 2026-12-02, and treated them as data.
- **Spike:** a local browser spike was denied (`external_directory`) and not worked around. The browser claims are labelled [I] and covered by Task B and C tests.
- **No actions taken:** nothing was created on Cloudflare or GitHub. No login, token, deploy, DNS change or spend.
