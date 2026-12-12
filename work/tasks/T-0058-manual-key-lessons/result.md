# T-0058 result

Changed `infra/MANUAL.md`, section "Publish keys", only:

- "Replace the `e2e` key" step 2 says to turn symbols off before generating, and never to use one key for two secrets.
- After step 6: what `HTTP publish: status 401` in the smoke means, and its four causes.
- "Before you change any key" item 3: the rollback check is partly done; what was seen, and what is still untried.
- Migration checklist: steps 0, 4 and 5 ticked; step 6 marked as put off by the founder.

## What was seen in production on 2026-12-12 (UTC)

Read by the executive from the `deploy` run 48981695628 (attempts 2 to 4) and from Cloudflare's deployment, version and secret lists for `spectral-api`.

| Time | Event |
| --- | --- |
| 14:24:13 | Attempt 2 deploys version `90de2ba1`. The Worker's only secret is `PUBLISH_KEY_HASHES`; GitHub already holds the new `e2e` key. |
| 14:24:26 | `smoke: FAIL: HTTP publish: status 401, want 201` |
| 14:24:32 | Rollback step, unattended: api back on `7e39df31`, "verified back". No secret differed between the two versions. |
| 14:34:20 | Dashboard version `ef1ac11d`: "Add secret: KEY_E2E KEY_AGENT_CLAUDE_CLOUD", deployed. |
| 14:34:58 | Attempt 3 records `ef1ac11d` as the version to go back to, then deploys `6e8cb9ac`. |
| 14:35:19 | `smoke: FAIL: HTTP publish: status 401, want 201` (59 seconds after the secret was deployed). The founder later said the key had been generated with symbols. |
| 14:35:25 | Rollback step, unattended: api back on `ef1ac11d`, "verified back". |
| 14:37:01 | Secret names listed: `KEY_AGENT_CLAUDE_CLOUD`, `KEY_E2E`, `PUBLISH_KEY_HASHES`. |
| 14:38:50, 14:39:17 | Two dashboard deployments (the founder replaced the secrets). |
| 14:40:44 | Attempt 4 deploys `003ccaf4`; the run succeeds at 14:41:30, smoke included. |
| 14:47 | From a cloud session: `scripts/agent-artifact whoami` prints `label: agent:claude-cloud`, `via: key-secret`. |

Limits: the secrets kept by the 14:35 rollback held a value the Worker refuses, so this shows the names survived, not that a working key kept working. A rollback after a key was deleted, or after one was added while a deploy ran, has not been tried. Which of the four causes of a 401 applied was not measured; the founder reported symbols.

Evidence for the change itself: `scripts/work-check lint` passes (run by the executive).
