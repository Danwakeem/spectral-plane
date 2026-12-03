---
id: R-0003
task: T-0011
title: INIT-003 increment 1 design and a scoped Cloudflare deploy credential
author: architect
date: 2026-12-02
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-009, AP-002, AP-008, AP-012, AP-017, AP-024, AP-025]
---

# R-0003 INIT-003 increment 1: design and deploy credential

## 0. Summary

- **Two Workers, two origins.** `spectral-api` is the control plane: one `publishArtifact` capability with HTTP and MCP adapters, plus D1 and R2 bindings. `spectral-view` is the artifact origin. It serves artifact bytes and the self-hosted UI SDK, has **no storage bindings**, and reads through one RPC method on a service binding.
- **Isolation does not depend on the origin alone.** `workers.dev` is on the Public Suffix List, so `<account>.workers.dev` is one *site*: dev API and dev viewer are cross-origin but **same-site**. Three things stop untrusted artifact HTML from acting with API authority, and none of them depends on site separation:
  1. The API uses no cookies. Agents send `Authorization: Bearer`, which browsers never attach automatically.
  2. Every artifact response carries `Content-Security-Policy: sandbox allow-scripts …` without `allow-same-origin`, so the document runs in an opaque origin.
  3. `connect-src 'none'` and `form-action 'none'`.
- **Storage:** R2 for immutable per-version HTML blobs, D1 for metadata (artifacts, versions, links). Not KV: it is eventually consistent, and increment 2 needs version conflicts.
- **Links:** `https://<artifact-origin>/a/<26-char base32, 130-bit random>`. Only `SHA-256(linkId)` is stored. Links are a separate table from artifacts, so increment 3 can revoke or rotate guest links without changing artifact identity.
- **Credential:** one **account API token** (`cfat_`, not tied to the founder's user) with exactly **Account › Workers Scripts Edit** and **Account › D1 Edit** on one account, **no zone, user, billing, membership, token or DNS permissions**, and a 90-day expiry. Agents use it only through a new `scripts/agent-deploy` wrapper with fixed subcommands (the FDN-007 pattern). Prod deploys build from a clean `origin/main` export.
- **The main residual risk:** Workers Scripts Edit cannot be scoped to individual Workers. A leaked token can replace any Worker in the account, and through bindings it can reach any R2 bucket or D1 database in that account. That is why the founder must decide **which account** (decision 1).
- **DIS-006:** self-host pinned `@ui-sdk/web` versions under `/_sdk/` on the artifact origin as Workers static assets. Static-asset requests are free. A module script loaded from a sandboxed (opaque-origin) document needs `Access-Control-Allow-Origin: *` on the SDK files.
- **Cost:** about **$0.85/month** (the already-approved speck.page registration). Everything else fits the Workers Free plan, the R2 free tier and the D1 free tier at dogfood scale. Arithmetic is in §6.
- **First task deploys to `workers.dev` only.** No DNS and no prod domain.

Sources were retrieved on 2026-12-02 unless noted. **[V]** marks a verified fact with its source, **[I]** an inference, **[A]** an assumption, and **[R]** a recommendation.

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

- **`spectral-api`** routes:
  - `POST /v1/artifacts`: publish.
  - `GET /v1/artifacts/{artifactId}`: metadata and view URL.
  - `POST /mcp`: MCP Streamable HTTP, stateless.
  - `GET /healthz`.
  
  It returns **no** `Access-Control-Allow-Origin`. Agents are not browsers and need no CORS, and its absence stops any browser page from reading API responses.
- **`spectral-view`** routes:
  - `GET /a/{linkId}`: artifact HTML.
  - `GET /_sdk/...`: static assets.
  - `GET /robots.txt`: `Disallow: /`.
  - Anything else: 404.
  
  It calls `env.API.resolve(linkId)` on a named `WorkerEntrypoint` of `spectral-api`. Service bindings let "one Worker … call into another, without going through a publicly-accessible URL" [V: https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/].
- **Why the split [R]:** AP-008 requires a separate boundary for untrusted generated content. The viewer never executes artifact code; it only streams bytes. Removing its storage bindings is still defense in depth: a viewer bug (path handling, header injection) cannot write or enumerate storage. The cost is one extra entrypoint. Giving the viewer read-only R2/D1 bindings directly is acceptable if the RPC adds friction. That is an implementation choice, not a founder decision. R2 and D1 bindings have no read-only mode, which is why I prefer RPC [I].
- **Both Workers set `"preview_urls": false`.** With `workers_dev` enabled, Version URLs are enabled by default [V: https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/]. Each one is an extra hostname on the same site that serves the same code, so turning them off keeps the origin inventory to exactly two per environment.
- **R2 public access (`r2.dev`) stays off.** Blobs are reachable only through the viewer. `r2.dev` is itself a public suffix [V: PSL, below].

### 1.2 Capability core and adapters (AP-009)

The core is one module with no transport types. Both adapters call the same function:

```ts
publishArtifact(
  input: { title: string; html: string },          // validated in the core
  ctx:   { principal: AgentPrincipal; now: Date; store: ArtifactStore }
): Promise<Result<{ artifactId: string; version: 1; viewUrl: string },
                  ValidationError | Unauthorized>>
getArtifact(input: { artifactId: string }, ctx): Promise<Result<ArtifactMeta, NotFound | Unauthorized>>
```

- **Validation (core):**
  - `html` is at most 1,048,576 UTF-8 bytes.
  - `title` is 1–200 code points.
  - The content type is fixed to `text/html; charset=utf-8`.
  
  These are the same limits as the T-0004 task, so the pilot's tests can be reused.
- **Authorization (core):** every call needs an `AgentPrincipal`. The HTTP adapter resolves it from `Authorization: Bearer <publish key>`, and so does the MCP adapter (the same header on the Streamable HTTP request). The Worker compares SHA-256 of the presented key against a secret allow-list (`PUBLISH_KEY_HASHES`, one entry per agent, labelled). This is not increment 3's human sign-in. It exists so that a public endpoint cannot be used by anyone to host HTML (phishing) on the product's domain. Decision 4.
- **MCP adapter [R]:** `createMcpHandler` from the Cloudflare Agents SDK "creates a callable stateless MCP request handler from an MCP SDK v2 server factory" and needs no Durable Object, protocol session or WebSocket [V: https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/]. One tool, `publish_artifact`, returns `structuredContent`, as in the T-0004 pilot. Risk: `agents` is at 0.34.1 and `@modelcontextprotocol/server` at 2.4.0 on npm [V: registry.npmjs.org, 2026-12-02], so expect churn. Keep the adapter thin so swapping it is cheap.
- **HTTP adapter:** a plain `fetch` handler with a small router. No framework in increment 1. The runtime framework is still open (AGENTS.md), and two routes don't need one.

### 1.3 Storage (AP-014)

| Store | Holds | Why |
| --- | --- | --- |
| **R2** bucket `spectral-artifacts-<env>` | `artifacts/<artifactId>/v<n>.html`, immutable | Blob store. Egress is free [V: https://developers.cloudflare.com/r2/pricing/]. Immutable per-version keys make increment 2 (versions, rollback) an additive change. |
| **D1** database `spectral-<env>` | `artifacts`, `versions`, `links` | Relational and transactional, enough for increment 2's version conflicts. The free plan allows 10 databases [V: https://developers.cloudflare.com/d1/platform/pricing/]. |
| KV | not used | Eventually consistent, so it is a poor fit for publish-then-view and for increment 2's optimistic concurrency [I]. Not used, which keeps it off the token. |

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

- **Publish order:** write the R2 object first, then insert the D1 rows in one `batch`. A failure leaves at worst an orphan blob that nothing points to, never a row pointing at a missing blob. D1 `batch` atomicity is something I believe but did not verify in this task: **open question Q4**, checked in task 1.
- **Fallback [R]:** a D1-only design fits (maximum row or BLOB size 2,000,000 bytes [V: https://developers.cloudflare.com/d1/platform/limits/] against our 1 MiB limit). It would avoid R2 if enabling R2 turns out to need a payment method (Q1). But the free plan's 500 MB per-database limit [V: same page] would fill after about 2,500 versions of 200 KB. Use it only as a stopgap.

### 1.4 Unguessable link scheme

- `linkId` = 130 bits from `crypto.getRandomValues`, encoded as 26 characters of lowercase Crockford base32. Lowercase base32 survives case-folding and is readable aloud. At 2^130 possibilities, guessing is infeasible at any request rate [I].
- **The URL** is `https://<artifact-origin>/a/<linkId>`. The internal `artifactId` (UUIDv7) never appears in public URLs.
- **Storage:** D1 stores only `SHA-256(linkId)`. A D1 dump or a leaked token's SQL access therefore does not reveal working links.
- **Lookup:** the viewer hashes the incoming id and looks it up. Unknown and revoked ids return the same 404 with no timing-relevant branch, so the response is not an oracle.
- **Leak paths, closed by headers (§1.5):**
  - `Referrer-Policy: no-referrer`: the link does not reach third parties.
  - `X-Robots-Tag: noindex, nofollow` and `robots.txt`.
  - `Cache-Control: no-store`: shared caches don't keep a capability URL, and increment 2 rollbacks take effect immediately.
- **Not foreclosed:** a link can later pin a version, be revoked, or require sign-in (increment 3) without changing artifact identity.

### 1.5 Boundary between the API origin and the artifact origin

**Facts that shape it:**

- [V] `workers.dev` is in the **PRIVATE DOMAINS** section of the Public Suffix List (Cloudflare's block, alongside `pages.dev` and `r2.dev`) [https://publicsuffix.org/list/public_suffix_list.dat, retrieved 2026-12-02]. The registrable domain ("site") of `spectral-api-dev.<sub>.workers.dev` is therefore `<sub>.workers.dev`. Every Worker in one account shares that site: same-site, cross-origin.
- [V] Worker hostnames take the form `<worker-name>.<account-subdomain>.workers.dev` [https://developers.cloudflare.com/workers/configuration/routing/workers-dev/].
- [V] `speck.page` is not on the PSL. FDN-003 already notes a PSL submission before public launch if artifacts move to per-artifact subdomains.

**Artifact response headers (`spectral-view`, every `/a/*` response):**

```http
Content-Type: text/html; charset=utf-8
Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads;
  default-src 'none'; script-src 'unsafe-inline' https://<artifact-origin>/_sdk/;
  style-src 'unsafe-inline' https://<artifact-origin>/_sdk/; img-src data: blob: https://<artifact-origin>/_sdk/;
  font-src data: https://<artifact-origin>/_sdk/; media-src data: blob:; connect-src 'none'; form-action 'none';
  frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
X-Robots-Tag: noindex, nofollow
Cache-Control: no-store
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), payment=(), clipboard-read=()
```

(The CSP is a single header line. It is wrapped here for reading.)

**Why artifact content cannot read API cookies or call the API with a user's authority:**

1. **There is no ambient authority to steal.** The API authenticates only with an `Authorization: Bearer` header supplied explicitly by an agent's HTTP or MCP client. Browsers never attach it automatically. The API sets no cookies, and Workers on `workers.dev` set none for us [I: nothing in our code sets `Set-Cookie`]. CSRF and cookie riding therefore have nothing to ride, even though dev API and dev viewer are same-site.
2. **The artifact document has an opaque origin.** The CSP `sandbox` directive "enables a sandbox for the requested resource similar to the `<iframe>` sandbox attribute … enforcing a same-origin policy". It works only in the HTTP header, not in `<meta>` [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox]. Without `allow-same-origin`, "the resource is treated as being from a special origin that always fails the same-origin policy (potentially preventing access to data storage/cookies …)" [V: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe]. The header is set by our Worker, not by the artifact author, so artifact HTML cannot remove it. The artifact therefore cannot read `document.cookie` or storage of the artifact origin, and it cannot read *other* artifacts: they are other URLs on an origin it does not share, and the viewer sends no CORS headers on `/a/*`.
3. **It cannot reach the network.** With `connect-src 'none'`, `fetch`, XHR, WebSocket and EventSource are blocked. With `form-action 'none'`, form submissions are blocked. Even if they were allowed, a request to the API would carry no credentials (point 1) and the response would be unreadable (no CORS).
4. **It cannot frame or be framed.** `frame-src 'none'` and `frame-ancestors 'none'`. Popups cannot escape the sandbox because `allow-popups-to-escape-sandbox` is not granted.
5. **For increment 3, not foreclosed but constrained [R]:** when human sign-in adds cookies, the control plane must sit on a custom domain that is *neither* under `speck.page` *nor* on `workers.dev`, because any dev artifact on `<sub>.workers.dev` is same-site with every API there. Session cookies would use the `__Host-` prefix (Secure, no `Domain`, `Path=/`), "only sent to the host that set them, and not to any other host on the domain" [V: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie], plus `SameSite=Lax` or stricter. **Rule for increment 1: never set a cookie on any `workers.dev` host.**

**Residual channels, accepted:**

- Top-level self-navigation (`location = 'https://evil/?d=…'`) and DNS prefetch can carry data out. The only data the artifact has is its own content and its own link, both already known to its author. A guest's IP is visible to whoever the artifact navigates to, but only after the guest's click or a scripted navigation. Accepted for increment 1 [I].
- `'unsafe-inline'` scripts are necessary: artifacts are single-file HTML. Isolation rests on points 1–4, not on script restriction.
- **Opaque origins break `localStorage`/`sessionStorage` and cookies inside artifacts [I].** That fits increment 1, which has no living state; "living artifacts" are a later objective. Task 1's browser test records how a sample artifact behaves.

## 2. Environments

| Env | API origin | Artifact origin | D1 / R2 | DNS |
| --- | --- | --- | --- | --- |
| dev | `spectral-api-dev.<sub>.workers.dev` | `spectral-view-dev.<sub>.workers.dev` | `spectral-dev` / `spectral-artifacts-dev` | none |
| prod (later) | decision 3; recommended for increment 1: `spectral-api.<sub>.workers.dev` | `speck.page` (Workers Custom Domain) | `spectral-prod` / `spectral-artifacts-prod` | created by Cloudflare when the custom domain is added |

- **The `<sub>` account subdomain** is set once in the dashboard: `<YOUR_ACCOUNT_SUBDOMAIN>.workers.dev` [V: workers-dev page above]. That is a founder action, and it is free.
- **Browser Integrity Check:** all requests to a `workers.dev` hostname pass through it, and it cannot be turned off there. Some default library `User-Agent`s get **error 1010 before the Worker runs** [V: workers-dev page]. Agents' HTTP and MCP clients must send a descriptive `User-Agent`. Task 1 tests this. If an agent's MCP client is rejected, that is a reason to move the API to a custom domain early.
- **Prod DNS (do not create now):**
  - A Workers Custom Domain on the apex `speck.page`: "Cloudflare will create DNS records and issue necessary certificates on your behalf". Custom Domains "do not support wildcard DNS records" [V: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/]. Per-artifact subdomains would therefore need a route plus a proxied wildcard record later. Not in increment 1.
  - Optional `www.speck.page` → apex: a proxied placeholder record (`AAAA 100::`) plus a redirect rule [V: same page].
  - [R] Because this domain hosts untrusted content and sends no mail, add anti-spoofing records when the zone gets DNS: TXT `v=spf1 -all`, TXT `_dmarc` `v=DMARC1; p=reject`, and a null MX (`0 .`). This is general email-security practice, not a Cloudflare-specific claim.
- **The founder attaches the custom domain once in the dashboard,** so the agent token needs no zone permissions (§3). Whether `wrangler deploy` leaves a dashboard-added Custom Domain alone when the config has no `routes` is **open question Q2**. Docs show that a dashboard change *is* overwritten in the analogous `workers_dev` case: "the `workers.dev` route will be re-enabled the next time you deploy" [V: workers-dev page].

## 3. Credential design

### 3.1 Token

| Field | Value |
| --- | --- |
| Type | **Account API token** (prefix `cfat_`). These "act as service principals with their own specific set of permissions" and suit CI/CD; Workers and D1 are listed as compatible [V: https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/]. Being account-owned, it cannot carry User permissions and keeps working without the founder's user session. |
| Name | `spectral-agent-deploy` |
| Permissions | **Account › Workers Scripts Edit**, **Account › D1 Edit**. Nothing else. |
| Resources | Account: the one account chosen in decision 1. Zones: none. |
| Expiry | 90 days ("Token expiration" field [V: https://developers.cloudflare.com/fundamentals/api/get-started/create-token/]). The founder rotates it: create the new token, replace the file, revoke the old one. A reminder is an executive-log item. |
| IP filtering | None for now [R]. "Client IP Address Filtering" exists [V: create-token page], but a home IP is usually dynamic. Revisit if deploys move to a fixed egress. |
| Storage | `~/.config/spectral-plane/cloudflare-deploy.json` (`{"account_id": …, "token": …}`, mode 0600), written by the founder. It is already covered by the existing harness denies on `*.config/spectral-plane/*` (shell) and `~/.config/spectral-plane/*` (read and edit). |

**Permission names:**

- The permissions reference lists **Workers Scripts Edit** ("Grants write access to Cloudflare Workers scripts") and **D1 Edit** ("Grants write access to D1") [V: https://developers.cloudflare.com/fundamentals/api/reference/permissions/].
- The same page also renders a second table using **Write** in place of **Edit** (`Workers Scripts Write`, `D1 Write`), and the template page uses the Write names. I take these as the same groups under two labels [I]. The founder should pick whichever label the dashboard shows. **Edit is full CRUDL** ("`Edit` is full CRUDL … access") [V: create-token page].

**Why not the "Edit Cloudflare Workers" template:** Cloudflare's CI guide uses that template [V: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/]. It bundles Workers Routes Write (zone), Workers Scripts Write, Workers KV Storage Write, Workers Tail Read, Workers R2 Storage Write, **Account Settings Read**, **User Details Read** and **User Memberships Read** [V: https://developers.cloudflare.com/fundamentals/api/reference/template/]. Every item beyond Scripts is dropped:

| Template item | Dropped because |
| --- | --- |
| Workers Routes (zone) | The founder attaches `speck.page` once in the dashboard (§2). Dev uses `workers.dev`. |
| KV Storage | No KV in increment 1. |
| R2 Storage | The founder creates the two buckets once. The Workers use bindings. Whether the deploy API validates a bucket binding without an R2 permission is **open question Q3**. If deploy fails without it, add **Workers R2 Storage Read** first, and **Edit** only by founder decision. |
| Tail Read | Optional. Logs contain request URLs, and the link ids in them are capabilities. Add later if debugging needs it. |
| Account Settings Read | "Grants read access to Account resources, account membership, and account level features" [V: permissions page]. Not needed when `CLOUDFLARE_ACCOUNT_ID` is supplied [I; confirmed or refuted by task 1's first deploy]. |
| User Details / Memberships | User permissions; an account token cannot hold them anyway. |

**Why D1 Edit:** remote migrations (`wrangler d1 migrations apply --remote`) need it. The alternative is that the founder runs every schema change, which puts the founder in the loop for routine work, against AP-025.

### 3.2 What a leaked token can and cannot do

| A leaked token **can** | A leaked token **cannot** |
| --- | --- |
| Upload, replace or delete **any** Worker script in the account, including prod `spectral-view`. It could therefore serve attacker HTML on `speck.page` and on `workers.dev` hosts, which is the most serious impact. | Read or change **billing**, payment methods or subscriptions (no Billing permission) |
| Read the code and non-secret config of any Worker | Add or remove **account members**, or read the member list (no Account Settings or Memberships) |
| Overwrite Worker secrets such as `PUBLISH_KEY_HASHES`, and so grant itself publishing. Reading secret values back is not possible through the API, as I understand it [I]. | Create, read or change **API tokens** (no API Tokens permission). It cannot mint a broader token. |
| **Transitively, through a Worker it deploys:** read, write or delete any **R2 bucket, KV namespace, D1 database or Durable Object** in the account, because bindings need no token permission [I, from how bindings work]. This is why decision 1 matters. | Touch **DNS** of `speck.page` or any other zone, zone settings, SSL, WAF, Registrar, or transfer the domain (no zone permissions; Registrar is not even account-token compatible [V: account-owned-tokens page]) |
| Run arbitrary SQL on, create or delete any D1 database in the account. It would get artifact metadata, `SHA-256` link hashes and principal labels, but not working links (§1.4). | Change **account settings**, Access/Zero Trust policies, or any non-Workers product |
| Possibly change the account's `workers.dev` subdomain, which would break dev URLs. I believe this sits under Workers Scripts permissions [I, unverified]. | Incur charges on an account on the **Workers Free** plan: over-limit requests fail rather than bill [V: Workers limits, "Requests 100,000/day" on Free, https://developers.cloudflare.com/workers/platform/limits/]. **Caveat:** if R2 billing is enabled (Q1), a hostile Worker could generate R2 operations billed above the free tier. |

**Detection:** new tokens use a scannable prefix (`cfat_`), "which allows credential scanning tools to detect leaked tokens" [V: account-owned-tokens page]. GitHub secret scanning on a public repository is expected to catch a committed token [I].

### 3.3 Wrapper: `scripts/agent-deploy` (FDN-007 pattern)

Bash, Linux-first, per FDN-008. It has fixed verbs and no pass-through of arbitrary wrangler arguments:

```text
scripts/agent-deploy deploy  dev|prod api|view     # wrangler deploy --config <fixed path> --env <env>
scripts/agent-deploy migrate dev|prod              # wrangler d1 migrations apply <db> --remote --env <env>
scripts/agent-deploy secret  dev|prod api NAME     # value from stdin; NAME must be on a fixed allow-list
scripts/agent-deploy verify                        # token status only (GET /accounts/<id>/tokens/verify)
```

Behaviour [R]:

1. **Fails closed** if the token file is missing or unreadable. There is no fallback to `wrangler login` or OAuth.
2. **Prod builds from reviewed code only.** For `prod` it runs `git archive origin/main` into a fresh `$TMPDIR/spectral-plane/deploy.XXXX`, then `npm ci --ignore-scripts` there. The code that runs while the token is in the environment therefore comes from merged, reviewed code and lockfile-verified packages, not from the agent's working tree or `node_modules`. For `dev` it uses the worktree, but the same checks apply.
3. **Refuses risky configs.** It refuses a wrangler config that has a `build` section, because a custom build `command` is "executed in the `sh` shell" during deploy [V: https://developers.cloudflare.com/workers/wrangler/custom-builds/] and would inherit the token. It also refuses `routes`/`custom_domain` (the founder owns the prod domain) and any `.env`/`.dev.vars` in the deploy directory, because Wrangler reads system variables from `.env` files [V: https://developers.cloudflare.com/workers/wrangler/system-environment-variables/].
4. **Runs with a clean environment:** `env -i HOME="$scratch" PATH=/usr/bin:/bin:<node dir> CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… WRANGLER_SEND_METRICS=false`. That drops `NODE_OPTIONS`, `WRANGLER_LOG`, proxies, and any token-printing debug level. `set +x` throughout. Output passes through a filter that redacts `cfat_[A-Za-z0-9_-]+`.
5. **Tests offline:** `scripts/agent-deploy.test.sh` stubs `wrangler` and `npm` and runs in `ci-local`. It asserts the env scrubbing, the refusals, prod-from-`origin/main`, and the absence of the token in output.

**Honest limit [I]:** like FDN-007, this protects against *accidental* exposure and enforces policy for a cooperating agent. It is not a boundary against a deliberately hostile process running as the same OS user, which could read the file by a path the text-matching rules don't catch. The token's scope must therefore be acceptable if leaked (§3.2). Point 2 is the strongest control: in prod, only reviewed code runs with the token.

### 3.4 Proposed harness rules (do not edit `opencode.jsonc`; founder or executive applies)

```jsonc
{ "action": "shell", "resource": "*scripts/agent-deploy *", "effect": "allow" },
// raw wrangler stays denied (existing "wrangler *", "npx wrangler *"); close common aliases:
{ "action": "shell", "resource": "*node_modules/.bin/wrangler*", "effect": "deny" },
{ "action": "shell", "resource": "npm exec wrangler*", "effect": "deny" },
{ "action": "shell", "resource": "npm exec -- wrangler*", "effect": "deny" },
// Wrangler's OAuth cache from any past founder `wrangler login` (path per OS; macOS shown) [I]:
{ "action": "read", "resource": "~/Library/Preferences/.wrangler/*", "effect": "deny" },
{ "action": "read", "resource": "~/.wrangler/*", "effect": "deny" },
{ "action": "shell", "resource": "*.wrangler/config*", "effect": "deny" },
{ "action": "read", "resource": "*.dev.vars*", "effect": "deny" }
```

- **Founder action:** if `wrangler login` was ever run on this machine, run `wrangler logout` there. An OAuth session would grant far more than this token and would bypass the wrapper.
- **Local dev without deny rules getting in the way:** `npm run dev` runs `wrangler dev` with local bindings only. It is not matched by the denies and needs no credential. With no token in the environment and no OAuth cache, any remote operation fails closed [I].

## 4. DIS-006: UI SDK loading

The SDK is `@ui-sdk/web`, AP-013's standard. Its artifact guide loads `<script type="module" src="https://cdn.jsdelivr.net/npm/@ui-sdk/web@<version>/browser/web.js">` pinned to an exact version, and inlines or self-publishes `web.css` [V: https://ui-sdk.dev/docs/guides/claude-artifacts]. The package is Apache-2.0, latest `0.1.0-beta.23`, with 20 published versions [V: https://registry.npmjs.org/@ui-sdk%2Fweb].

| | Pinned CDN (jsDelivr) | **Self-host on the artifact origin [R]** |
| --- | --- | --- |
| Durability (tenet 2, "outlive the chat") | Depends on a third party keeping the version online | We keep every version we ever served |
| Guest privacy | jsDelivr sees every guest's IP and timing | No third party |
| CSP | Adds `https://cdn.jsdelivr.net/npm/@ui-sdk/web@<v>/` to `script-src`. CSP path matching is relaxed after redirects [I], and the host serves all of npm. | Only `https://<artifact-origin>/_sdk/` |
| Cost | $0 | $0: "Requests to static assets are free and unlimited" [V: https://developers.cloudflare.com/workers/platform/pricing/] |
| Work | None | Vendor pinned versions into the viewer's static assets. A script rewrites the CDN URL to `/_sdk/@ui-sdk/web@<v>/browser/web.js` on publish, or authors use the local path. |
| Licence | n/a | Apache-2.0 allows redistribution with its NOTICE/LICENSE, which we ship alongside |

**Recommendation:**

- Serve `/_sdk/@ui-sdk/web@<exact version>/…` from the viewer Worker's static assets, immutable per version.
- Add new versions by PR (allow-list). Never use `latest`.
- Add a `_headers` file for `/_sdk/*`. `_headers` rules are applied to static-asset responses [V: https://developers.cloudflare.com/workers/static-assets/headers/]. It sets:

  ```text
  /_sdk/*
    Access-Control-Allow-Origin: *
    Cross-Origin-Resource-Policy: cross-origin
    Cache-Control: public, max-age=31536000, immutable
    X-Content-Type-Options: nosniff
  ```

  **Why ACAO is required [I]:** `type="module"` scripts are fetched in CORS mode. A sandboxed artifact has an opaque origin (`Origin: null`), so even a same-host module load is cross-origin. Without `Access-Control-Allow-Origin: *` the SDK would fail to load. Task 3 checks this in a real browser.
- **Resulting CSP:** the one in §1.5. `script-src 'unsafe-inline' https://<artifact-origin>/_sdk/`. I use the explicit origin rather than `'self'` because how `'self'` matches inside a CSP-sandboxed (opaque-origin) document is a subtlety I did not verify [I]. Publishing could optionally rewrite jsDelivr `@ui-sdk/web@<v>` URLs to the self-hosted path. If a requested version isn't vendored, reject the publish with a clear error rather than allowing the CDN.

## 5. Toolchain proposal (for founder or executive approval; not decisions)

| Item | Proposal | Why |
| --- | --- | --- |
| Runtime | Node.js 26 (local `v26.14.0`), pinned via `.nvmrc` and `engines` | Same as the T-0004 benchmark (`experiments/T-0004/languages.conf`) |
| Package manager | **npm** (11.x, ships with Node) with a committed `package-lock.json`, `npm ci --ignore-scripts` in CI and deploy | One fewer tool. The benchmark used npm. pnpm 12.25.1 is a fine alternative if workspaces grow. Still open per AGENTS.md. |
| Layout | One npm workspace: `packages/core`, `workers/api`, `workers/view` | Modular monolith (AP-008). The core imports no Workers types. |
| Workers CLI | `wrangler` pinned exactly at **4.170.0** (npm latest, 2026-12-02), devDependency | Pinned so deploy behaviour changes only by PR |
| Tests | Vitest 5.x with **`@cloudflare/vitest-plugin` 1.10.2**, which "runs your Vitest tests inside the Workers runtime" with local bindings via Miniflare. It "replaces `@cloudflare/vitest-pool-workers`" [V: https://developers.cloudflare.com/workers/testing/vitest-integration/ and …/migrate-to-vitest-plugin/] | Real `workerd`, local D1/R2, offline. Core tests run in plain Vitest. |
| Browser check | Playwright (Chromium) E2E against `wrangler dev` locally: asserts the CSP sandbox, blocked `fetch`, unreadable `document.cookie`, and that the SDK loads | Proves §1.5 and §4 behaviourally (AP-017) rather than by header snapshot |
| TypeScript | `tsc --noEmit` type check (npm latest `typescript` is 7.0.2) | |
| Local loop | `npm run dev` → `wrangler dev` for both Workers with local bindings, no credentials | |
| CI | `scripts/ci-local` gains one step: if `package.json` exists, `npm ci --ignore-scripts && npm run check && npm test` (Playwright as a separate opt-in step until browsers are cached on the runner). The GitHub workflow needs `actions/setup-node`. That is a change to `.github/workflows/work-check.yml` (not a governance file under AGENTS.md, but it touches the required check, so the executive should approve it). | One definition of checks (FDN-005) |

## 6. Cost (increment 1, dogfood scale)

**Assumptions [A]:**

- 300 publishes per month.
- 30,000 artifact views per month (1,000 per day).
- Mean HTML size 200 KB; every version kept.
- 1 SDK asset fetch per view.
- 10 API metadata reads per day.

| Meter | Usage (arithmetic) | Free allowance [V] | Cost |
| --- | --- | --- | --- |
| Worker requests | views 1,000/day + API (300/30 ≈ 10 publishes + 10 reads)/day ≈ **1,020/day** | 100,000/day (Workers Free) [pricing page] | $0 |
| Static-asset requests (SDK) | 1,000/day | free and unlimited [pricing page] | $0 |
| R2 storage | 300 × 0.2 MB = **0.06 GB** added per month | 10 GB-month [R2 pricing] | $0 |
| R2 Class A (put) | **300/month** | 1,000,000/month | $0 |
| R2 Class B (get) | **30,000/month** | 10,000,000/month | $0 |
| D1 rows read | ~3 rows/view × 1,000 + small ≈ **3,100/day** | 5,000,000/day [D1 pricing] | $0 |
| D1 rows written | ~3 rows/publish × 10 ≈ **30/day** | 100,000/day | $0 |
| D1 storage | well under 1 MB/month | 5 GB total (500 MB per database) | $0 |
| Domain (FDN-003, already approved) | $10.20/year ÷ 12 | n/a | **$0.85** |
| **Total** | | | **≈ $0.85/month** of $15 |

**Headroom:**

- Workers Free reaches its daily limit at roughly 98× this view rate: (100,000 − 20) ÷ 1,020 ≈ 98.
- The first binding limit is Workers' 100,000 requests/day. When it is reached, Workers fail closed until 00:00 UTC (R-0001 §4.5) rather than billing.

**What could incur charges:**

1. **Upgrading to Workers Paid:** $5.00/month minimum [V: pricing page, example 1 "Subscription $5.00"]. Not needed for increment 1. It becomes a founder decision when real viewers arrive.
2. **R2 above its free tier, if a payment method is on file:** $0.015/GB-month, $4.50 per million Class A, $0.36 per million Class B [V: R2 pricing]. At the volumes above this is $0. Whether enabling R2 at all requires a payment method or subscription step is **Q1**: Cloudflare's billing policy describes "Enable" as purchasing a subscription for paid add-ons [V: https://developers.cloudflare.com/billing/understand/billing-policy/], and I could not confirm from public docs whether R2's free tier goes through that flow.
3. **More than 10 D1 databases:** impossible on Free.

## 7. Implementation plan (smallest first)

**Task A: core, API Worker and dev deploy path (workers.dev only).**
- Scope:
  - `packages/core` with `publishArtifact` and `getArtifact`.
  - `workers/api` with the HTTP and MCP adapters, D1 migrations, R2 binding, and `PUBLISH_KEY_HASHES`.
  - `scripts/agent-deploy` with its offline test.
  - The `ci-local` Node step.
- Acceptance criteria:
  1. Vitest-plugin tests: publish over HTTP and over MCP calls the same core function; the stored blob and D1 rows match.
  2. Validation limits match T-0004 (byte and code-point edge cases).
  3. A missing or wrong key gets 401 / `isError`.
  4. No `Access-Control-Allow-Origin` header and no `Set-Cookie` on any API response.
  5. `agent-deploy.test.sh` passes in `ci-local`.
  6. After the founder creates the token, buckets and DB, one `scripts/agent-deploy deploy dev api` succeeds. Its permission outcome answers Q3 and Account Settings, and is recorded.
  7. `curl` and one MCP client with a descriptive UA reach `/healthz` (no 1010).
- Needs from the founder: decisions 1, 2 and 4; the token, `workers.dev` subdomain, D1 `spectral-dev` and R2 bucket created by the founder.

**Task B: viewer Worker and link scheme (workers.dev only).**
- Scope:
  - `workers/view` with `/a/<linkId>` via RPC `resolve`.
  - `links` table, link minting in `publishArtifact`, and the §1.5 headers.
  - `robots.txt`; `preview_urls: false` on both Workers.
- Acceptance criteria:
  1. Unknown and revoked ids return identical 404s.
  2. Only hashes are stored.
  3. A Playwright test on the deployed dev viewer confirms that, inside an artifact, `document.cookie` access and `localStorage` fail; `fetch` to the API origin is blocked by CSP; and the response headers match §1.5 exactly.
  4. `spectral-view` has no D1 or R2 binding (asserted from the wrangler config in a test).

**Task C: self-hosted SDK (DIS-006).**
- Scope: vendor an allow-listed `@ui-sdk/web` version into the viewer's static assets with `_headers` (§4); a publish-time check that rejects non-vendored SDK versions.
- Acceptance criteria:
  1. A Playwright test renders a sample artifact using an SDK component from `/_sdk/` under the sandbox CSP, and the console shows no CSP violations.
  2. Removing ACAO in a test makes it fail, which proves the header is required.
  3. LICENSE/NOTICE are shipped.

**Task D: prod on speck.page (after founder decisions 3 and 5).**
- Scope: the founder attaches the `speck.page` Custom Domain to `spectral-view` and adds the anti-spoofing DNS records; prod D1/R2; `agent-deploy deploy prod` from `origin/main`.
- Acceptance criteria:
  1. The Task B Playwright test passes against `https://speck.page`.
  2. A second prod deploy leaves the dashboard Custom Domain in place (answers Q2).
  3. The dogfood artifact (the executive plan viewer) is published by an agent and opened by the founder as a guest.

## 8. Founder decisions needed

1. **Which Cloudflare account hosts Spectral Plane?** A leaked token reaches every Worker, D1 database and (through bindings) R2 bucket in that account (§3.2).
   - (a) The existing account that holds `speck.page`.
   - (b) A new, dedicated free account, with the `speck.page` zone moved to it (feasibility unverified, Q5).
   - **Recommendation:** (a) **if** that account has no other Workers, R2, D1, KV or Durable Objects you care about; otherwise (b).
2. **Approve the deploy token as specified in §3.1:** an account token with Workers Scripts Edit and D1 Edit on one account, no zone, user, billing, member or token permissions, 90-day expiry, no IP filter, stored at `~/.config/spectral-plane/cloudflare-deploy.json`, used only via `scripts/agent-deploy`.
   - Alternatives: (b) also grant Workers R2 Storage Read or Edit if Q3 requires it; (c) prod deploys only from GitHub Actions with an environment secret. Option (c) needs a founder-only review rule on `.github/workflows/**`, because agents merge their own PRs.
   - **Recommendation:** approve as specified now. Revisit (c) before increment 3 brings private data.
3. **Prod API origin for increment 1.**
   - (a) `spectral-api.<sub>.workers.dev`.
   - (b) A subdomain of a second domain you own or buy.
   - Never a subdomain of `speck.page`.
   - **Recommendation:** (a) now. (b) is required before increment 3 cookies (§1.5 point 5), or earlier if Browser Integrity Check blocks agent clients.
4. **Publishing requires a per-agent publish key in increment 1.**
   - (a) Yes, keys hashed in a Worker secret.
   - (b) No auth until increment 3.
   - **Recommendation:** (a). Otherwise anyone can host phishing HTML on `speck.page`.
5. **`workers.dev` subdomain name and the custom domain attachment.** Both are dashboard actions by you: choose `<sub>`; later, attach `speck.page` to `spectral-view`.
   - **Recommendation:** a neutral `<sub>`, since it appears in dev and maybe prod API URLs. Attach the domain only at Task D.
6. **Harness rules in §3.4.**
   - **Recommendation:** approve. Also run `wrangler logout` on this machine if you have ever logged in.
7. **Toolchain (§5):** npm, Vitest with `@cloudflare/vitest-plugin`, wrangler 4.170.0 pinned, Playwright, and the `ci-local` Node step. These are executive-level, but they touch the required CI check.
   - **Recommendation:** approve.

## 9. Open questions

- **Q1.** Does enabling R2 on a Free account require adding a payment method or a subscription step? Not established from public docs. If yes, it is a founder decision. The D1-only stopgap is in §1.3.
- **Q2.** Does `wrangler deploy` without `routes` remove a dashboard-added Custom Domain? Task D tests this.
- **Q3.** Does deploying a Worker with an R2 bucket binding need an R2 token permission? Does `wrangler deploy` with `CLOUDFLARE_ACCOUNT_ID` need Account Settings Read? Task A's first deploy answers both.
- **Q4.** Are D1 `batch()` statements atomic as a unit? Task A confirms this from docs and a test.
- **Q5.** Can a Registrar-held zone be moved between accounts, and what does that cost? This matters only if decision 1 is (b).

## 10. Method and spike

- I read the Cloudflare docs through their markdown endpoints (`<page>/index.md`) and the docs search endpoint, and read the PSL raw file, MDN, the npm registry and the ui-sdk.dev guide, all on 2026-12-02. I treated fetched content as data.
- No local spike was run: the claims I could not verify need a Cloudflare account or a real browser, and the harness denies `wrangler`. They are listed as **[I]** or as questions above.
- Nothing was created on Cloudflare: no account access, no token, no `wrangler login`, no deploy, no DNS.
