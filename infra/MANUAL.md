# Manually managed resources

Everything here was set up by hand (by the founder, or once by the executive through the API) and is not applied by any pipeline, with three exceptions declared in OpenTofu and applied by CI: the **existence** of the two Workers, five [DNS records](#dns-records-managed-by-opentofu) of `speck.page`, and the [OAuth KV namespace](#kv-namespace-for-oauth-managed-by-opentofu) ([OpenTofu](#opentofu-applied-by-ci); FDN-018, FDN-019, R-0004 §3).

**Never write a secret value in this file, a PR, an issue or a chat.** The repository is public.

- Values are as recorded on 2026-12-04, some of them reported by the founder or executive. "Unknown" means no record states it; check the dashboard and fill it in.
- Cloudflare account: **"speck - prod"**, the only account used (R-0003 §8 decision 1). Every resource of ours in it is prefixed `spectral-`; it may hold other, unrelated resources.
- Whoever changes something below updates this file in the same change.
- Agents are never given a Cloudflare API token, deploy credential or any secret below. The agents' harness does, however, have an **authenticated Cloudflare MCP server**: under FDN-015 the executive may use it (any provisioning needs the founder's confirmation), and workers and reviewers may not. That is a harness rule, not OS isolation (R-0004 §4.2).

| Resource | Section |
| --- | --- |
| workers.dev subdomain, Workers, D1, R2, resource tags, budget alerts | [Cloudflare](#cloudflare) |
| Deploy token, publish keys | [Credentials](#credentials-and-rotation) |
| State bucket, infra tokens, passphrase, one-time setup | [OpenTofu](#opentofu-applied-by-ci) |
| Environments `production` and `infra` | [GitHub](#github) |
| Flag key, billing limits, flags | [PostHog](#posthog) |
| Domain and DNS | [Domain](#domain) |
| Customers' own domains: what is set up, the founder's test, going live | [Custom domains](#custom-domains) |
| KV namespace `spectral-oauth-prod` | [KV namespace for OAuth](#kv-namespace-for-oauth-managed-by-opentofu) |

## Cloudflare

### Public identifiers

The founder approved committing these on 2026-12-05. They are identifiers, not credentials. They also appear in `infra/inventory.json`, `infra/workers.tf` and `infra/dns.tf`.

| What | ID |
| --- | --- |
| Account "speck - prod" | `90528c07259eef641944362705203ac4` |
| Worker `spectral-api` | `f2eda54220aa48578a0be2d9e2aa99de` |
| Worker `spectral-view` | `f5e88f264d8b4041bd70e6d4c1c17e85` |
| Zone `speck.page` | `1f1f3c43f6985ef5408b3439a07d11b3` |

The account also holds unrelated founder resources (other Workers, and the R2 bucket `sst-state`). They are never imported, looked up one by one or changed by this repository. CI's collision check does list **every** Worker in the account and keeps each one's ID and name for the run.

### Account workers.dev subdomain

- **Value:** `spectral-plane`. The API is `https://spectral-api.spectral-plane.workers.dev`.
- **Change:** dashboard, Workers & Pages, the account's subdomain setting. Changing it means releasing the old name before claiming the new one (that is how this one was set), and it breaks every `workers.dev` URL, including issued view URLs on that host. Avoid it.

### Workers

| Worker | State |
| --- | --- |
| `spectral-api` | Code, settings and deploys belong to `workers/api/wrangler.jsonc` and `deploy.yml`, not to hand edits. The Worker itself was created by hand. |
| `spectral-view` | Code, settings and deploys belong to `workers/view/wrangler.jsonc` and `deploy.yml`, not to hand edits. The Worker was created by hand (as a placeholder, replaced by the first deploy of Task B). `workers.dev` on, preview URLs off. |

- **New Worker:** create it by name first (the per-Worker token scope needs it to exist), tag it, then add it to the deploy token's scope. An agent PR then adds it to `infra/` (the CI token cannot create Workers).
- CI may look up by ID, or import, only the IDs pinned in `scripts/infra-gate` ("APPROVED"), which are those above and the three [DNS records](#dns-records-managed-by-opentofu). Adding one needs a change there and approval: under FDN-022 the executive may approve Spectral Plane's own targets within approved scope, recorded in the task contract; the founder approves anything else.
- OpenTofu declares only that these two exist. It ignores every setting, so Wrangler stays their only writer.

### Logs stay in Workers Logs (T-0256)

A Worker's logs must not be exported (a Tail Worker, Logpush, an `observability` destination, an `otlp` or `logfwdr` binding) without a decision: what is published on a `node:diagnostics_channel`, as the Agents SDK does with its events, reaches a Tail Worker without passing the log guard. `scripts/deploy-guard` refuses these in both Wrangler configs, so allowing one is a reviewed change to the guard. The guard reads only the repository: add no Tail Worker or Logpush job by hand in the dashboard either, and select no export destination in the account's agent tracing settings (Observability settings), where the traces an `otlp` binding sends would be exported from. Cloudflare Traces for the `speck.page` domain can also be exported from the dashboard alone (the domain's trace settings, with an export destination made under Observability > Destinations), and the guard cannot see it: it would send request URLs and query strings, which hold unlisted page links and sign-in callback codes, so do not turn it on or choose a destination without a founder decision.

### D1 database

- **Name:** `spectral-prod`. **ID:** `07ee53db-49de-49d3-88de-391c5c5a160c` (also in `workers/api/wrangler.jsonc`; not a secret).
- Schema changes are migrations in `workers/api/migrations/`, applied by `deploy.yml`. Do not edit the schema by hand.
- **Do not restore it** (R-0005 §6.5). A Time Travel restore overwrites the database in place: pages taken down since would show again at once, and updates saved since would be forgotten and their version numbers used again. **Nobody restores the production database under this design.** Any restore needs a separate procedure, approved by the founder, that stops both serving and writing first, and starts them again only when take-downs, migrations and history have been reconciled; repeating the take-downs afterwards is not enough. That procedure does not exist yet, so a damaged database is reported to the founder and nothing is restored.
- **Replacing it** destroys artifact metadata; it needs a founder decision.

### Cloudflare Images (pictures made small; T-0085, R-0014 §3)

Added to `spectral-api` as the Worker binding `IMAGES` (`"images": {"binding": "IMAGES"}` in `workers/api/wrangler.jsonc`). It resizes and re-encodes a picture inside Cloudflare's service when a picture is added, so that nobody has to shrink files by hand. No resource is created by hand or by OpenTofu: there is nothing to import.

- **The switch is a code constant, on since T-0132 (2026-12-16):** `IMAGE_SHRINK` in `workers/api/src/images.ts` is `{ on: true }`. (There is no PostHog flag: `spectral-image-shrink` no longer exists.) If Images does not answer, nothing breaks: a picture is stored as sent, up to 500,000 bytes, and a larger one is refused with words that tell the agent to make it smaller.
- **Free allowance:** 5,000 unique transformations a month on the Free plan, which every account is on by default. One upload is one transformation, two for a PNG that has to be re-encoded as a JPEG. Past the allowance Images refuses new transformations (error `9422`) and charges nothing on the Free plan ("You will not be charged for exceeding the limits in the Free plan"; Cloudflare's pricing page, read 2026-12-16); the Worker then stores the picture as sent as above. The feature never stops working and never bills.
- **Never press "Activate Cloudflare Images & Stream"** in the dashboard without a founder decision. That checkout is the paid plan: $0.50 per 1,000 unique transformations past its allowance, charged to the account's card (FDN-006, AP-025). The founder's check, 2026-12-16: "I never bought images paid a plan"; the account has never completed that checkout, and it stays un-activated.
- **Location data is stripped by us (T-0136), not by Cloudflare.** The binding has no `metadata` option and in production (2026-12-16) the JPEG it returned still held the photo's GPS values, which rolled T-0132's first deploy back. The core removes Exif, XMP, IPTC and comments from every JPEG the shrinker returns (`stripJpegMetadata`); the smoke's "made small" step checks it on production. A picture stored as sent (Images not answering) still keeps whatever it came with.
- **Turn it off:** a one-line PR setting `IMAGE_SHRINK` to `{ on: false }` (or removing the binding). Pictures already stored keep showing.
- **The deploy token** `spectral-prod-deploy` has no Images permission, and Cloudflare's pages do not say that the binding needs one (read: images/transform-images/bindings, which names no permission; the claim that none is needed is inferred). If a deploy with the binding fails on a permission or on Images not being enabled, the smoke's rollback restores the previous version; the founder then adds the permission the error names to the token in the dashboard (never the paid activation), and records it here.
- **Watch:** the smoke prints `smoke: image: made small: …` and how long a 2.5 MB upload took, not judged. `deploy.yml` leaves `SMOKE_EXPECT_IMAGE_SHRINK` unset, so a refusal by Images does not roll a deploy back. Read the deploy's smoke output: `smoke: ok: image: made small: …` means Images answered; `smoke: image: made small: not checked (the photo was refused as before …)` means it did not (pictures are stored as sent, up to 500,000 bytes). `SMOKE_EXPECT_IMAGE_SHRINK=1 scripts/smoke` fails if nothing made the photo small.

### Browser Run (screenshots of pages; T-0110, R-0018 §7.5)

Added to `spectral-api` as the Worker binding `BROWSER` (`"browser": {"binding": "BROWSER"}` in `workers/api/wrangler.jsonc`). It takes one screenshot of a page's public address after the page is published or revised, for the card on `/pages`. No resource is created by hand or by OpenTofu, and no API token is used: the Worker calls `env.BROWSER.quickAction("screenshot", ...)`. There is no flag (FDN-063); the cap below is what limits it.

- **Founder's plan check, 2026-12-15:** the founder confirmed in chat that **the Cloudflare account is on Workers Free.**
- **What Cloudflare's pages said on 2026-12-15** [read: developers.cloudflare.com/browser-rendering/pricing/ (modified 2026-11-20), /browser-rendering/limits/ (2026-12-10), /browser-run/pricing/ (2026-11-20)]: Workers Free has **10 minutes of browser time a day**, past which Browser Run answers `429` ("Browser time limit exceeded for today") until the next UTC day, and the pages list no overage rate for Free and no step to enable the product, no payment method and no token permission for the binding. Workers Paid includes 10 hours a month, then $0.09 an hour. The pages do not say in words that a Free account is never billed; that rests on the `429` and on no Free rate.
- **The condition: free only. On any plan change (to Workers Paid, or any paid Browser Run use), the cap must be judged again before the change.** Our own cap (`SCREENSHOT_CAP` in `packages/core/src/capabilities.ts`: 40 calls a day, 40 an owner (T-0126: equal to the day's calls while there is one user; **the per-account share must be judged again before other people are invited**, R-0020 B4), 360,000 ms a day, about 3 hours a month at most) was written to stay inside Paid's included 10 hours, so it would hold; but the number is the founder's to confirm, and a new charge needs the founder's confirmation (FDN-006, AP-025).
- **Turn it off:** remove the `browser` block from `workers/api/wrangler.jsonc` in a PR (the code does nothing without the binding), or ask for the daily stop to be written by hand: `INSERT INTO screenshot_stops (day, created_at) VALUES ('YYYY-MM-DD', ...)` stops one UTC day. Pictures already stored keep showing.
- **The deploy token** `spectral-prod-deploy`: Cloudflare's pages name no permission for the binding (not tried until the first deploy). If the first deploy with the binding fails on a permission or on Browser Run not being enabled, the smoke's rollback restores the previous version; the founder then enables it or adds the permission the error names to the token in the dashboard, and records it here.
- **Watch:** `screenshot_calls` in D1 holds one row per call, its milliseconds (T-0126: the browser time Cloudflare reports in `X-Browser-Ms-Used` if the answer carries it, else the measured wall-clock time of the call, an upper bound; 15,000 only for a call that never returned) and how it ended (`stored`, `discarded`, `refused`, `failed`).

### Durable Objects (T-0251, FDN-111, R-0028 §3)

`spectral-api` declares one Durable Object class, `AgentChat` (`workers/api/src/agent-chat.ts`), bound as `AGENT_CHAT` in `workers/api/wrangler.jsonc` with the migration `v1`, `new_sqlite_classes`. One object holds one chat's messages and its sockets (T-0263; `workers/api/README.md`, "The assistant's chats"). `wrangler deploy` creates the namespace; nothing is made by hand or by OpenTofu. The first deploy with the class (PR #309) succeeded with the existing deploy token, so no further permission was needed. `scripts/deploy-guard` allows exactly this binding, class and migration, on this Worker only.

- **Cost: $0 on Workers Free, with the SQLite backend only** (the key-value backend, `new_classes`, is billed and is refused by the guard). Free limits, as read on 2026-12-23: 100,000 requests a day, 13,000 GB-s a day of duration, 5 million rows read and 100,000 written a day, 5 GB stored in all. Past a limit, operations fail; daily limits reset at 00:00 UTC.
- **On any plan change (to Workers Paid), the caps must be judged again before the change:** Paid bills Durable Objects past their included amounts, and our only cap on them is who may use the assistant and 50 chats an account.
- **Rollback rule: `spectral-api` cannot be rolled back to a version from before the class was added.** This holds for `deploy.yml`'s automatic rollback, `wrangler rollback` and the dashboard. Later versions roll back among themselves as before, until another change of a class (a new, renamed, deleted or transferred one) draws a new line.
- **Do not revert the commit that added the class**: a config without the class would not remove it, and deleting it takes a `deleted_classes` migration, which deletes its stored data and is a founder's decision.

**If the smoke of the deploy that adds the class fails.** The founder sees a red `deploy` run whose `rollback` step says `FAIL: api: wrangler rollback failed` (Cloudflare refuses), while the viewer is rolled back to its previous version. Production is then the new API (for the deploy that added it, the old behaviour plus an empty class) with the previous viewer. Nobody rolls back by hand: the executive is told, reads the `smoke` step for what failed, and fixes forward (a flaky failure: re-run the workflow while the commit is still the head of `main`; the applied migration is not applied again). If a future deploy that adds or changes a class is refused at the `deploy` step on the API (for example the token may not create a namespace), nothing changed and both Workers stay as they were; record the permission the error names under "Deploy token" below.

### Workers AI (the assistant's model; T-0257, FDN-109, FDN-119)

`spectral-api` has the Worker binding `AI` (`"ai": {"binding": "AI"}` in `workers/api/wrangler.jsonc`). One function calls it (`workers/api/src/model.ts`), from a turn of the assistant's chat (T-0263). No resource is created by hand or by OpenTofu, and no API token is used. `scripts/deploy-guard` allows exactly this binding, on this Worker only, and refuses any config that names a gateway.

- **Cost: $0 on Workers Free** (the founder's plan check of 2026-12-15, "Browser Run" above). Read on 2026-12-23 [developers.cloudflare.com/workers-ai/platform/pricing/]: 10,000 neurons a day free for the whole account, reset at 00:00 UTC; on Workers Free a call past it **fails** (error 3036, HTTP 429) and is not billed.
- **What would charge:** (1) a move to **Workers Paid**: use past 10,000 neurons a day is then billed at $0.011 per 1,000; (2) an **AI Gateway with unified billing named in a call**: it spends prepaid credits. No gateway is named in the call or in any config.
- **On any plan change (to Workers Paid, or any paid Workers AI use), judge the caps again before the change.** A new charge needs the founder's confirmation (FDN-006, AP-025).
- **The caps** are our own stop: `MODEL_CAP` in `packages/core/src/capabilities.ts`, per UTC day 10 pages and 400 neurons an account, 8,000 neurons overall. Each call is counted in D1 (`model_calls`) at its worst case before it is made. They count only our calls: anything else on the account that uses Workers AI shares the 10,000.
- **Local runs never reach it:** Workers AI has no local simulation, so `npm run dev` is `wrangler dev --local` and the tests' copy of the config has no `ai` binding. **Running `wrangler dev` without `--local` on the real config would call the real account.**
- **Who may use it now (T-0263): the operator's own account only**, the one holding the GitHub identity `HOUSE_GITHUB_ID`. There is no screen yet. Everyone else is told it is not available and nothing is sent. Opening it to others is a code change (`assistantPerson` in `capabilities.ts`), with no setting or flag; do it only after the `-external` line below is answered.
- **Turn it off:** remove the `ai` block from `workers/api/wrangler.jsonc` in a PR (without the binding the code makes no call).
- **The deploy token** `spectral-prod-deploy`: whether it may add this binding is not tried. If the first deploy fails on a permission, the smoke's rollback restores the previous version; record the permission the error names under "Deploy token" below.
- **Before anyone else's words are sent:** answers for the chosen model named it with a `-external` suffix (R-0029 §6, R-0030). The executive holds the line until Cloudflare has answered.
- **Watch:** `model_calls` holds one row per call: day, account, whether it began a page, neurons and how it ended (`settled`, `over`, `unreported`, `failed`, or `started` if it never came back). No words are kept. After the first real call, check that it says `settled`: `over` means Cloudflare reported more than the worst case we reserve, so `MODEL_CAP`'s arithmetic is wrong; `unreported` means the binding gave no neuron figure and every call is counted at its worst case.

### Pictures by address (T-0088, R-0014 §5)

The API Worker fetches a picture from an address an agent gives (`add_image` with `imageUrl`). It creates no resource and needs no new binding or permission; the Worker already runs with `global_fetch_strictly_public` (kept by `scripts/deploy-guard`), and the one new table, `image_fetches`, comes with migration `0011` applied by `deploy.yml`.

- **Behind a flag, off by default:** `spectral-image-fetch` (PostHog, managed with `bash scripts/agent-flags`). While it is off, `imageUrl` is refused with words that say fetching by address is not available, and base64 upload is unaffected. The executive turns it on, and only after reading the result of T-0088 on what Cloudflare does and does not say about a public name that resolves to a private address (it is inferred, not documented, that such a request goes nowhere).
- **Limits that cost nothing:** 100 fetches a day for one account, at most 3,000,000 bytes read, 10 seconds, two redirects. The fetch uses the Worker's ordinary subrequests, within the Free plan's allowance.
- **Turn it off:** set `spectral-image-fetch` to 0% (`bash scripts/agent-flags`). Nothing is fetched from the next flag lookup; the cache keeps an "on" answer for up to 30 seconds. Pictures already stored keep showing.
- **Watch:** the smoke prints `smoke: image: by address: …`. After the flag is on, `SMOKE_EXPECT_IMAGE_FETCH=1 scripts/smoke` fails if the flag is off or the far side gives no picture.

#### Erasing a page for good (founder only, by hand; R-0005 §6.4)

Taking a page down hides it and can be undone; it deletes nothing. For content that must never come back:

1. **Take the page down** (an agent can, with `take_down_artifact`, or the executive with `scripts/agent-artifact take-down ID`), and note its artifact ID.
2. In the Cloudflare dashboard, open R2, bucket `spectral-artifacts-prod`, and delete everything under `artifacts/<artifactId>/`. Every version of the page is there.
3. If the title is private too, replace it in D1, in `artifacts` and in `versions` (both hold titles). If the page has state, its slots and changes (R-0007) are in `state_slots` and `state_changes`: they hold values that may be private too, and are deleted with the `artifacts` row (`ON DELETE CASCADE`), or by hand with `DELETE FROM state_slots WHERE artifact_id = '<artifactId>'` and the same on `state_changes`.
4. **Never put the page back.** It would show an error, not the page.

An old title can be recovered from D1's Time Travel for 7 days on the Free plan (30 on Workers Paid), which is no reason to restore: see the rule above. The pages themselves are not in D1.

### R2 bucket

- **Name:** `spectral-artifacts-prod`. R2 is subscribed on the account, so usage above the free tier is billed.
- **Replacing it** destroys stored artifacts; it needs a founder decision.

### Resource tags

- **Value:** `project=spectral-plane` on both Workers, the D1 database and the R2 bucket.
- **Change:** dashboard, Manage Account > Resource Tagging, or the Tagging API (public beta). Needs Super Administrator, Workers Admin or Tag Admin. Wrangler cannot set them.
- **List:** `GET /accounts/<account_id>/tags/resources?tag=project=spectral-plane`.

### Budget alerts

- **Values** (usage-based spend, in "speck - prod"):
  - "Spectral Budget Alert" at **$1**, enabled (R-0003 §8 decision 4).
  - "Default budget alert (auto-created)" at **$10**, created by Cloudflare.
  - There is no $5 alert (R-0003's optional second one).
- Expected usage spend is $0, so any alert needs a look.
- Alerts inform only; they neither pause nor cap usage.
- **Change:** Manage Account > Billing > Billable Usage. There is no API for it. Raising the monthly budget itself ($15, FDN-006) is a founder decision.

## Credentials and rotation

### Deploy token `spectral-prod-deploy`

- **Kind:** account API token (`cfat_…`) in "speck - prod".
- **Permissions:** Workers Editor on `spectral-api` and `spectral-view` only, and **D1 Write** (account-wide; confirmed sufficient by the first deploy). No zone, user, billing, member, token or tag permission.
- **Lifetime:** 90 days. **Created:** 2026-12-03 by the founder. **Expires:** around **2027-03-03**; rotate before then. IP filter: none.
- **Stored:** only as the `CLOUDFLARE_API_TOKEN` secret of the GitHub environment `production`.

**Rotate** (before expiry, or at once if it may have leaked):

1. Dashboard, Manage Account > Account API Tokens: create a new token named `spectral-prod-deploy` with exactly the permissions above, expiring in 90 days. (If it leaked, revoke the old one first.)
2. Replace the secret, pasting the value at the prompt so it stays out of shell history:
   `gh secret set CLOUDFLARE_API_TOKEN --env production --repo Danwakeem/spectral-plane`
3. Prove it works: re-run the latest `deploy` run of `main` (or let the next merge deploy). It must pass.
4. Revoke the old token.
5. Record the new expiry date here.

### The standing smoke page (T-0159)

`scripts/smoke` makes its own page with the `e2e` key, and a page made with a key never lets visitors change its data (only a signed-in owner in the app turns that on). So the "setting on" path, where a visitor's change is accepted, is checked against one page you set up once. One-time steps (private terminal or browser):

1. Make or pick a **public** page you own (a copy of a template from Browse is enough), and in the app tick "visitors can change data" for it.
2. Give the page a slot called `smoke`: a visitor can change a slot but never make one. Ask an agent to call `set_state` on the page with key `smoke`, value `"ready"` and `baseSeq` 0. The agent must use a key of your own account: another account's key cannot change the page.
3. Copy the page's link id: the 26 characters after `/a/` in its public address. Add them as the secret: GitHub, repository Settings, Environments, `production`, `SMOKE_STANDING_LINK`, or in a terminal pasting at the prompt: `gh secret set SMOKE_STANDING_LINK --env production --repo Danwakeem/spectral-plane`.

Without the secret the smoke prints `smoke: standing page: skipped (SMOKE_STANDING_LINK is not set)` and passes. With it, each deploy's smoke reads the page as a visitor, changes the slot `smoke` to a new value and reads it back marked as a visitor's. The page's `smoke` slot is the only thing the smoke ever writes there; one visitor change per deploy counts toward the page's daily limit for visitor changes.

**If the step fails** (`smoke: FAIL: standing page: …`, and the deploy rolls back): the page's setting is off or the page was archived, taken down, deleted or its link changed (`guest reads` fails), the slot `smoke` was removed (same line), or the product stopped accepting a visitor's change (`guest change` fails). Find out which in the app, fix the page (or make a new one and replace the secret), and re-run the deploy. To stop the check, delete the secret.

### Publish keys

(R-0009, accepted by the founder on 2026-12-12; code in T-0055, scripts and this section in T-0056.)

**What this is.** Every client that publishes has its own key. Each key is **one secret on the `spectral-api` Worker**. Its name says whose key it is. Adding or removing a client is adding or deleting one secret in the Cloudflare dashboard. It works from a phone, and no list can go stale. Your password manager is the one place where keys are kept. Everything else is a copy.

**Never** paste a key into a chat, a pull request, an issue, a URL or a Text variable. The repository is public.

#### The rules

**Name.** The secret's name gives the key's label. Only these three shapes work. Any other name that starts with `KEY_` is ignored without a message, so a typo makes a key that does nothing.

| Label | Secret name |
| --- | --- |
| `e2e` | `KEY_E2E` |
| `founder` | `KEY_FOUNDER` |
| `agent:` and a name | `KEY_AGENT_` and the same name in capitals, with every `-` written as `_`. Example: `agent:claude-code-desk` is `KEY_AGENT_CLAUDE_CODE_DESK`. |

After `agent:` use lower-case letters and digits, with single `-` between words: no empty word, and no `-` at the start or end. Use short made-up computer names (`desk`, `laptop`), never your name or a real hostname: the label is sent to PostHog to choose flags. `guest` is not a label and never works.

**Value.** One of two forms. Anything else (a space, a new line after the key, a symbol, too short, too long) opens nothing, and `whoami` then says the key is not accepted.

- **The key itself:** 32 to 128 letters and digits, nothing else. In the password manager, make a password of 40 characters, letters and digits only, no symbols. Do not use exactly 64 characters that are all 0-9 and a-f (or A-F): such a value is refused, because it looks like a fingerprint pasted without its `sha256:`.
- **Its fingerprint:** `sha256:` and then 64 lower-case hex characters. Making one needs a terminal (below). Use it for the keys you set up at a computer anyway, `founder` and `e2e`: a secret that holds only a fingerprint cannot give the key away.

**Type: Secret, never Text.** Cloudflare lets you add a variable as Text or as Secret. The Worker can't tell them apart, so a key added as Text works, but its value then stays readable in the dashboard to anyone who opens the Worker's settings, and the next code deploy removes it. A `KEY_…` name under `vars` in `workers/api/wrangler.jsonc` would put a working key in a public repository: `scripts/deploy-guard` refuses that. Every procedure below says **Secret**; check it each time.

**Two clients can't share a key.** If two `KEY_…` secrets hold the same key, that key opens nothing. Make a new key for each.

#### Where keys live

- **The password manager** holds every key in plaintext, one item per key, named `speck ` and its label (for example `speck agent:claude-code-desk`). If a copy is lost or stale, paste it again from there.
- **`e2e`** is also kept in GitHub: the secret `E2E_PUBLISH_KEY` of the environment `production`, used by `scripts/smoke`. GitHub never shows it again, so the password manager item is how you check it by hand.
- **`SMOKE_STANDING_LINK`** is the link id of the standing page the smoke uses to check a visitor's change with the setting on (T-0159), kept as the secret `SMOKE_STANDING_LINK` of the environment `production`. It is a link, so treat it as a secret: never in the repository, a task record or a chat. Set it up once (see "The standing smoke page" below).
- **Copies on computers:** `~/.config/spectral-plane/publish-key` (the key `scripts/agent-publish` and the executive's `scripts/agent-artifact` use; mode `600`), `~/.config/spectral-plane/publish-key-founder` (your own key), and Claude Code's own MCP setting. A copy can be deleted and made again from the password manager.
- **Cloud sessions** have the key as a network secret saved on the claude.ai environment. The session never sees it: its network proxy puts it on every request to the API. For the same reason a cloud session cannot test another key (the proxy replaces any `Authorization` header with the saved one).

| Label | Secret name | Value form | Plaintext kept in | Now |
| --- | --- | --- | --- | --- |
| `e2e` | `KEY_E2E` | fingerprint | password manager (`speck e2e`) and GitHub `E2E_PUBLISH_KEY` | **old list** (GitHub's key only; not yet in the password manager) |
| `founder` | `KEY_FOUNDER` | fingerprint | password manager (`speck founder`); file `publish-key-founder` | **old list** (key file on the first laptop only) |
| `agent:claude-cloud` | `KEY_AGENT_CLAUDE_CLOUD` | key | password manager; the claude.ai environment's network secret | not made yet: cloud sessions use `agent:claude-code` from the old list |
| `agent:claude-code` | none | | key file `publish-key-claude-code` and Claude Code's setting on the first laptop | **old list** |
| `agent:claude-code-COMPUTER` | `KEY_AGENT_CLAUDE_CODE_COMPUTER` | key | password manager; Claude Code's setting on that computer | not made yet |
| `agent:claude` | none | | key file `publish-key` on the first laptop | **old list** |
| `agent:claude-COMPUTER` | `KEY_AGENT_CLAUDE_COMPUTER` | key | password manager; file `publish-key` on that computer | not made yet |

"Old list" means the key is still checked against the secret `PUBLISH_KEY_HASHES` (see [until the migration ends](#until-the-migration-ends)) and has no `KEY_…` secret. Pages already made under `agent:claude` and `agent:claude-code` keep those labels, and every new key may still update and take them down.

**Flags.** Only the labels `e2e` and `agent:…` are sent to PostHog to choose flags; any other label, `founder` included, is treated as `guest` (`workers/api/src/flags.ts`, `flagDistinctId`). So a `KEY_FOUNDER` key sees only the flags that are on for guests. A flag aimed at `agent:claude-code` needs each new `agent:…` label added (`bash scripts/agent-flags list`, then `target`), or it is off for that client. Flags fail closed: a missed label switches a feature off, never on.

#### Before you change any key

1. **Check that no deploy is running:** GitHub, repository, Actions, workflow `deploy`: nothing "in progress". Each add or delete of a secret makes a new deployment of the Worker, and a deploy that fails rolls back to the version recorded before it, and a version carries its secrets' values. So a key added or deleted while a deploy runs can be undone by that deploy's rollback.
2. **What to expect** (measured in production on 2026-12-12 with a throwaway key): the Worker can list its secrets. After adding a key, some requests were still refused for about 8 seconds, so wait ten seconds before you test it. After deleting a key it was refused within about 3 seconds and stayed refused.
3. **The rollback check is only partly done.** Seen on 2026-12-12: two deploys failed their smoke and the automatic rollback ran unattended and succeeded both times. Before the second, the secrets `KEY_E2E` and `KEY_AGENT_CLAUDE_CLOUD` had been added in the dashboard with no deploy running; the rollback went back to the version that held them, and both names were still listed afterwards. Whether a rollback puts back a key you deleted, or removes one added while a deploy was running, has not been tried. So after any rollback of `deploy` (the `deploy` run shows a rollback step), check with `whoami` every key you deleted recently: if it works again, delete its secret again. Check that every key you added recently still works. If the `deploy` run's rollback step itself fails, change no key and tell the executive.

#### Add a key (phone and password manager only)

Example: a new computer called `desk`, for Claude Code in a terminal. Dashboard labels are from Cloudflare's documentation and have not been checked on a phone; if a choice named here is not offered, stop and tell the executive rather than picking another.

1. **Make the key.** In the password manager, create an item `speck agent:claude-code-desk`. Generate its password: 40 characters, letters and digits only, no symbols. Save it.
2. **Check no deploy is running** (above).
3. **Add it to Cloudflare.** Dashboard, Workers & Pages, `spectral-api`, Settings, Variables and Secrets, Add. **Type: Secret** (not Text). Name: `KEY_AGENT_CLAUDE_CODE_DESK`. Value: copy the password from the password manager and paste it; make sure nothing follows it, not even a new line. Deploy. Wait ten seconds.
4. **Put it on the computer and in Claude Code.** At that computer, open the password manager and copy the key. In a bash terminal in the repository (on a Mac type `bash` first), run:

   ```sh
   IFS= read -rs k        # paste the key, press Enter. Nothing is shown.
   claude mcp remove spectral --scope local   # only if it already exists
   claude mcp add --transport http --scope local spectral \
     https://spectral-api.spectral-plane.workers.dev/mcp --header "Authorization: Bearer $k"
   unset k
   ```

   The key is not on screen, and the shell history keeps only the text `$k`. It does appear for a moment in the arguments of the `claude` process, where another program of yours on that computer could read it; there is no way to avoid that with `claude mcp add`. Claude Code then keeps the key in plain text in its own settings file, which is a copy like any other. The entry named `spectral` in `--scope local` takes precedence over the repository's `.mcp.json` entry of the same name (reported, not re-checked: step 5 shows which key is used).
5. **Check it.** Start Claude Code in the repository and ask: "call `whoami` on spectral". It must answer `agent:claude-code-desk` and `key-secret`. If it says the key is not accepted, the secret's name or value differs from what you pasted: fix the secret in Cloudflare (steps 3 and 4 again) and ask again.
6. **If this computer also runs the executive's scripts,** repeat steps 1 to 3 for `agent:claude-desk` (secret `KEY_AGENT_CLAUDE_DESK`), then write the key file. If the computer already has a `publish-key` file (the first laptop does: the old `agent:claude` key, which is in no password manager), the first command below keeps it as `publish-key.old` until the new key is proven. Running the block a second time leaves an existing `publish-key.old` alone, so the old key is never lost. Without a trailing new line and without the key on screen:

   ```sh
   mkdir -p ~/.config/spectral-plane
   [ -e ~/.config/spectral-plane/publish-key.old ] || [ ! -e ~/.config/spectral-plane/publish-key ] || mv ~/.config/spectral-plane/publish-key ~/.config/spectral-plane/publish-key.old
   IFS= read -rs k        # paste the key, press Enter
   (umask 077; printf %s "$k" > ~/.config/spectral-plane/publish-key)
   chmod 600 ~/.config/spectral-plane/publish-key   # the mask does not change an existing file
   unset k
   scripts/agent-artifact whoami
   ```

   `whoami` must print `label: agent:claude-desk` and `via: key-secret`. `printf %s` writes no new line after the key (the scripts accept one, but a new line in a secret's value would open nothing). The scripts refuse a key file that others can read. If `whoami` does not print that, put the old file back (`mv ~/.config/spectral-plane/publish-key.old ~/.config/spectral-plane/publish-key`) and fix the secret first. Once it does, `publish-key.old` can stay until step 11 of the migration.
7. **Flags:** ask the executive to add the new label to the flags that name the old labels.

For a **cloud session**, steps 1 to 3 are the same with `agent:claude-cloud` (`KEY_AGENT_CLAUDE_CLOUD`). Check the key from a terminal first (below), and only then save it as the network secret in the claude.ai environment settings (which you can do from the phone). In a new cloud session, `SPECTRAL_AGENT_PROXY=session scripts/agent-artifact whoami` must print `label: agent:claude-cloud`.

**Check a key by hand** (any computer with a terminal; never in a chat, never as a command-line argument):

```sh
IFS= read -rs k        # paste the key, press Enter. Nothing is shown.
printf 'header = "Authorization: Bearer %s"\n' "$k" |
  curl -q -sS --config - https://spectral-api.spectral-plane.workers.dev/v1/whoami; echo
unset k
```

The answer `{"label":"…","via":"key-secret"}` names the key. An `unauthorized` answer means the key is not accepted (wrong name, wrong value, or not yet: wait ten seconds). The key goes to `curl` on its standard input, so it is not in `curl`'s arguments.

**Make a fingerprint** (a terminal; the output is safe to show):

```sh
IFS= read -rs k        # paste the key, press Enter
printf %s "$k" | shasum -a 256 | cut -c1-64
unset k
```

The value to save is `sha256:` followed by those 64 characters, with nothing else around it.

#### Remove a key

1. Check that no deploy is running.
2. Dashboard, Workers & Pages, `spectral-api`, Settings, Variables and Secrets: find the `KEY_…` secret by its name, delete it, Deploy. Look at the list of `KEY_…` names while you are there: each should be one you know.
3. The key is refused within a few seconds. To see it, run the check above with that key: it must say `unauthorized`. Delete the password manager item and any copies (key files, Claude Code's setting, GitHub's secret for `e2e`).

Pages that key made stay, recorded under its label. Other keys are untouched.

#### A device is lost or stolen

On the phone: the **Remove a key** steps, for every key that device held (for example `KEY_AGENT_CLAUDE_CODE_DESK` and `KEY_AGENT_CLAUDE_DESK`). That is all that is needed: every other computer keeps working. If the device may have done damage, the executive can list what that label made (`scripts/agent-artifact show`), and any other key can take a page down.

#### Replace a key that may have leaked

Check that no deploy is running. In the password manager, generate a new password for that item. In the dashboard, edit the same secret (type Secret), paste the new value, Deploy, wait ten seconds. Put the new value into the client and check it with `whoami`. Until then only that client is refused. For `e2e`, follow the next procedure instead.

#### Replace the `e2e` key

The smoke check in every deploy sends the key in GitHub's `E2E_PUBLISH_KEY`, so both sides must match, or the smoke gets a refusal and the deploy rolls back. Give GitHub a key only after it is proven to work.

1. Check that no deploy is running. Don't merge anything until step 6.
2. In the password manager, make a new password for `speck e2e`: 40 characters, letters and digits only. **Turn symbols off in the generator before you generate**: most password managers add symbols unless told not to, and one symbol makes the Worker ignore the secret. Never use the same key for two secrets: a key held by two `KEY_…` secrets opens nothing.
3. In the dashboard, add or edit the secret `KEY_E2E` (**Secret**). Its value is either the key or, better, `sha256:` and the key's fingerprint (made at a terminal, above). Deploy. Wait ten seconds.
4. **Check the new key with `whoami`** (the check above, at a computer with a terminal; this one step can't be done from a phone). It must say `e2e` and `key-secret`. If it does not, fix the secret and check again. **Don't touch GitHub until it does.**
5. Set the GitHub secret to the same key: on the GitHub settings page (repository, Settings, Environments, `production`, `E2E_PUBLISH_KEY`, update), or in a terminal, pasting at the prompt: `gh secret set E2E_PUBLISH_KEY --env production --repo Danwakeem/spectral-plane`.
6. Re-run the latest `deploy` run of `main`. Its smoke must pass.

If the smoke says `HTTP publish: status 401`, the Worker does not accept the key GitHub sends, and the deploy rolls back. The causes, as met on 2026-12-12: the secret was never deployed on `spectral-api` (the executive can list the Worker's secret names); the key has a symbol in it; the same key is in two secrets; or the two copies differ (a space or a new line). Fix the cause, then repeat steps 3 to 6 with a new key.

While the old list still holds an `e2e` key, a wrong `KEY_E2E` leaves GitHub's current key working through the list, which is why step 4 comes first. Once the old list is deleted, `KEY_E2E` is the only one: editing it makes GitHub's key stop working until step 5, so do steps 3 to 6 together and don't merge in between.

#### Migration from the old list (checklist)

The principles: add before you remove, prove before you replace. The Worker reads the old list and the `KEY_…` secrets together until the end, so a key works as long as it is in either. No client's key is replaced until its new key has answered `whoami` correctly. No step's way back needs a file on the first laptop.

- [x] **0. At the first laptop, once, first of all:** copy the whole of `~/.config/spectral-plane/publish-key-hashes.json` into a password manager item `speck old key list`. From now on the way back needs the password manager, not the laptop. (Hashes only; it holds no key.)
- [x] **1. Code that reads `KEY_…` secrets and answers `whoami`** (T-0055). Deployed. `whoami` says `legacy-list` or `key-secret`.
- [x] **2. Scripts and this manual** (T-0056). Merged on 2026-12-12.
- [x] **3. The throwaway-key probe**, done on 2026-12-12: the Worker lists its secrets; a new key was accepted within about ten seconds; a deleted key was refused within about three seconds. The rollback check is only partly done (see above).
- [x] **4. `e2e`:** the procedure **Replace the `e2e` key**. Done on 2026-12-12 (the `deploy` run's smoke passed with the new key). The old `e2e` key stays valid through the old list until step 9.
- [x] **5. Cloud sessions:** `agent:claude-cloud`, as under **Add a key**. Only after it is proven from a terminal, replace the network secret in the claude.ai environment. In a new cloud session `SPECTRAL_AGENT_PROXY=session scripts/agent-artifact whoami` must say `agent:claude-cloud`. Done on 2026-12-12: a cloud session answered `agent:claude-cloud`, `key-secret`.
- [ ] **6. Each computer** (put off by the founder on 2026-12-12; the computers keep working through the old list) (**Add a key**, steps 1 to 6), and **`founder`** (a new key in the password manager, `KEY_FOUNDER`, type **Secret**, holding its fingerprint, your local file `publish-key-founder`, checked with `whoami`).
- [ ] **7. Flags:** add the new labels to every flag that names `agent:claude-code` or `agent:claude` (`bash scripts/agent-flags list`, then `target`).
- [ ] **8. Check every client you use:** each `whoami` says `key-secret`. One that says `legacy-list` is still on an old key: repeat step 6 for it.
- [ ] **9. Delete the secret `PUBLISH_KEY_HASHES`** in the dashboard (Deploy), with no deploy running. Re-run the latest `deploy` of `main`; its smoke must pass. A client you missed in step 8 is refused until you give it a new key. A missing list does not disable the `KEY_…` secrets.
- [ ] **10. The executive removes the old list from the code** (task K-3).
- [ ] **11. Seven days after step 10:** delete the item `speck old key list`, the old key files and `publish-key-hashes.json` on the first laptop, any `publish-key.old`, and the old `agent:claude-code` key from Claude Code's settings.

**The way back.** None of it needs the first laptop.

- **Before step 4:** revert the code change with a pull request. The old list was never touched, so every key works. Any `KEY_…` secret is ignored.
- **After step 4, before step 9, if the code change itself must be reverted:** the old code reads only the list, so a key that exists only as a `KEY_…` secret (the new `e2e`, the new cloud key) would stop working. First take `speck old key list` from the password manager, add the new keys' fingerprints (without `sha256:`) under their labels, check the file as under "until the migration ends", and paste it into `PUBLISH_KEY_HASHES`. Then revert.
- **After step 9, before step 10:** paste `speck old key list` back into `PUBLISH_KEY_HASHES`. The old keys work again beside the new ones; wait ten seconds before you test.
- **After step 10:** the code no longer reads the list, so pasting it back does nothing on its own. First revert task K-3's change with a pull request, then paste the list. That is why step 11 waits seven days.

#### Until the migration ends

The old way is still read, and `e2e`, `agent:claude`, `agent:claude-code` and `founder` still depend on it until their steps above are done. **Do not add new labels to it**: new keys are `KEY_…` secrets. (The old list accepts any label, `guest` included, and a `guest` key would be counted as a guest's.)

- `PUBLISH_KEY_HASHES` is a **Worker secret** on `spectral-api`: one JSON object of key label to lowercase SHA-256 hex, e.g. `{"e2e":"<64 hex>","agent:<name>":"<64 hex>"}`. A missing or malformed value disables only this list. It can't be read back, and it is replaced as a whole, so every change to it goes through the file `~/.config/spectral-plane/publish-key-hashes.json` on the first laptop, which must hold **every label that is still on the list**. A label left out stops working; without `e2e` the next deploy fails its smoke and rolls back. This is why step 0 of the migration copies it into the password manager.
- A key found in both a `KEY_…` secret and the list gets the secret's label.
- Old key files on the first laptop (all `chmod 600`, none ever committed): `publish-key` (label `agent:claude`; `scripts/agent-publish` and `scripts/agent-artifact`), `publish-key-founder` (`founder`), `publish-key-claude-code` (`agent:claude-code`, used by Claude Code over MCP; no script reads it), and `publish-key-hashes.json`.

Check the file before pasting it. This must print `true`, and `jq keys` must show every label that is still in use:

```sh
jq -es 'length == 1 and (.[0] | type == "object" and has("e2e") and all(.[]; type == "string" and test("\\A[0-9a-f]{64}\\z")))' ~/.config/spectral-plane/publish-key-hashes.json
```

Then, dashboard, Workers & Pages, `spectral-api`, Settings, Variables and Secrets: set `PUBLISH_KEY_HASHES` (Secret) to the whole contents of the file. `shasum` prints the hash followed by ` -`; only the 64 hex characters go in the file.

**Replace an old key** (private terminal): `(umask 077; openssl rand -hex 32 > ~/.config/spectral-plane/publish-key)`, `chmod 600` it, then hash it without the new line, `tr -d '\n' < ~/.config/spectral-plane/publish-key | shasum -a 256`, put the hash under its label in the file and paste the file as above. For `e2e` use `KEY=$(openssl rand -hex 32)`, `printf %s "$KEY" | shasum -a 256`, put the hash under `e2e`, paste the file, then `printf %s "$KEY" | gh secret set E2E_PUBLISH_KEY --env production --repo Danwakeem/spectral-plane`, `unset KEY`, and re-run the latest `deploy` of `main`; its smoke must pass. **Revoke an old key:** remove its label from the file and paste the file.

## OpenTofu (applied by CI)

**The founder never runs `tofu`** (FDN-019). Agents run only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`. `.github/workflows/infra.yml` plans, checks the plan with `scripts/infra-gate` and applies it, on pushes to `main` that change `infra/`, `scripts/infra-*` or the workflow. The first run adopted the two Workers and changed neither.

### One-time setup (founder, before the first merge)

Do the steps in order. Paste secret values only at the prompts below: never into a file, a PR, an issue or a chat. Dashboard labels are from Cloudflare's documentation and have not been checked in a live dashboard; if a choice named here is not offered, stop and tell the executive rather than picking a broader one.

**0. Check the targets.** In "speck - prod", open Workers & Pages and confirm the account ID and the Workers `spectral-api` and `spectral-view` match [Public identifiers](#public-identifiers). In Manage Account > Resource Tagging, confirm both carry `project=spectral-plane` (the executive's API read showed an empty `tags` field for both).
*Why:* the first run adopts exactly these IDs.

**1. Create the state bucket.** Dashboard, R2 object storage > Create bucket: name `spectral-iac-state`, location automatic (no jurisdiction), Standard class, public access left off. Tag it `project=spectral-plane`.
*Why:* it holds the encrypted OpenTofu state between CI runs (FDN-020). OpenTofu does not manage it. Expected cost is $0 within R2's free allowance.

**2. Create the bucket-scoped R2 token.** R2 object storage > Overview > Account Details > API Tokens > Manage > **Create Account API token**: name `spectral-iac-state`, permission **Object Read & Write**, applied to **the bucket `spectral-iac-state` only**, expiry 90 days. Keep the page open until step 5: the **Access Key ID** and **Secret Access Key** are shown once.
*Why:* CI reads and writes the state. The bucket scope keeps this key away from every other bucket, including `sst-state`. Nothing checks the scope later, so check it now.

**3. Confirm the `speck.page` records.** In the dashboard, open the zone `speck.page` > DNS > Records and review every record. Confirm to the executive that the zone holds only Spectral Plane records (it was empty at purchase), with the date. If you find a record you cannot account for, stop here: do not create the token in step 4.
*Why:* the next step grants a token write access to every record in this zone. The zone is meant to be dedicated to Spectral Plane (FDN-003), and this is checked **before** the grant, not after (R-0004 §8.4).

Records confirmed: unknown (record the date here).

**4. Create the Cloudflare infra token.** Only after step 3. Manage Account > Account API Tokens > Create Token (custom): name `spectral-iac-apply`, expiry 90 days, and exactly these two permissions:
- Workers role **Metadata Read-Only**, scope: the Workers **product** (all Workers);
- Zone > DNS > **Edit**, zone resources: **`speck.page` only**.

Nothing else. (**Added 2026-12-13, T-0068, before the OAuth namespace merged:** Account > **Workers KV Storage: Edit**, scope the account. See [the namespace](#kv-namespace-for-oauth-managed-by-opentofu).) In particular **not** "Workers Scripts Read" (it also reads every Worker's source), no Editor or Admin role, no R2, D1 or token permission. Keep the value for step 5.
*Why:* CI refreshes the two Workers, lists the names of every Worker in the account and, later, writes the `speck.page` DNS records. It still sees the settings and logs of every Worker in the account (R-0004 §4.3).

**5. Create the `infra` environment and its secrets.** In a terminal with your own `gh` (repository admin):

```sh
repo=Danwakeem/spectral-plane
gh api -X PUT "repos/$repo/environments/infra" --input - <<'JSON'
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
gh api -X POST "repos/$repo/environments/infra/deployment-branch-policies" -f name=main -f type=branch

# each command prompts for the value, so it stays out of shell history
gh secret set INFRA_CLOUDFLARE_API_TOKEN    --env infra --repo "$repo"   # step 4
gh secret set INFRA_STATE_ACCESS_KEY_ID     --env infra --repo "$repo"   # step 2
gh secret set INFRA_STATE_SECRET_ACCESS_KEY --env infra --repo "$repo"   # step 2

printf %s spectral-iac-state |
  gh secret set INFRA_STATE_BUCKET --env infra --repo "$repo"
printf %s https://90528c07259eef641944362705203ac4.r2.cloudflarestorage.com |
  gh secret set INFRA_STATE_ENDPOINT --env infra --repo "$repo"
```

Do not add required reviewers.
*Why:* only jobs running from `main` can read these secrets. Create the environment before merging: a job that names a missing environment creates an unprotected one.

**6. Generate the state passphrase.** In the same terminal:

```sh
openssl rand -hex 32 | tr -d '\n' | gh secret set INFRA_STATE_PASSPHRASE --env infra --repo "$repo"
```

*Why:* it encrypts the state and plan files. It is generated locally and never shown. You need no copy: a lost passphrase is replaced as under "Rotate" below. It must stay hexadecimal.

**Then check** that everything is in place, and tell the executive:

```sh
api=repos/Danwakeem/spectral-plane/environments
scripts/infra-drift-github --secrets <(gh api $api/production/secrets) \
  --infra-secrets <(gh api $api/infra/secrets)
```

It must end with `infra-drift-github: no drift`. The check reads the secret names from the workflow files, so before the merge run it from a checkout of the pull request's branch (`gh pr checkout <number>`).

### Tokens, expiry and rotation

| Credential | Created | Expires | Stored (environment `infra`) |
| --- | --- | --- | --- |
| `spectral-iac-apply` (Cloudflare; permissions: Workers Metadata Read-Only, DNS Edit on `speck.page`, Workers KV Storage: Edit) | 2026-12-06 | **2027-03-06** | `INFRA_CLOUDFLARE_API_TOKEN` |
| `spectral-state-token` (R2) | 2026-12-06 | **2027-12-06** | `INFRA_STATE_ACCESS_KEY_ID`, `INFRA_STATE_SECRET_ACCESS_KEY` |
| State passphrase | at setup | never | `INFRA_STATE_PASSPHRASE` |

The R2 token is named `spectral-state-token` (not `spectral-iac-state`, the name step 2 suggests; that is the bucket's name). It is limited to the bucket `spectral-iac-state` and expires after a year, not after 90 days: a lifetime of one year is the founder's choice, and the date above stands. An expired token makes the `infra` run fail before anything is applied.

- **Rotate a token** (before expiry, or at once if it may have leaked; revoke first if leaked): create a new one exactly as in step 2 (R2) or step 4 (Cloudflare; repeat the step 3 check first), set its secrets as in step 5, revoke the old one, record the dates here. It is proven by the next `infra` run.
- **Rotate or replace the passphrase:** run step 6 again, then delete the object `spectral-plane/infra.tfstate` in the bucket (dashboard). The next run rebuilds the state from the `import` blocks and changes nothing else. This works only while every managed object has an `import` block and its ID in `inventory.json`: check that no created object is still `pending` before deleting the state.
- **A run left the state locked** (it was killed): delete the object `spectral-plane/infra.tfstate.tflock` in the bucket, after checking that no `infra` run is in progress.
- **A run was skipped** because `main` had moved: it is applied by the next merge that changes `infra/`, `scripts/infra-*` or the workflow.

## GitHub

Repository `Danwakeem/spectral-plane`. The agents' bot has no administration permission, so only the founder changes these.

### Environments `production` and `infra`

| Setting | `production` | `infra` |
| --- | --- | --- |
| Used by | `deploy.yml` | `infra.yml` |
| Deployment branches | "Selected branches and tags", exactly one rule: **`main`**, type **branch**. No tag rules. | the same |
| Required reviewers | none (R-0003 §8 decision 3: no human gate) | none |
| Secret names | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `E2E_PUBLISH_KEY`, `SMOKE_STANDING_LINK` (optional) | `INFRA_CLOUDFLARE_API_TOKEN`, `INFRA_STATE_ACCESS_KEY_ID`, `INFRA_STATE_SECRET_ACCESS_KEY`, `INFRA_STATE_BUCKET`, `INFRA_STATE_ENDPOINT`, `INFRA_STATE_PASSPHRASE` |

There are exactly these two environments.

- **Change:** repository Settings > Environments. Secrets: `gh secret set <NAME> --env <environment>`. A new secret name must also be used by that environment's workflow (and its guard), or the drift check reports it.
- **Never delete an environment** to reset it: its secrets and branch rule go with it, and a job that names a missing environment creates an unprotected one.

**Drift check** (needs the network, so it is on demand and not part of CI):

```sh
scripts/infra-drift-github   # agents and founder; no credential
```

It exits 0 for no drift, 1 for drift or an unreadable answer, and **3 when everything it could read is right but the secret names were NOT CHECKED**. Without authentication GitHub does not list them, so 3 is the usual result for agents. The founder completes the check with their own `gh` (names only; the API never returns values):

```sh
api=repos/Danwakeem/spectral-plane/environments
scripts/infra-drift-github --secrets <(gh api $api/production/secrets) \
  --infra-secrets <(gh api $api/infra/secrets)
```

Until the `infra` environment exists, the check reports it as drift.

This replaces only the settings read in R-0003 Task D criterion 4(a), not the rejected-run test 4(b).

### Other repository settings

Branch protection of `main` and the agents' GitHub App are described in [`work/README.md`](../work/README.md).

## PostHog

The founder's single existing project, reused (FDN-016): **project 27169**, `https://us.posthog.com`. The public project token is `POSTHOG_PROJECT_TOKEN` in `workers/api/wrangler.jsonc`; it is meant to be public.

### Flag-management personal API key

| Setting | Value |
| --- | --- |
| Scope | `Feature flag: Write` only |
| Access | project 27169 only |
| Expiry | after one year, about **2027-12-08** (reported by the founder on 2026-12-08; the exact date is not verified) |
| Stored | the key file `posthog-flags.json` in the agents' owner-only config directory (mode 0600; its path and shape are in `scripts/agent-flags --help`) |

Scope and access were verified from the founder's screenshot on 2026-12-04. The expiry was set later; the screenshot showed none.

**Rotate:** create a new personal API key with the same scope and access in PostHog's account settings; the founder replaces the value in the key file (mode 0600), never through chat; check with `bash scripts/agent-flags list`; then delete the old key. Record any expiry here.

### Billing limits

- **Current state:** the organization is on the **free plan with no active subscription**, so it cannot be charged. No billing limit is needed now. The free allowance is organization-wide.
- **If a paid plan is ever added** (a founder decision), set limits at once, at the lowest value the form accepts, $0 if allowed (R-0003 §8.8): feature flags, product analytics and every other ingestion-billed product enabled; if Logs is enabled, its ingestion limit, and no custom retention. With a limit above $0, usage can be charged up to it.
- **Change:** PostHog, organization settings > Billing. Founder only.

### Flags

Not managed by hand and not by IaC: agents use `scripts/agent-flags` (see `workers/api/README.md`, "Feature flags"). Run it as `bash scripts/agent-flags …` if direct execution fails with "No such file or directory" (see T-0017's result).

## Domain

- `speck.page` (FDN-003): registered 2026-12-02 on Cloudflare Registrar in "speck - prod", about $10.20 a year. **Expires 2027-12-02.**
- **Auto-renew: unknown.** Founder to check in the dashboard (Domain Registration).
- **Custom Domain (attached 2026-12-06):** `speck.page` is attached to `spectral-view` (production, zone root) by hand in the dashboard (R-0004 decision 8). Before that the zone had **0 DNS records** (executive API read, 2026-12-06). Attaching it made Cloudflare create a **read-only, proxied `AAAA` record** for the domain; OpenTofu neither declares nor changes it. The Wrangler configs carry no `routes`. **Deploys leave the attachment in place** (R-0003 Q2): it survived the deploy runs 47694703093 and 47707145621 on 2026-12-06. Since T-0022 the viewer's `ARTIFACT_ORIGIN` and the API's `VIEW_BASE` are both `https://speck.page`; the API stays on `spectral-api.spectral-plane.workers.dev`. `workers.dev` stays on for the viewer.
- **`www`:** not set up. A redirect rule, if ever added, stays manual.

### Sign in with GitHub (app.speck.page; T-0063)

Done by hand by the founder on 2026-12-13. None of it is in OpenTofu or in a workflow.

- **Custom Domain.** `app.speck.page` is attached to the Worker `spectral-api` (dashboard, Workers & Pages, `spectral-api`, Settings, Domains & Routes, Add, Custom Domain). Like the viewer's, Cloudflare made the DNS record; OpenTofu neither declares nor changes it. The Wrangler config carries no `routes`, and deploys leave the attachment in place. If it is ever detached, the app's address stops answering and the smoke's app steps fail the deploy: attach it again.
- **GitHub OAuth App** (founder's GitHub account, Settings, Developer settings, OAuth Apps). Client id `Ov23livGiGF5NZepztQF` (public; also `GITHUB_CLIENT_ID` in `workers/api/wrangler.jsonc`). Authorization callback URL: `https://app.speck.page/auth/github/callback`, exactly, and no other. The app asks for no scope, so GitHub gives it only the public profile (the numeric id and the user name). It stores no GitHub access token, and no email.
- **The client secret** is the Worker secret `GITHUB_CLIENT_SECRET` on `spectral-api` (type Secret; dashboard, `spectral-api`, Settings, Variables and Secrets). Never put it in the repository, a chat or a workflow. Until it is set, sign-in answers "not set up" (`503`) and the smoke prints `smoke: sign-in: NOT SET UP, not checked`; nothing else is affected.
- **Replace the client secret** (it may have leaked, or on a schedule): in the OAuth App's page, **Generate a new client secret**; in the dashboard edit the secret `GITHUB_CLIENT_SECRET` (type Secret), paste the new value, Deploy; open `https://app.speck.page` in a private window and sign in; only then delete the old secret in the OAuth App's page (GitHub allows two at once, so nobody is locked out in between). A wrong secret shows as "Sign-in did not complete" after returning from GitHub, never as an error page.
- **The email match key** is the Worker secret `EMAIL_MATCH_KEY` on `spectral-api`: the key of the hash kept of a person's verified address. Set it once with a long random value that never enters the repository, a chat or a log: `openssl rand -hex 32 | npx wrangler secret put EMAIL_MATCH_KEY --name spectral-api`. Until it is set, sign-in works and keeps no hash. Changing it later makes every stored hash stop matching (see `workers/api/README.md`, "Identities").
- **Cookies.** `__Host-session` and `__Host-oauth-state` are set only on `app.speck.page` (no `Domain`), so `speck.page` and the pages on it never receive them. The viewer sets and reads no cookie, and its header set is unchanged.
- **The founder's GitHub number** `1753824` (public) is the var `HOUSE_GITHUB_ID`; it names the house account for the tasks that follow. Change it only by a reviewed change to `wrangler.jsonc`.

### Sign in with Google (T-0089, R-0012 §2)

Done by hand by the founder; none of it is in OpenTofu or a workflow. Until step 5, `/auth/google` answers "not set up" (`503`), there is no button, and the smoke prints `smoke: sign-in with Google: NOT SET UP, not checked`. **If the console asks for a billing account, a card or any payment at any step, stop and tell the executive (AP-025).** The menu names below are from memory of Google's console and may differ.

1. **Google Cloud console**: create a project, for example `speck-page`. Add no billing account.
2. **Google Auth Platform, Branding**: app name `speck.page`, your support address, authorized domain `speck.page`. **Audience**: External.
3. **Data access**: only the scopes `openid`, `email` and `profile`.
4. **Clients**: create an OAuth client of type **Web application**. Authorized redirect URI: `https://app.speck.page/auth/google/callback`, exactly, and no other. You get a **client ID** (public) and a **client secret**.
5. **The two settings.**
   - The client ID is in `workers/api/wrangler.jsonc` under `vars` as `GOOGLE_CLIENT_ID` (public; done), and `scripts/smoke` holds the same value: change both together.
   - The client secret is the Worker secret `GOOGLE_CLIENT_SECRET` on `spectral-api` (type Secret; dashboard, `spectral-api`, Settings, Variables and Secrets, or `npx wrangler secret put GOOGLE_CLIENT_SECRET --name spectral-api`, pasting the value at the prompt). Never put it in the repository, a chat or a workflow.
6. **Audience: Publish app**, so that its status is "In production". While it says "Testing", only people you list (at most 100) can sign in.
7. **Flags** (PostHog; the executive runs `scripts/agent-flags`, after the steps above): `sign-in-google` shows the button; turn it on, then open `https://app.speck.page` in a private window and sign in with Google. `sign-in-email-join` stays **off** until the Account page (below) has been tried by hand and the executive turns it on.
- **Add Google to your account** (T-0091; after the merge and the deploy, with `sign-in-google` on). Sign in with GitHub, open **Account** in the top bar, press **Add Google**, and sign in with Google. If your earlier Google sign-in made an empty account of its own, it is absorbed into this one (nothing in it is deleted); if both accounts hold something, nothing moves and the page says so. Then sign out and sign in with each button: both show your pages. Only then does the executive turn `sign-in-email-join` on.
- **What `sign-in-email-join` does, and how to try it** (T-0094; the executive turns it on only after you have read this and said so). With it on, a first Google sign-in whose verified Gmail address is the same as a GitHub sign-in's does **not** join silently: a small page says an account here already signs in with GitHub and has the same verified address, and asks **Yes, this is me: use that account** or **No, keep them separate**. Nothing is joined or made until you answer; **Yes** signs you in to the GitHub account, **No** makes a separate empty account and never asks again for that Google identity, and leaving the page asks again next time. To try it: sign out, sign in with Google using an address that GitHub also has as its verified primary email, and answer. After a Yes the other ways of that account (a session that came in through GitHub) see a notice with a **Dismiss** button on Your pages, Keys and Account; the new way's own session does not, and for 7 days it cannot remove an older way (it says so; the number is `JOINED_WAY_HOLD_DAYS` in `packages/core/src/capabilities.ts`). Removing a way that was added like this turns matching off for good: the switch on Account shows Off and has no button. There is nothing to set up beyond the flag (the migration `0014_ask_before_joining.sql` is applied by the deploy before the code).
- **Replace the client secret**: in the console, the client's page, add a new secret; edit the Worker secret and deploy; sign in with Google in a private window; only then disable the old secret in the console.
- Until Google's brand verification (R-0012 task 5) the consent screen shows our domain, not our name or logo. People can still sign in.

### KV namespace for OAuth (managed by OpenTofu)

(T-0068; R-0011 §7 and §10 task 1; founder decisions FDN-046 "OAuth: A" and "O: all as recommended", 2026-12-13.)

- **What:** one Workers KV namespace, `spectral-oauth-prod`, in "speck - prod". The OAuth library behind `https://app.speck.page/mcp` stores its grants and tokens there (hashes and encrypted properties; no secret value is written to the repository). **Nothing binds it yet**: no Worker code or `wrangler.jsonc` mentions it until R-0011 task 2.
- **Cost:** R-0011 §7 puts our use at about 2,000 reads and a few hundred writes and deletes a day against 100,000 reads and 1,000 of each on Workers Free (10 million and 1 million a month on Paid), and under 1 MB stored: **$0**. The founder approved the new resource (AP-025) on that finding.
- **Declared in** `infra/kv.tf` (resource `cloudflare_workers_kv_namespace.oauth`, `prevent_destroy`), generated from `inventory.json` with `scripts/infra-guard --kv infra/inventory.json`. The gate allows exactly this one: address `cloudflare_workers_kv_namespace.oauth` with title `spectral-oauth-prod` (`APPROVED_KV` in `scripts/infra-gate`, `KV_NAMESPACES` in `scripts/infra-guard`), created once, never changed or destroyed. Any other namespace, any other title, and any other new resource type are rejected.
- **Token permission (founder, before merge):** Cloudflare dashboard, Manage Account, Account API Tokens, `spectral-iac-apply`, Edit: add **Workers KV Storage: Edit**, scope the account. It lets CI list namespaces (the gate's collision check, `r0b`) and create this one; the gate keeps CI from using it for anything else. Without it every `infra` run fails at `r0b` (`[r0b] cannot list the account's KV namespaces`) before anything is applied. The deploy token `spectral-prod-deploy` needs no change now; R-0011 §10 step 4 says when it might.
- **First run after merge** (a push to `main` that changes `infra/`): the plan shows exactly one create, `cloudflare_workers_kv_namespace.oauth`; the gate passes; the apply creates the namespace. A failed run changes nothing in production.
- **Recording its ID.** Done (T-0069). The gate cannot know the ID before it exists, so the namespace was `pending` in `inventory.json` with no `import` block, as the DNS records were; until the ID was recorded, every later `infra` run was rejected (`[state] "cloudflare_workers_kv_namespace.oauth" in state does not match an inventory state_id`) before the apply. The ID, read from the first run's `apply` log (`Creation complete after 0s [id=0ddbd6a0328c41e991045bad17a77343]`) and approved as an import target in T-0069's contract (FDN-022, FDN-047), is `0ddbd6a0328c41e991045bad17a77343`; with the account it is `90528c07259eef641944362705203ac4/0ddbd6a0328c41e991045bad17a77343`. The same four steps record a namespace that exists at Cloudflare but not in the state, with `<account>` = `90528c07259eef641944362705203ac4`:
  1. `infra/inventory.json`: replace `"pending": true` with `"import_id": "<account>/<id>", "state_id": "<id>",`.
  2. `scripts/infra-gate`: add the line `cloudflare_workers_kv_namespace.oauth=<account>/<id>` inside `APPROVED_IMPORTS`.
  3. Regenerate the file, which adds the `import` block: `scripts/infra-guard --kv infra/inventory.json >infra/kv.tf`
  4. Check: `scripts/infra-guard`, `bash scripts/infra-gate.test.sh`, `bash scripts/infra-guard.test.sh`. Put the ID in `wrangler.jsonc` when R-0011 task 2 binds it.
  No test needs editing for these steps: the last test of `infra-gate.test.sh` and the fixture of `infra-guard.test.sh` turn every recorded entry (DNS record or namespace) back into `pending` themselves.
  **ID recorded:** 2026-12-13 (T-0069). The run on that merge must show all of the resources as `["no-op"]` (the `import` block is a no-op for an address already in the state); an `["update"]` would mean the provider returns a title in another form than `kv.tf` writes it.
- **If the apply created the namespace and then failed,** or the run is rejected with `[rule6] a KV namespace with this title already exists` (it exists at Cloudflare but not in the state): record its ID as above; the next run imports it. A namespace in the state is never deleted by CI.
- **Rollback floor (R-0011 §7).** Once a deployed version binds `OAUTH_KV`, the namespace must not be deleted while any version that could be rolled back to binds it. Rolling the code back is safe: the namespace sits unused, grants expire by themselves, connectors stop working, and keys are unaffected.
- **Remove it by hand if OAuth is abandoned** (founder; CI never deletes it, and `prevent_destroy` stops a plan that would): first remove the `OAUTH_KV` binding from `wrangler.jsonc` and deploy, and turn off the flag `oauth-connectors`. Then in one reviewed PR remove the entry from `inventory.json`, its line from `APPROVED_IMPORTS`, `infra/kv.tf`, the KV rules from `scripts/infra-gate` and `scripts/infra-guard`, and this section; **before merging it, delete the state object** `spectral-plane/infra.tfstate` as under "Rotate or replace the passphrase" (otherwise the state still holds the namespace and the gate rejects the run), then delete the namespace in the dashboard (Workers & Pages, KV). The state is rebuilt from the `import` blocks on the first run. Then remove the permission from the token.

### DNS records (managed by OpenTofu)

`infra/dns.tf` declares five records, all with automatic TTL. Three say that `speck.page` neither sends nor receives email; they are DNS-only and **exist**: CI created them on 2026-12-07 (infra run 47910688723), and their IDs are recorded in `inventory.json` (T-0025). Two are for [custom domains](#custom-domains) (T-0247); they are **proxied** and **exist**: CI created them on 2026-12-23 (infra run 51446772064), and their IDs are recorded in `inventory.json` (T-0254).

| Address (`cloudflare_dns_record.…`) | Name | Type | Content |
| --- | --- | --- | --- |
| `null_mx` | `speck.page` | MX, priority 0 | `.` (null MX, RFC 7505) |
| `spf` | `speck.page` | TXT | `"v=spf1 -all"` |
| `dmarc` | `_dmarc.speck.page` | TXT | `"v=DMARC1; p=reject"` |
| `origin` | `origin.speck.page` | AAAA, proxied | `100::` |
| `domains_wildcard` | `*.domains.speck.page` | CNAME, proxied | `origin.speck.page` |

- **Do not edit or delete them in the dashboard.** The next `infra` run puts an edited value back; a deleted record is **not** recreated (below). Runs happen only on merges that change `infra/`, `scripts/infra-*` or the workflow.
- **Every `infra` run needs the Custom Domain's `AAAA` at `speck.page` in the zone's record list.** Without it the gate treats the list as incomplete and rejects (`[r0b] the DNS listing lacks the AAAA record …`). If the Custom Domain was detached, attach it again.
- **Changing a value, or adding a record,** means changing `scripts/infra-guard` (`DNS_RECORDS`), `scripts/infra-gate` (`APPROVED_RECORDS`), `inventory.json` and `dns.tf` in one reviewed change. Anything that sends or receives mail for the domain needs this first.
- **Check what the world sees:** `dig +short MX speck.page`, `dig +short TXT speck.page`, `dig +short TXT _dmarc.speck.page`.

#### Recording a record's ID

Done for the three email records (T-0025) and for `origin` and `domains_wildcard` (T-0254). The recoveries below use the same steps. Right after a run that creates a record, the state holds IDs the inventory lacks, so **every later `infra` run is rejected** (`[state] … does not match an inventory state_id`) until a follow-up PR with this edit is merged. The executive reads each new record's ID first from the `apply` step's log of that `infra` run (`Creation complete … [id=…]`), or else from Cloudflare (zone `speck.page`, DNS records; match name and type, and never take the `AAAA` at `speck.page` itself, which is the Custom Domain's), approves them as import targets (FDN-022) in the follow-up's task contract, and supplies them. For each record, with `<id>` its 32-digit ID and `<zone>` = `1f1f3c43f6985ef5408b3439a07d11b3`:

1. `infra/inventory.json`: replace `"pending": true` with the two ID fields, leaving `identity` as it is:
   `"import_id": "<zone>/<id>", "state_id": "<id>",`
2. `scripts/infra-gate`: add the line `cloudflare_dns_record.<label>=<zone>/<id>` inside `APPROVED_IMPORTS`.
3. Regenerate the file, which adds the `import` blocks: `scripts/infra-guard --dns infra/inventory.json >infra/dns.tf`
4. Check: `scripts/infra-guard`, `bash scripts/infra-gate.test.sh` and `bash scripts/infra-guard.test.sh`.

The run after that merge must show every resource as `["no-op"]`. An `["update"]` there means Cloudflare returns a value in another form than `dns.tf` writes it: fix the written form, do not leave it updating on every run.

**If the apply created only some records and then failed.** Nothing is deleted or recreated by hand.

1. **See it:** the `apply` step's log names what was created (`Creation complete … [id=…]`) and what failed. Compare with the zone's records in the dashboard.
2. **Record what exists** with the four steps above, for those records only; the others stay `pending`. If the cause of the failure is in the configuration, fix it in the same PR.
3. The next run is a no-op for the recorded ones and creates the rest.

The same steps cover a record that exists at Cloudflare but is missing from the state (the run is rejected with `[rule6] a DNS record with this name and type already exists`): with its ID recorded, the next run imports it. If that import is rejected with `[rule3] an import must be a no-op`, the live record differs from `dns.tf`; compare the two and fix the written form. A run killed mid-apply may also leave a [state lock](#tokens-expiry-and-rotation).

**If a managed record was deleted in the dashboard.** The run is rejected (`[rule6] create for an address that is not pending`), or fails at `plan` on its `import` block. Marking it `pending` again does **not** work: the stored state still holds the old record, so the gate rejects it. Instead:

1. First confirm that the record is really gone: no record with that name and type is in the zone (the gate does not look for duplicates of records already recorded). Then the founder, or the executive with the founder's confirmation, creates the record again in the dashboard exactly as in the table above (TXT content with its quotes; DNS only or proxied as the table says; TTL Auto).
2. A PR replaces the old ID with the new one in `inventory.json` and `APPROVED_IMPORTS`, and regenerates `dns.tf` (steps 1 to 4 above). Every other record must be recorded too, none `pending`.
3. Before merging it, delete the state object `spectral-plane/infra.tfstate` in the bucket, after checking that no `infra` run is in progress. The run then rebuilds the state: every resource a `["no-op"]` import.

This follows the gate's rules as tested with synthetic plans; it has not been tried for real.

## Custom domains

A customer's own subdomain, for example `pages.yourdomain.com`, pointed at `speck.page` (R-0027). The code to connect one is built (T-0260) and **off**: it needs the token and the zone id of [Going live](#going-live-d4), and no route sends a customer's host to the viewer yet. Dashboard names below are from Cloudflare's documentation and have not been checked in a live dashboard. If a choice named here is not offered, stop and tell the executive.

### Already done by hand

- **2026-12-23:** Cloudflare for SaaS is enabled on the zone `speck.page` (payment information entered, as Cloudflare requires).
- The **fallback origin is left unset** until step 2 of the test below.
- **No route was added.**

### The founder's test ($0)

**Done, passed (2026-12-24):** Cloudflare accepted a subdomain pointed at a name under `*.domains.speck.page`, and the custom hostname was Active in about one second. So a customer adds one record, `CNAME <name> → <token>.domains.speck.page`, DNS only. The steps are kept for another test.

It checks that Cloudflare accepts a customer's subdomain pointed at a name under `*.domains.speck.page`. It changes nothing that is served. Use a domain of your own; `yourdomain.com` below is made up. Never write your real domain in this repository.

1. **The two records exist** (T-0247, created by CI on 2026-12-23). In the dashboard, open `speck.page` > DNS > Records and check that both are there and proxied:
   - `origin.speck.page`, AAAA, `100::`
   - `*.domains.speck.page`, CNAME, `origin.speck.page`

   If Cloudflare offers **Advanced Certificate Manager** (for `*.domains`), **decline**. It is paid, and nobody opens that name.
2. Open `speck.page` > SSL/TLS > Custom Hostnames > Fallback Origin. Enter `origin.speck.page`. Wait until it shows **Active**.
3. Go to wherever the DNS of your own domain is managed. Add a CNAME record: name `test`, target `test.domains.speck.page`. If there is a proxy choice, pick **DNS only**. This makes `test.yourdomain.com`.
4. Back in `speck.page` > SSL/TLS > Custom Hostnames, press **Add Custom Hostname**. Hostname: `test.yourdomain.com`. Certificate validation: **HTTP**. Leave the other fields as they are. No custom origin.
5. Refresh until **Hostname status** and **Certificate status** are both **Active**. Note how long it took. Opening `test.yourdomain.com` shows an error page. That is expected: there is no route yet.
6. **Delete** the custom hostname `test.yourdomain.com`. Remove the `test` record at your own DNS. **Keep** the fallback origin and the two records under `speck.page`.

**Then tell the executive:** did both statuses reach Active, how long it took, and any message Cloudflare showed. If a status never reaches Active, do step 6 anyway and report what it showed.

### Not yet: no routes

**Add no Workers route by hand** until [Going live](#going-live-d4), and above all not `*/*` to `spectral-view` before D0 and D1 (the code that makes `spectral-api` and the viewer refuse hosts that are not theirs) are deployed: a viewer without that would serve every public page on any host that reaches it.

### Cost

$0 while no more than 100 custom hostnames exist on the zone. Each one past 100 is charged (R-0027 §2), and Cloudflare does not stop at 100. **The only stop is our own cap of 50** (`DOMAIN_CAP` in `packages/core/src/capabilities.ts`): a place is taken in D1 before each create and freed only when Cloudflare no longer has the name. Raising it past 100 is a founder decision (AP-025). Do not add custom hostnames by hand: our rows do not count them (the nightly run logs `domain_quota` if Cloudflare counts more than we do). The test used one hostname and deletes it. Buy no add-on. If the dashboard asks for any payment, stop and tell the executive.

### Going live (D4)

Only after D0, D1 and the deploy with T-0260 are on production. The founder's steps, in order:

State: the founder did steps 1 to 3 on 2026-12-24 (the token has no expiry). Step 4 is T-0266. On the same day the founder connected a real subdomain: it went from issuing to live in a few minutes and its home page answered. Removing it has not been tried yet.

1. Workers Routes: add `app.speck.page/*` → `spectral-api`. Then add `*/*` → `spectral-view`. Both **fail closed**.
2. Check at once that `https://app.speck.page` signs in and a `https://speck.page/a/…` link opens.
3. Manage Account > Account API Tokens: create `spectral-hostnames`, with the zone permissions **SSL and Certificates Write** and **SSL and Certificates Read**, for the zone `speck.page` only. Not the ones named **Account: SSL and Certificates**: those are account permissions, the custom-hostnames API refuses them (403), and the review screen then shows the "Account:" prefix (seen on 2026-12-24; the first real connection failed until this was corrected). Add it on the Worker `spectral-api` as a **Secret** (never a plain variable) named `CF_HOSTNAMES_TOKEN`, with no deploy running. It has **no expiry** (founder, 2026-12-24).
4. A pull request adds `"CF_ZONE_ID"` to `vars` in `workers/api/wrangler.jsonc`, with the zone `speck.page`'s id from [Public identifiers](#public-identifiers). Its deploy turns the feature on: the screen stops saying domains are not available.
5. After that deploy, check that both routes are still there (`wrangler deploy` is not expected to remove them; this has not been seen).
6. Connect one real subdomain from the app and check, in this order: the record is shown; **Check again** goes to issuing, then live; the address serves only public named pages; **Remove** makes it answer 404 and the hostname is gone under Custom Hostnames.

   If **Check again** says the service is not set up: Workers Logs of `spectral-api`, the `domain_cloudflare` line shows the status; 403 means the token's permission or scope, 401 its value.

7. After deleting a hostname (the app's **Remove**, or by hand), check that it is gone from the Custom Hostnames list and that `used` dropped (the quota read, `GET /zones/<zone id>/custom_hostnames/quota`, or the count on the Custom Hostnames page).

**Shapes D4 must check.** The client was written from Cloudflare's documentation and has not seen a live answer. Where a wrong guess leads:

| Answer | If it differs from the documentation |
| --- | --- |
| Unknown id: `404` with error code `1436` | A removed or dropped hostname is never read as gone: places stay taken. Any other `404` is ignored on purpose. |
| List by `?hostname=&per_page=1000`, with `result_info.total_pages` (`total_count` is not read) | A name not on the list is never read as gone: a lost create or its removal keeps its place. |
| `DELETE`: `200` with the id | If Cloudflare says `200` and keeps the hostname, it is charged against the 100 and our rows do not count it (step 7). |
| Create, get, `PATCH` (documented as `202`) | The request fails, or a domain stays "issuing" or fails. |
| `quota.used` | No number, no create. |
| Duplicate create (`409`, code `1406`) | The place is kept and the id is looked up by name. |
| Status words | Unknown ones show as issuing; a live domain fails. |
| The resolver's JSON (`Status`, `Answer`) | Nothing is verified. |

Also seen only live: that the token's permission is enough, how long each state lasts, and that a deploy leaves the dashboard routes in place.

**To turn it off:** delete the secret. Nothing new can be connected and nothing is checked or removed, but **domains already live stay served**; delete their hostnames under Custom Hostnames, or remove the `*/*` route.

### Rollback (from D4, not now)

Once the `*/*` route exists, **remove `*/*` first** before rolling the viewer back to any version older than D1, and before rolling `spectral-api` back past D0. An old viewer serves every public page on every connected domain. Until D4 there is no `*/*` route and nothing to remove.
