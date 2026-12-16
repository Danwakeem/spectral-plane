# T-0159 result

## Built
- `scripts/smoke`: one step "standing page", after the state steps. With `SMOKE_STANDING_LINK` unset it prints `smoke: standing page: skipped (SMOKE_STANDING_LINK is not set)`. When set, the value is validated as `[A-Za-z0-9_-]+`, then: a guest read says `visitorsCanChange: true` and has the slot `smoke`; a guest change to `smoke` (value `run-<epoch>-<random>-<random>`, `baseSeq` the slot's seq from that read) is accepted (200, `seq` moved on); a second guest read shows the value with `by: "guest"`. A page that reads as unknown, with the setting off, or without the slot fails the step. The link is only in the request path: no label, FAIL line or log holds it.
- `.github/workflows/deploy.yml` and the text it is checked against in `scripts/deploy-guard` (its `smoke` block): `SMOKE_STANDING_LINK: ${{ secrets.SMOKE_STANDING_LINK }}` next to `E2E_PUBLISH_KEY`.
- `infra/MANUAL.md`: the secret in "Where keys live", a new section "The standing smoke page" (one-time steps, what a failure means), and the secret list of the GitHub section. `workers/api/README.md`: the secret in the deploy paragraph.
- `workers/api/smoke-test/smoke.test.mjs`: a stand-in `standingPage()` (the viewer's unknown-link answer with the full header set, made over into the state's, stateful: seq, value, by); the skipped line in the passing case; a passing test with the stand-in (also checks the link is not in the output); one fault row, "a standing page whose setting is off" (4 FAIL lines).

## Commands
- `npx vitest run --project smoke`: 55 passed (was 53).
- `shellcheck scripts/smoke scripts/deploy-guard`: clean. `bash scripts/deploy-guard.test.sh`: 583 passed. `scripts/work-check lint`: ok. There is no `scripts/smoke.test.sh`.
- The step is 3 loopback requests; the whole smoke run stayed at about 108 s as before.

## Deviations
- The contract did not mention the slot: a guest can only change an existing slot (`baseSeq` >= 1), so the standing page needs a slot `smoke`. Documented as step 2 of the founder's steps; its absence is reported as a failure of the "guest reads" line.
- `scripts/deploy-guard` was edited (not in the Scope) because it holds the expected text of the smoke step and would have refused the workflow.
- The test proxy now sets `request.body` so a change can read what was sent.

## The founder's one-time steps (as in infra/MANUAL.md, "The standing smoke page")
1. Make or pick a public page you own; tick "visitors can change data" in the app.
2. Ask an agent to `set_state` on it: key `smoke`, value `"ready"`, `baseSeq` 0.
3. Add the 26-character link id (after `/a/`) as the repository secret `SMOKE_STANDING_LINK` of the environment `production`.
Until then the smoke skips the step. A failure rolls the deploy back; the manual says what each line means.

## Review round 1 fix
- `scripts/infra-drift-github` (a second file outside the Scope) expects the `production` environment to hold every secret `deploy.yml` names, so the new optional `SMOKE_STANDING_LINK` made it report DRIFT. It now has a small explicit list `OPTIONAL_SECRETS` (that one name): absent prints `secret SMOKE_STANDING_LINK (production): optional, not set` and is not drift; present is fine. Every other name stays required. `scripts/infra-drift-github.test.sh` covers optional absent, optional present, and (existing loop) each required secret missing.
- `infra/MANUAL.md` step 2 says the agent's key must belong to the founder's own account.
- Other places listing the workflow's secrets or the smoke step: only `scripts/deploy-guard` (already updated) and `scripts/infra-drift-github`; nothing else in `scripts/` or `.github/`.
