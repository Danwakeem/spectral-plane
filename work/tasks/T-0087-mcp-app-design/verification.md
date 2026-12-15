---
task: T-0087
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 3e46ffd20420ee0e222c93905175296195c7aa5f
verdict: pass-with-notes
---

## Criteria

1. **R-0015 exists in the house shape, claims marked**: pass. There is a summary first, "Decisions for you" (P1 to P6) with costs and a one-line reply, §11 Sources (dated 2026-12-15) and §12 "What I could not read or verify". Outside claims carry [read: source], [inferred] or [tried]. I spot-checked these against primary sources on 2026-12-15:
   - **Confirmed, MCP Apps spec 2026-01-26** (raw `specification/2026-01-26/apps.mdx`):
     - `ui://` and `text/html;profile=mcp-app` are both MUSTs.
     - A tool points at its interface with `_meta.ui.resourceUri`.
     - `visibility` defaults to `["model","app"]`, and the host "MUST reject `tools/call` requests from apps for tools that don't include `"app"`".
     - The view requests are `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/request-display-mode`, `tools/call` and `resources/read`, plus the `size-changed` notification.
     - The sandbox proxy must be on a different origin and have `allow-scripts allow-same-origin`.
     - The default CSP is as quoted. The stable default lists no `frame-src`, so it falls back to `default-src 'none'`.
   - **Confirmed, Claude:**
     - `embedded-sites`: for custom connectors, embedded sites are "available to a limited set of organizations, and not in every conversation". Browsers test `frame-ancestors` against every frame above the site. There is a warning about `*.claudemcpcontent.com` wildcards.
     - `send-messages`: Claude acts on a message only with the user's agreement, or places it in the message box. The limit is 8,000 characters, and messages should be sent on a user action.
   - **Confirmed, ChatGPT** (`apps-sdk/mcp-apps-in-chatgpt`):
     - It implements the standard: `text/html;profile=mcp-app`, `_meta.ui.resourceUri`, `ui/message`, `ui/update-model-context` and `tools/call`.
     - "Nested frames are blocked by default", and they need review.
     - The sandbox origin is `mcp-endpoint-<hash>.web-sandbox.oaiusercontent.com`.
     - That page says nothing about app-only visibility, and R-0015 §12 correctly lists that as unread.
   - **Confirmed, OpenCode:**
     - Issue #10884, "[FEATURE]: Add Support for MCP Apps in the desktop app", opened 2026-01-27, was closed as completed on 2026-12-08 by PR #68890. No maintainer comment states a status.
     - PR #68890 merged 2026-12-08 at merge commit `1eac5b2`. It works in the desktop app only, behind the `mcp_apps` flag, which is "off in releases".
     - In `packages/session-ui/src/tools/mcp-app.ts` at `1eac5b2`, lines 235-236 throw "OpenCode does not accept this from MCP Apps yet" for both `ui/message` and `ui/update-model-context`. Line 322 sets `frame-src` to the declared `frameDomains` or `'none'`.
     - In `mcp-app-view.tsx`, line 174 drops `event.source !== frame.contentWindow`, and lines 190-191 use `srcdoc` with `sandbox="allow-scripts allow-forms"`.
     - "v2.5.0" is sourced only weakly, from a third-party board commit and a Renovate note seen on the PR page (release 2026-12-09). It is plausible, not primary.
   - **Wrong or overstated:**
     - (a) The attack table says a page's own `<base>` is "blocked … (it comes after ours)", and §3 says the policy is the document's "first line". The prototype does not do this. See Blocking issues, B1.
     - (b) The summary says "nothing of the page is written into the conversation". That is our side only. Whether a host keeps the results of app-only calls is unknown (§12). Claude's own embedded-sites page also warns: "Don't rely on `visibility` … A client can still let the model call the tool."
   - **Could not reach:** the GitHub REST API for anomalyco/opencode (403, the repository is not enabled for this session). I used the public pages and raw files instead. I did not re-read the Claude quickstart, getting-started or the support article; those claims are taken as written.
2. **Three ways compared against the boundaries, with a recommendation and the attacks**: pass, with corrections. Way A is correctly rejected: it would change `frame-ancestors`, it is blocked for custom connectors, and it cannot work in OpenCode, whose view frame has an opaque origin. Way B is the right recommendation. My attacks on it are under Adversarial checks.
3. **The prototype was run locally**: pass. `npm ci` was already present. `node work/tasks/T-0087-mcp-app-design/prototype/run.mjs` gave exit 0 and 51 PASS lines (`$TMPDIR/spectral-plane/T-0087/my-run.txt`), the same as `run-output.txt`. The prototype runs in workerd only; `wrangler.jsonc` has no account or route. Its checks test what §9 says they test. Its hostile page is the "well-formed" one, though: it never tries escaping before the `<meta>`, so the checks do not cover B1.
4. **The build tasks can be contracted, and the founder's checks are step by step**: pass. Each of the four tasks has a flag (`spectral-chat-preview`), a risk, and acceptance criteria that can be tested in workerd and Chromium. Task 1 is correctly `boundary`. The founder's checks for Claude, ChatGPT, OpenCode and Claude Code are concrete. The contracts must carry the corrections below.
5. **`scripts/work-check lint`**: pass ("83 task(s) ok").

**Scope:** `git diff --name-only origin/main...HEAD` lists only `docs/research/R-0015…` and `work/tasks/T-0087-mcp-app-design/**`. There is no product code, `.github/` or governance file in it.

## Adversarial checks

I copied the prototype's `compose()` verbatim into a harness under `$TMPDIR/spectral-plane/T-0087/attack/`. The harness has a view whose host CSP is the spec default plus `resourceDomains`/`baseUriDomains`, and a stand-in viewer that logs requests. The test is an `<img>` from `/a/`, which the host policy allows and the viewer `<meta>` forbids.

| Page HTML | Result with the prototype's `compose()` | Result with the `<base>` and `<meta>` prepended at byte 0 after our own `<!DOCTYPE html>` |
| --- | --- | --- |
| normal `<head>` | blocked (good) | blocked |
| `<!--<head>-->` before the real head (our `<base>`/`<meta>` land inside a comment) | **loaded**: the meta policy is gone and the base is gone | blocked |
| `<script>` before `<head>` (runs before the meta) | **loaded** | blocked |
| no `<head>`, a `<header>` in the body (the regex `/<head[^>]*>/i` matches `<header>`, so the meta lands in the body and is ignored) | **loaded** | blocked |
| own `<base>` before `<head>` | the page's base wins (`baseURI` = `/i/`); bounded only by the host's `base-uri` | ours wins |
| page navigates its own frame | blocked by the host's `frame-src 'none'` (no request) | same |

Prepending keeps the page in standards mode (`CSS1Compat`). The escape is bounded by the host's policy. Under the spec default that means `connect-src 'none'` and the whole `speck.page` origin for images, scripts and styles, so it is not a leak today. It does, however, make "held to the narrower of both policies" false for any hostile page.

**Bridge (inferred host behaviour).** The spec does not require hosts to check the source or origin of a message; it says only "Validate all incoming messages". The design's defence for `parent.parent`/`top` therefore rests on host code: the reference proxy, AppBridge and OpenCode filter by source (read). For Claude and ChatGPT it is inferred. There is a partial defence that does not depend on the host, and the document does not state it: the page's frame is opaque, so its messages arrive with `origin "null"`, which a host that checks the proxy's origin rejects. That does not help in OpenCode, where the view is also opaque (OpenCode filters by source instead), or with a sloppy proxy that relays every child.

The design then widens the blast radius. §5 says the existing tools keep the default visibility `["model","app"]`, so through a breached bridge a page could fire, with the person's grant:
- `revise_artifact`, `take_down_artifact`, `publish_artifact` and `set_state`;
- `revoke_account_key` and `create_account_key`;
- for the founder, `suspend_account`.

The answers go to the view, not the page, but the actions happen. The defence that does not depend on how hosts filter messages is to mark every existing tool `visibility: ["model"]` and expose to apps only the narrow app tools the interface needs. The spec requires hosts to refuse those other tools (MUST).

**Authorization of `preview_page` compared with `read_artifact`:** narrower, which is good. It uses the same `mayReach`, the same grant, and the same revoke/suspension path. It answers only while the link is live and the account is not suspended, and it serves only the current version. No key reaches the interface or the page, and the API refuses requests that carry `Origin`/`Sec-Fetch-Site`.

**Lost headers:** way B drops `Referrer-Policy: no-referrer` and `Permissions-Policy`. The page's requests to `/_sdk/` and `/i/` may then send the sandbox origin as the referrer. This is minor: `<meta name="referrer" content="no-referrer">` restores the first, and an empty `allow` on the frame covers the second.

**Forged pick:** confirmed possible, as stated. The pick goes into the chat as the person's own (`role:"user"`) message once they press Send, so it is a prompt-injection channel with the user's authority. It is visible before Send, and Claude asks for agreement. This is acceptable for v1 if the message labels the quote as page content.

## Alignment

The design serves INIT-003 and the founder's question. It presents nothing as decided: P1 to P6 are options with costs, and status is "design proposal". There is no new paid product, nothing outside Workers Free, no framework, and no build step (AP-012, AP-025). Way C correctly defers Browser Rendering to a founder confirmation. The CPU figure for 1 MiB is labelled as measured in Node only, and task 1 proves it.

## Blocking issues

None for the design document as a verdict. The two findings below would block the build contracts if they were not carried; both are listed in the corrections.

- **B1:** the prototype's `compose()` lets any page escape the viewer `<meta>` and set its own `<base>` (tried, table above). This contradicts R-0015 §3 ("first line", "set its own `<base>`: blocked").
- **B2:** the only defence against a nested page reaching the bridge in Claude and ChatGPT is inferred host behaviour that the spec does not require. Meanwhile §5 leaves every existing tool, including key, take-down and suspension tools, callable by apps.

## Suggestions

- Restore `no-referrer` through a `<meta name="referrer">`, and give the page frame `allow=""`.
- If a host ignores `baseUriDomains`, the inherited `base-uri` blocks our `<base>` and the look fails to load. The interface could detect this, or rewrite root-relative `/_sdk/` and `/i/` addresses.
- Qualify "nothing of the page is in the transcript" to "nothing in our answers to the model". Hosts may keep the results of app-only calls, and a client may let the model call `preview_page`.
- In v1, label the forged-pick quote in the `ui/message` text as page content, not as the person's words.
- Cite the v2.5.0 release from its release page rather than a third-party commit.
- The 1 MiB smoke step on production should reuse or clean up its page, so the smoke does not grow storage.

## Re-check at 3e46ffd (the executive's deploy-guard fix)

This section covers `git diff e6434c9..HEAD`. The design findings above apply unchanged.

- **What the commit changes:** it deletes `prototype/wrangler.jsonc`. `run.mjs` now writes the same settings, as plain JSON, to `$TMPDIR/spectral-plane/T-0087/prototype-worker.json` and passes that file with `--config` to `wrangler dev --local`. The commit also touches `contract.md` (status) and `verification.md`; no other file changes.
- **The fix is honest, not a way round the guard.** `scripts/deploy-guard` exists to check configs that are committed and deployable. The deploy workflow deploys only `workers/api/wrangler.jsonc` and `workers/view/wrangler.jsonc`, each by `--config`.
  - The refusal "only workers/view may serve static assets" was not caused by assets. The prototype config has no `assets` key, so the message is a false positive: most likely `jq` could not parse the JSONC comments (the source shows `jq ... || fail`; I did not run that `jq` call on the old file).
  - The config is now written at run time, outside the repository, with no account, route or binding, and wrangler is started with `--local`. Nothing that could be deployed is committed.
  - `run.mjs` is still scanned by the guard's script checks.
  - `scripts/deploy-guard` gives exit 0: "deploy-guard: ok (2 wrangler config(s))".
- **Prototype runs:** four runs under load (load average 12.8) gave 51, 51, 51 and 50 passing checks.
  - The one failure was `[direct] clicking a part of the page selects it in the view`.
  - The cause is in the runner and does not depend on this commit. `run.mjs:174-175` clicks `#intro`, then reads `#picked` at once, with no wait. The pick arrives by an asynchronous `postMessage` from the page's frame to the view, so under load the read can see the earlier forged pick.
  - In the same failing run, the next check passed: the `ui/message` quoted "Tomatoes go in the sunny bed in May.". So the selection worked; the check only read it too early.
  - This undermines nothing in R-0015.
  - The fix, for the build's browser test: `await view.locator("#picked").filter({ hasText: "Tomatoes" }).waitFor()` before the check.

## Corrections the build contracts must carry

1. **Task 1, composition:** the interface builds the frame document as `<!DOCTYPE html><base href="…"><meta http-equiv="Content-Security-Policy" content="…">` (and `<meta name="referrer" content="no-referrer">`) prepended at byte 0, before the page's HTML, never inserted after a regex match. Acceptance adds hostile pages with `<!--<head>-->`, a `<script>` before `<head>`, `<header>` without `<head>`, and a `<base>` of their own. Each must leave the `/a/` image blocked and `document.baseURI` equal to ours.
2. **Task 1, tool visibility:** every existing tool gets `_meta.ui.visibility: ["model"]`; only `preview_page` (and later the specific app tools of tasks 3 and 4) include `"app"`. Acceptance adds two checks: an AppBridge host refuses the interface's `tools/call` of `revise_artifact`, `take_down_artifact` and `create_account_key`, and text-only clients see the same tools with the same answers.
3. **Task 3** must not rely on the default visibility of `get_artifact`/`revise_artifact`. It either marks those two `["model","app"]` deliberately (accepting that a bridge breach could deface or restore a page, never touch keys or accounts) or adds a narrow app-only restore tool. Its risk becomes `boundary` if it exposes a write.
4. R-0015 §3 and §12 (or the task 1 contract) must state plainly that:
   - the spec does not require hosts to filter by message source;
   - the only defences that do not depend on the host are the page's opaque origin (`"null"`) and the narrow app visibility above;
   - P3 (b), a preview with no scripts, is the fallback if a founder check shows a breach.
5. The founder checks for Claude and ChatGPT gain one step: publish a made-up page whose script posts `tools/call` and `ui/message` to `parent`, `parent.parent` and `top`. Pass means that no permission prompt appears and nothing appears in the chat or the page's version history.
6. Task 1's browser test waits for the pick to arrive (a locator `waitFor`) before checking the selection. It must not read `#picked` straight after the click (the race in `run.mjs:175`).
