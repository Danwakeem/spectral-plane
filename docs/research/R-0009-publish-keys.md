---
id: R-0009
task: T-0054
title: Publish keys that do not depend on one computer
author: architect
date: 2026-12-12
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0009 Publish keys that do not depend on one computer

## 0. Summary

**The problem.** On 2026-12-12 you sat at a second computer and could not use the API at all. Its copies of the key files were stale. The only complete list of key fingerprints is a file on the first laptop. That is because all our keys are checked against **one** Cloudflare secret, `PUBLISH_KEY_HASHES`, which can only be replaced as a whole. To change one key you need the whole current list. Paste an old list and you switch off keys that work, including the `e2e` key, and the next deploy rolls back (§2).

**What I recommend.** Give **each key its own Cloudflare secret**, with the key's label in the secret's name (option A, §3). Adding a computer becomes "add one secret in the Cloudflare dashboard"; losing a computer becomes "delete one secret". No list exists, so no list can go stale. Your password manager becomes the one place where keys are kept. It works from a phone. It costs nothing and creates no new cloud resource.

**What it takes.** Three small build tasks (§8). The first lets the API read both the old list and the new per-key secrets, and adds a "who am I" check. Then you move the keys over one at a time (§6). No key stops working at any moment, `e2e` included. Then the old list is deleted, and a last task removes the old code.

**What I could not check.** Whether the Worker can list its own secrets at run time is not stated in Cloudflare's documentation. I infer it can, and the first build task proves it in production before anything depends on it (§3.1, §10). If it can't, a fallback with fixed slot names works the same way from your side (§3.1).

**What you need to do:** make the decisions in §1. Nothing changes until you do.

## 1. Founder decisions

Nothing here is decided. Each decision has a recommendation, and the rest of the report assumes the recommendations.

**Decision K1. How are keys stored?**

| Choice | What it means |
| --- | --- |
| **A. One Cloudflare secret per key (recommended)** | Add or delete one key in the dashboard, from any device. No list. Small code change. §3. |
| B. Keys as rows in our database, with a founder-only command to create and revoke them | Needs a terminal to manage keys, and still needs one key outside the database to start from. More code. §4. |
| C. Keep one secret; keep the list in your password manager | No code. The list can still go stale, and you need a computer to compute a fingerprint. §5. |

Reply: `K1: A`, `K1: B` or `K1: C`.

**Decision K2. What does each per-key secret hold?** (Only if K1 is A.)

- **Recommended: the key itself.** You can do everything from a phone: your password manager makes the key, you paste it into the dashboard. Cloudflare never shows a secret's value again once saved [R: Cloudflare, Secrets]. The cost: if a bad version of our code were ever deployed, it could read every key; with fingerprints it could only catch keys as they are used. Our code is reviewed and deployed only by CI, and after any doubtful deploy you would replace the keys (§7).
- Alternative: the key's SHA-256 fingerprint, as today. Safer against a bad deploy, but a phone can't compute a fingerprint, so adding a key needs a computer with a terminal.

Reply: `K2: key` or `K2: fingerprint`.

**Decision K3. What are the labels?**

- **Recommended:** one label per computer and per kind of session, so that pages say which one made them and one lost device costs one key (§6.1):
  - `agent:claude-cloud` for Claude Code cloud sessions (R-0007 decision 9 recommended the same label);
  - `agent:claude-code-<computer>` for Claude Code in a terminal, one per computer, for example `agent:claude-code-laptop` and `agent:claude-code-desk`;
  - `agent:claude-<computer>` for the executive's scripts (`scripts/agent-publish`, `scripts/agent-artifact`) on a computer that runs them;
  - `founder` and `e2e` unchanged.
- Pick short, made-up computer names. A label is sent to PostHog to evaluate flags (§7), so it shouldn't contain your name or a hostname.

Reply: `K3: as recommended`, or your own list, for example `K3: laptop=agent:claude-code-mbp, desk=agent:claude-code-desk`.

**Decision K4. What happens to pages already recorded under `agent:claude-code` and `agent:claude`?**

- **Recommended: leave them as they are.** The label on a page is history: it says which key made it. Every non-`e2e` key may act on every non-`e2e` page (`packages/core/src/capabilities.ts:137`), so new keys can still update and take down those pages. Nothing breaks.
- Alternative: rewrite the old labels in the database. That changes history and needs a hand-run database change. I don't recommend it.

Reply: `K4: keep` or `K4: rewrite`.

**Decision K5. Where do plaintext keys live?**

- **Recommended: your password manager is the one place.** One item per key, named after its label. Files on computers (`~/.config/spectral-plane/publish-key`) and the MCP setting are copies. If a copy is lost or stale, you paste it again from the password manager.
- The `e2e` key is the exception: it lives only in GitHub, as today (§3.4).

Reply: `K5: password manager` or tell me another place.

**Decision K6. When is the old list deleted?**

- **Recommended:** only after every client you use answers "who am I" with `via: key-secret` (§6, step 6), and keep the laptop's hash file for 7 days after that, as the way back.

Reply: `K6: as recommended`.

**Decision K7. Sign-in instead of keys?**

- **Recommended: not now.** Sign-in could replace the key you and your terminal use, but not the `e2e` key or the cloud sessions' key, which must be a fixed header. It is a much larger build and a new security boundary (§5.2).

Reply: `K7: not now` or `K7: design it`.

## 2. How keys work today

Every statement here points to a file and line in this repository as of `1c81bcd`.

### 2.1 How a key is checked

- A request carries `Authorization: Bearer <key>`. The API takes the key from that header (`workers/api/src/context.ts:17`). A request with an `Origin` or `Sec-Fetch-Site` header is treated as having no key, so a web page can't use one (`workers/api/src/context.ts:16`).
- The Worker has one secret, `PUBLISH_KEY_HASHES` (`workers/api/src/env.ts:5`): a JSON object of label → lowercase SHA-256 hex of that label's key (`packages/core/src/auth.ts:9-10`).
- `authenticate` parses the JSON on every request, hashes the key and looks for an entry with the same hash. The entry's name is the caller's **label**. Anything missing or malformed authenticates nobody (`packages/core/src/auth.ts:13-29`).
- Comparing hashes is safe against timing, because an attacker can't choose what a hash looks like (`packages/core/src/auth.ts:25`).

### 2.2 How the secret is changed

- The secret can't be read back (`infra/MANUAL.md:113`). It is replaced as a whole, so every change goes through the laptop's file `publish-key-hashes.json`, which must hold **every label in use** (`infra/MANUAL.md:119-123`). A label left out stops working; without `e2e`, the next deploy fails its smoke check and rolls back (`infra/MANUAL.md:123`).
- Labels in use: `e2e`, `agent:claude`, `agent:claude-code` and `founder` (`infra/MANUAL.md:114`).
- Adding or revoking any key means editing that file and pasting all of it into the dashboard (`infra/MANUAL.md:150`).
- The secret is set by hand in the dashboard. OpenTofu declares only that the two Workers exist and ignores every setting (`infra/workers.tf:1-2`, `infra/MANUAL.md:50`). No secret is managed in `infra/`.

### 2.3 What depends on the label

| What | Where | What it means for a change of labels |
| --- | --- | --- |
| Who made a page, version, take-down | `createdBy`/`by: ctx.principal.label` (`packages/core/src/capabilities.ts:215`, `343`, `380`, `403`, `458`, `646`) | Stored for ever. New labels appear on new records only. |
| The `e2e` rule | `e2e` acts only on `e2e` pages, and other keys never on `e2e` pages (`packages/core/src/capabilities.ts:137`) | The label must stay exactly `e2e`. |
| Nightly clean-up | deletes pages made by `e2e` older than a day (`workers/api/src/cleanup.ts:4`, `25`) | Same. |
| Feature flags | the label is PostHog's distinct id if it is `e2e` or `agent:…`; anything else, `founder` included, is `guest` (`workers/api/src/flags.ts:124-127`) | A flag aimed at `agent:claude-code` must also name the new labels (`scripts/agent-flags` `target`, `scripts/agent-flags:23`, `91`). |
| Guest limit | counts only changes made without a key; a keyed change is neither counted nor limited (`packages/core/src/capabilities.ts:18-19`) | Unaffected. |
| What guests see of state | `agent` or `guest`, never a label (`packages/core/src/capabilities.ts:82-85`) | Unaffected. |
| Logs | the log guard prints only a closed set of events and statuses, never a label or key (`packages/core/src/log-guard.ts:33-79`) | Unaffected. |

### 2.4 How each client gets its key

| Client | Where its key comes from | Label |
| --- | --- | --- |
| Deploy smoke check | `E2E_PUBLISH_KEY`, a secret of the GitHub environment `production` (`infra/MANUAL.md:112`), passed by `deploy.yml` (`.github/workflows/deploy.yml:90`) and sent as a header (`scripts/smoke:20`, `65`) | `e2e` |
| `scripts/agent-publish`, `scripts/agent-artifact` | the file `~/.config/spectral-plane/publish-key`, which must be exactly 64 lowercase hex characters (`scripts/agent-key.lib:9-10`, `44-54`) | `agent:claude` (`infra/MANUAL.md:116`) |
| Claude Code in a terminal | Claude Code's own MCP settings; the repository's `.mcp.json` names the server but carries no key (`.mcp.json`; `infra/MANUAL.md:118`) | `agent:claude-code` |
| Claude Code cloud session | a network secret saved on the cloud environment; the session never sees it, the proxy adds the header for the API host (R-0007 decision 9, `docs/research/R-0007-shared-state-design.md:118-125`). The scripts there use a placeholder key file and `SPECTRAL_AGENT_PROXY=session` (`scripts/agent-key.lib:27-41`; `workers/api/README.md:167`) | `agent:claude-code`, the same key as the terminal (`docs/research/R-0007-shared-state-design.md:118`) |
| You, by hand | `~/.config/spectral-plane/publish-key-founder` (`infra/MANUAL.md:117`) | `founder` |

So three of the four plaintext keys exist only as files on the first laptop, and the fourth only in GitHub. The second computer had stale copies of both kinds of file.

## 3. Option A: one secret per key (recommended)

### 3.1 How it works

- Each key is one Worker secret whose name says its label. Rule: `KEY_` followed by the label in capitals with `-` written as `_`; a label that starts `agent:` is written `AGENT_`. So:

  | Secret name | Label |
  | --- | --- |
  | `KEY_E2E` | `e2e` |
  | `KEY_FOUNDER` | `founder` |
  | `KEY_AGENT_CLAUDE_CLOUD` | `agent:claude-cloud` |
  | `KEY_AGENT_CLAUDE_CODE_LAPTOP` | `agent:claude-code-laptop` |

  Names stay plain identifiers (capitals, digits, `_`), which Cloudflare requires of binding names [R: Cloudflare, Wrangler configuration, "a valid JavaScript variable name", stated for resource bindings; for secrets, inferred]. No existing binding starts with `KEY_` (`workers/api/wrangler.jsonc:6-20`, `workers/api/src/env.ts`).
- With decision K2 as recommended, the secret's value is the key itself. A value is used only if it is 32 to 128 letters and digits, so a stray short value such as `test` opens nothing.
- On a request, the Worker looks through its bindings for names of that shape, hashes the presented key and each secret value, and compares the hashes, as today. If two secrets hold the same key, that key authenticates nobody, so a copy-paste slip fails closed instead of choosing a label at random.
- **Reading the list of bindings at run time** is the one thing Cloudflare's documentation doesn't state. The `env` object holds every binding, secrets included [R: Cloudflare, Bindings, "Bindings are located on the env object"; Secrets, "To your Worker, there is no difference between an environment variable and a secret"]. That an ordinary object listing (`Object.keys(env)`) returns them is **inferred**. Build task K-1 proves it in production: after migration step 3 (§6), the new `e2e` key exists only as a per-key secret, so a passing smoke check is the proof.
- **Fallback if listing doesn't work:** fixed slot names `KEY_1` to `KEY_30`, each holding `label key` (a label, a space, the key). Your steps are the same except that you type the label into the value. I would not design around this unless K-1 shows it is needed.

### 3.2 "I am at a new computer with only my phone and my password manager" (acceptance criterion 1)

Assumes K1: A, K2: key, K3 as recommended, and build tasks K-1 and K-2 merged. Example: a new computer called `desk`, for Claude Code in a terminal.

1. **Make the key.** On your phone, in the password manager, create a new item named `speck agent:claude-code-desk`. Generate its password: 40 characters, letters and digits only, no symbols. Save it.
2. **Add it to Cloudflare.** On your phone, open the Cloudflare dashboard: Workers & Pages → `spectral-api` → Settings → Variables and Secrets → Add. Type: **Secret**. Name: `KEY_AGENT_CLAUDE_CODE_DESK`. Value: paste from the password manager. Select **Deploy**. The key works from that moment [R: Cloudflare, Secrets, "Via the dashboard", step 6].
3. **Put it on the computer.** On the new computer, open the password manager (its app, browser extension or web vault) and copy the key. Add the MCP server to Claude Code with the key as its `Authorization: Bearer` header. The exact command for your Claude Code version goes into `infra/MANUAL.md` with task K-2; type it with a leading space or edit the settings file, so that the key stays out of shell history.
4. **Check it.** In Claude Code on that computer, ask: "call `whoami` on spectral". The answer must be `agent:claude-code-desk`. If it says the key is not accepted, the value in step 2 or 3 differs: paste both again.
5. **If this computer also runs the executive's scripts:** repeat steps 1 and 2 for `agent:claude-desk` (secret `KEY_AGENT_CLAUDE_DESK`), save it to `~/.config/spectral-plane/publish-key` and `chmod 600` it. Check with `scripts/agent-artifact whoami` (task K-2).
6. **If a flag should be on for this computer:** ask the executive to add the new label to it (§2.3).

Nothing on any other computer, and no other key, is touched. For a **cloud session**, steps 1 and 2 are the same with `agent:claude-cloud`; step 3 is saving the key as the network secret in the claude.ai environment settings, which you can do from the phone.

### 3.3 Other everyday cases

- **A device is lost or stolen.** On the phone: dashboard → `spectral-api` → Variables and Secrets → delete that device's one secret → Deploy. From the next request that key is refused [R: Cloudflare, Secrets, "Delete secrets ... Select Deploy"; how fast every location sees it is inferred, seconds]. Other keys are untouched. If the device made damage, another key can take pages down (`packages/core/src/capabilities.ts:137`).
- **Replace a key** (it may have leaked): in the password manager, generate a new value for that item. In the dashboard, edit the same secret, paste the new value, Deploy. The old value stops working at once. Paste the new value into the client and check `whoami`. Between those two moments only that one client is refused.
- **What a mistake can break.** Deleting or mistyping one secret breaks one client. Deleting `KEY_E2E` breaks the smoke check, and the next deploy rolls back; nothing a person uses breaks. There is no longer any single paste that switches off every key.

### 3.4 The `e2e` key and the deploy

- The smoke check is unchanged: it sends `E2E_PUBLISH_KEY` (`scripts/smoke:65`). Only where the Worker finds the matching key changes.
- Because Cloudflare never shows a secret's value again and GitHub never shows a secret again, today's `e2e` key can't be copied into `KEY_E2E`. Migration step 3 makes a new one; both work until the old list is deleted.
- **Rollbacks bring back old secrets.** A Worker version captures its bindings [R: Cloudflare, Versions & deployments, "A version captures the complete state of your Worker at a point in time: its bundled code, static assets, bindings, and compatibility settings"]. That a secret's value travels with the version is inferred. `scripts/deploy-rollback` returns to the version recorded just before the deploy (`scripts/deploy-rollback:2`, `69`). So a key added or deleted **while a deploy is running** can be undone by that deploy's rollback, and a manual rollback to an older version can bring a revoked key back. This is true today too. Rule: don't change keys while a deploy runs; after any rollback, check that revoked keys are still refused.
- Each dashboard change creates and deploys a new version at once, without the smoke check [R: Cloudflare, Secrets; Wrangler commands, `secret`: "creates a new version of the Worker and deploys it immediately"]. Code deploys keep every secret [R: Cloudflare, Wrangler commands, deploy: "Secrets are never deleted by a deployment"; Wrangler configuration: "Wrangler will not delete your secrets"].

### 3.5 Limits

- A Worker may have 64 variables and secrets together on the Free plan and 128 on Paid, each at most 5 KB [R: Cloudflare, Limits, "Environment variables"]. We use three today (`POSTHOG_PROJECT_TOKEN`, `VIEW_BASE` in `workers/api/wrangler.jsonc:10`, and `PUBLISH_KEY_HASHES`), so about 60 keys fit on Free. That is far more than one person needs.
- The single secret has its own limit: at about 85 bytes per entry, 5 KB holds about 58 keys [arithmetic from the same limit].

### 3.6 Cost and change

- **Cost: $0.** Secrets are part of the Worker; no new resource, no new charge [inferred: Cloudflare's Workers pricing lists no charge for secrets].
- **Code:** one function in `packages/core/src/auth.ts` and its caller in `workers/api/src/context.ts`, one small capability (`whoami`) with its route, MCP tool and smoke step, a change to the key-format check in `scripts/agent-key.lib`, and `infra/MANUAL.md`. No migration, no new binding, nothing in `infra/`.

## 4. Option B: keys as rows in the database

- **How it works.** A new table holds each key's label and fingerprint. A founder-only capability creates a key (showing the plaintext once) and another revokes one. The Worker looks the key up on each request.
- **What protects it.** Only the `founder` label may call the two capabilities. But the founder key itself can't live in the table, or a lost founder key locks you out; it would stay a Worker secret. So B needs A, or today's secret, for its first key anyway.
- **From a phone: not possible.** The API refuses any request made by a web page (`workers/api/src/context.ts:16`), on purpose. Calling the founder capability needs a terminal, or a cloud session holding the founder key, which would give every agent in that session the power to make keys. Fixing that means a sign-in page: §5.2.
- **Lost device:** revoke its row, from a terminal. **Mistake:** revoking the wrong row breaks one key; the `e2e` row would need protecting from revocation.
- **`e2e` and the smoke:** unchanged, but the `e2e` row must be created before the old list goes.
- **Cost:** $0 within D1's free allowance [inferred from R-0007 §8, which priced far more D1 traffic]. **Change:** an add-only migration, store methods, two capabilities with routes, MCP tools and smoke steps, and a database read on every keyed request. Several times the code of A, and a new founder-only power to protect.
- **Verdict:** more code, more to protect, and it fails the phone test. A good step only together with sign-in, later.

## 5. Option C and sign-in

### 5.1 Option C: keep one secret, change the practice

- **How it works.** No code. The password manager keeps the plaintext keys and one item holding the whole JSON list of fingerprints.
- **From a phone:** a new key needs its SHA-256 fingerprint, which a phone can't compute without a tool. Then you edit a JSON text on the phone and paste all of it. Possible with a computer; error-prone without one.
- **What a mistake can break:** everything, as today. A stale or mistyped list switches off every key left out, `e2e` included.
- **Cost:** $0, no code. **Verdict:** it fixes where the list lives, not that a list must be kept exactly right.

### 5.2 Sign-in, and why it is not the next step

- **What it would replace:** the keys a person or an interactive client holds: `founder`, and Claude Code in a terminal if it signs in to the MCP server instead of sending a header.
- **What it can't replace:** the `e2e` key (CI has no person to sign in) and the cloud sessions' key (the environment adds a fixed header). Those stay keys whatever we choose.
- **Why not now:** it needs an identity provider, a sign-in flow, sessions and their own threat model, which is a new security boundary for one user. Option A solves today's problem in a fraction of the code. Sign-in is worth designing when there is a second person or a founder-only page action.

## 6. Migration (assumes K1: A, K2: key, K3 as recommended)

The principle: **add before you remove.** The Worker reads both the old list and the new secrets until the end, so a key keeps working as long as it is in either.

| Step | Who | What | Gap? |
| --- | --- | --- | --- |
| 1 | agents | Task K-1 merged and deployed: the Worker accepts a key found in `PUBLISH_KEY_HASHES` **or** in a `KEY_…` secret, and `whoami` answers `{label, via}`, where `via` is `legacy-list` or `key-secret`. Its smoke step checks `whoami` with the `e2e` key. | None. Nothing else changes. If its smoke fails, the rollback returns to today's code, and the old list is still there. |
| 2 | agents | Task K-2 merged: the scripts accept the new key format and have `whoami`; `infra/MANUAL.md` describes the new steps. | None. |
| 3 | you | **`e2e`:** make a new key in the password manager, add it as `KEY_E2E` (Deploy). Then set the GitHub secret: `gh secret set E2E_PUBLISH_KEY --env production --repo Danwakeem/spectral-plane`, pasting the new key at the prompt. Re-run the latest `deploy` run of `main`. Its smoke must pass, and its `whoami` must say `via: key-secret`. | None: the old `e2e` key stays valid through the old list until step 7, and the new one works from the moment `KEY_E2E` is saved. |
| 4 | you | **Cloud sessions:** make `agent:claude-cloud`, add `KEY_AGENT_CLAUDE_CLOUD`, then replace the network secret's value in the claude.ai environment. In a new cloud session, `scripts/agent-artifact whoami` (with `SPECTRAL_AGENT_PROXY=session`, task K-2) must say `agent:claude-cloud`, `via: key-secret`. | None: the new key works before the environment starts sending it, and the old one still works until step 7. |
| 5 | you | **Each computer:** §3.2 steps 1 to 5. **`founder`:** a new key in the password manager, `KEY_FOUNDER`, your local file. | None, for the same reason. |
| 6 | you | Check every client you use: each `whoami` says `via: key-secret`. Any that says `legacy-list` is still on an old key: repeat step 5 for it. | — |
| 7 | you | Delete `PUBLISH_KEY_HASHES` in the dashboard (Deploy). Re-run the latest `deploy` of `main`; the smoke must pass. | Only for a client you missed in step 6: it is refused until you give it a new key. `e2e` and cloud sessions are not affected, because steps 3 and 4 proved them on the new path. |
| 8 | agents | Task K-3: remove the old path and the `via` field. | None. |
| 9 | you | 7 days after step 8, delete the old key files and `publish-key-hashes.json` on the first laptop, and the old `agent:claude-code` key from Claude Code settings. | — |

**Don't change secrets while a deploy is running** (§3.4).

**The way back.**

- **Before step 3:** revert K-1 with a pull request. The old list was never touched, so every key works; any `KEY_…` secret is simply ignored.
- **After step 3, before step 7:** the old code reads only the list, so a key that exists only as a `KEY_…` secret (the new `e2e` key, the new cloud key) would stop working after a revert, and the deploy's smoke would fail. So, at the first laptop, first add those keys' fingerprints to `publish-key-hashes.json` and paste it into `PUBLISH_KEY_HASHES` (`infra/MANUAL.md:121-133`), then revert K-1. Alternatively, put the old keys back into those clients (the old `e2e` key is not recoverable, so for `e2e` only the first way works).
- **After step 7:** paste `publish-key-hashes.json` from the first laptop back into `PUBLISH_KEY_HASHES` (that is why step 9 waits). Old keys work again at once, through the K-1 code, beside the new ones.

### 6.1 Names, and pages already made

- Labels as in decision K3. The secret name follows from the label (§3.1).
- Pages, versions and take-downs already recorded under `agent:claude-code` and `agent:claude` keep that label (decision K4). Any new key may still update or take them down (`packages/core/src/capabilities.ts:137`). State changes made by old keys keep their label too; guests only ever see `agent` (`packages/core/src/capabilities.ts:82-85`).
- A flag that names `agent:claude-code` (`scripts/agent-flags target`) needs the new labels added before step 7, or it turns off for those clients. Flags fail closed, so this switches a feature off, never on (`workers/api/src/flags.ts:3`). I did not read the flags' current targets (§10).

## 7. Threat model for option A

Publish keys are one of our three security boundaries (`AGENTS.md`, "What matters now"). This design changes how the boundary is stored, not what a key may do.

- **Who can add a key.** Anyone who can edit the `spectral-api` Worker: your Cloudflare login; the deploy token `spectral-prod-deploy` in the GitHub environment `production`, which is Workers Editor on that Worker (`infra/MANUAL.md:96`), and editing a Worker's secrets needs only that role [R: Cloudflare, Workers authorization, "Manage secrets for an existing Worker: Editor for that Worker"]; and the executive's authenticated Cloudflare MCP server (`infra/MANUAL.md:10`). That is the same set as today. **What changes:** today adding a key without the full list breaks every other key, which is loud. With A, someone with that access can add a key quietly. Mitigation: the dashboard lists every `KEY_…` secret by name; look at the list when you add or remove one. A suggestion, not part of this design: a `deploy-guard` check that no workflow runs `wrangler secret`.
- **What a leaked key can do.** Exactly what it can do today: publish; read, update, take down and put back any non-`e2e` page whose ID or link it has; create and change state slots (`packages/core/src/capabilities.ts:137`, `200-490`). It can't add keys, read other keys or see `e2e` pages. **Switch it off:** delete its one secret (§3.3). Pages it made stay, recorded under its label.
- **What listing the bindings could expose.** The code that looks through `env` sees every binding: the database, the bucket, the PostHog token, and every key. It must keep only names of the `KEY_…` shape with string values, never return or log a name or value, and `whoami` must answer only with the caller's own label. The names (labels) are visible to whoever can read the Worker's settings in Cloudflare [R: Cloudflare, Wrangler commands, `secret list` prints names and types]. Labels are not secret, but they name your computers, hence made-up names (K3).
- **Plaintext at rest (K2: key).** Cloudflare stores the value encrypted and shows it to nobody [R: Cloudflare, Secrets]. Only our running code reads it. A malicious deployed version could send every key out; with fingerprints, it could still catch each key as it is used while it runs. After any deploy you doubt: roll back, then replace the keys.
- **Timing of comparisons.** As today: hash the presented key once, compare against the hashes of the secrets (computed once per Worker instance). The attacker doesn't control what a hash looks like, so an early-exit string comparison leaks nothing useful (`packages/core/src/auth.ts:25`). The time per request depends on the number of keys, which is not secret.
- **What is logged.** Nothing new. The log guard admits only its closed set (`packages/core/src/log-guard.ts:33-79`); `whoami` adds no log event. The label still goes to PostHog as a flag distinct id when it is `e2e` or `agent:…` (`workers/api/src/flags.ts:124-127`); keys never do.
- **Rollbacks.** A rollback can bring back a revoked key (§3.4, inferred). Same as today.
- **Take-down and the viewer.** Unchanged: take-down needs a key exactly as before, and the viewer holds no key.

## 8. Build tasks

Each fits in one pull request. All are `risk: boundary` (they touch publish keys), so each contract needs a threat model section.

### Task K-1: per-key secrets and `whoami`

- `authenticate` accepts the old list and `KEY_…` secrets (§3.1): name rule, value rule, same-key-twice fails closed. `GET /v1/whoami` and MCP tool `whoami` return `{label, via}` for a valid key and `401` otherwise, both adapters alike. A smoke step checks `whoami` with the `e2e` key. `workers/api/README.md` documents it.
- **Acceptance:**
  1. In workerd tests: a key in a `KEY_…` secret is accepted with the right label; a key in the old list still is; a short or malformed value opens nothing; the same key in two secrets is refused; a secret name of the wrong shape is ignored.
  2. In production, after K-1's deploy: the smoke passes with today's `e2e` key and `whoami` says `e2e`, `via: legacy-list`.
  3. In production, after migration step 3: the smoke passes with the new `e2e` key and `whoami` says `via: key-secret`. **This proves that the Worker can list its secrets.** If it fails, stop and switch to the fallback (§3.1) in a follow-up task.
  4. Nothing that worked before breaks: the full smoke passes.

### Task K-2: scripts and manual

- `scripts/agent-key.lib` accepts 32 to 128 letters and digits as well as 64 hex (the placeholder of 64 zeros still works). `scripts/agent-artifact whoami`. `infra/MANUAL.md` "Publish keys" rewritten as proposed below.
- **Acceptance:** with a key in the new format, `scripts/agent-artifact whoami` prints its label against production, and `scripts/agent-publish` publishes with it; `bash scripts/agent-artifact.test.sh` and `bash scripts/agent-publish.test.sh` pass on their main path; the founder follows the manual's add-a-key steps from a phone once, for real, and the new client's `whoami` shows its label.

### Task K-3: remove the old list

- After migration step 7. Removes `PUBLISH_KEY_HASHES` from code, `env.ts` and docs, and the `via` field.
- **Acceptance:** the smoke passes; `whoami` answers `{label}`; nothing reads `PUBLISH_KEY_HASHES`.

### Proposed changes to `infra/MANUAL.md` (for task K-2; not made here)

- Replace "Publish keys: `PUBLISH_KEY_HASHES` and `E2E_PUBLISH_KEY`" with "Publish keys: `KEY_…` secrets and `E2E_PUBLISH_KEY`": the name rule, the value rule, where each client gets its key, and four procedures: add a key (§3.2), remove a key, lost device (§3.3), replace the `e2e` key (§6 step 3).
- Replace "Labels in use" with a table of label, secret name and where the plaintext is kept (the password manager, or GitHub for `e2e`).
- Remove the four key files from the list of files that matter, except as copies.
- Add: don't change keys while a deploy runs; after a rollback, check revoked keys.

## 9. Sources

Cloudflare documentation, read on 2026-12-12 through Cloudflare's documentation search (developers.cloudflare.com itself was not reachable from this session):

- [R: Cloudflare, Secrets] https://developers.cloudflare.com/workers/configuration/secrets/ — adding and deleting secrets in the dashboard (each ends with **Deploy**), values hidden after saving, "To your Worker, there is no difference between an environment variable and a secret", Secrets Store as an account-level alternative.
- [R: Cloudflare, Limits] https://developers.cloudflare.com/workers/platform/limits/ — 64 (Free) or 128 (Paid) variables per Worker, secrets and text together; 5 KB each.
- [R: Cloudflare, Wrangler commands] https://developers.cloudflare.com/workers/wrangler/commands/workers/ — `secret put` and `secret delete` create and deploy a version; "Secrets are never deleted by a deployment"; `secret list` prints names and types.
- [R: Cloudflare, Wrangler configuration] https://developers.cloudflare.com/workers/wrangler/configuration/ — "Wrangler will not delete your secrets"; binding names must be valid JavaScript variable names.
- [R: Cloudflare, Versions & deployments] https://developers.cloudflare.com/workers/versions-and-deployments/ — a version captures code, assets, bindings and compatibility settings.
- [R: Cloudflare, Rollbacks] https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ — rollbacks go to one of the last 100 versions; connected resources are not changed.
- [R: Cloudflare, Bindings] https://developers.cloudflare.com/workers/runtime-apis/bindings/ — bindings are on the `env` object.
- [R: Cloudflare, Workers authorization] https://developers.cloudflare.com/workers/authorization/workers/ — managing secrets needs Editor on the Worker.
- [R: Cloudflare, Secrets Store] https://developers.cloudflare.com/secrets-store/manage-secrets/ — account-level secrets, open beta, 100 per account. Not compared further: it is in beta, and a Worker reads only the store secrets it is bound to in its configuration, so a new key would need a code change.

Repository files are cited inline with line numbers, at `1c81bcd`.

## 10. What I could not verify

- **That `Object.keys(env)` lists secrets in production.** Not stated by Cloudflare. I tried to check it in a local workerd but the installed Miniflare is a beta with a changed configuration format, and I stopped rather than spend the budget. Task K-1 criterion 3 settles it; §3.1 has a fallback.
- **That a version carries its secrets' values**, so that a rollback restores old keys. Inferred from "a version captures ... bindings".
- **How quickly a deleted secret stops working everywhere.** Inferred: seconds.
- **That secrets cost nothing.** Inferred from Workers pricing listing no such charge; not read on the pricing page in this session.
- **The flags' current targets** in PostHog. I did not read them, to stay within the task (no external resources read). Before migration step 7, `bash scripts/agent-flags list` shows them.
- **Which plan the Cloudflare account is on** (Free or Paid). Either limit is ample.
- **The exact Claude Code command** to add an MCP server with a header on your version. Task K-2 writes it into the manual after trying it.
- **Whether R-0007 decision 9 was decided.** The repository still lists four labels (`infra/MANUAL.md:114`), so as far as it shows, cloud sessions still use `agent:claude-code`.
