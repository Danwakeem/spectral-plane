---
task: T-0247
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: c006a5e337cfdb4549989b8eda84c9b1a7838110
verdict: pass
---

# T-0247 verification

**Re-confirmed after a rebase onto `d9f3c89`.** First reviewed at `4a9944f08820abdac5a40a95208b375a17b6dc22`; `git range-diff` shows the commits unchanged, and nothing merged since touches `infra/`, `scripts/` or `.github/`. Rerun on the rebased commit: `infra-validate`, `infra-guard` and `deploy-guard` exit 0, `infra-guard.test.sh` 160 passed. The rest below was run before the rebase.

## Blocking findings

None.

## What the merge does

- **The plan should be exactly two creates.** `infra.yml` runs on this merge because `infra/` and `scripts/infra-*` change. A synthetic plan for the state as recorded (six resources unchanged, two creates) passes the gate. The real plan is not seen until CI runs it; anything but the pinned values is rejected before the apply.
- **After it, every later `infra` run is rejected** until a follow-up PR records the two record IDs. Confirmed with a synthetic state holding both records: `[state] … does not match an inventory state_id`, for both. T-0025 records the same for the first three.
- **Only `infra` runs are blocked, not product deploys.** `deploy.yml` is a separate workflow. It calls `infra-guard` only to check workflow files, and never reads the OpenTofu state or runs the gate.
- MANUAL.md says this in "Recording a record's ID", linked from the DNS section, but not in "Custom domains" (suggestion 1).

## The guards

No rule is looser for any other record.

- Both scripts pin address, name, type, content and proxied. A missing `proxied` pin still means `false`.
- The gate's name pattern takes one optional `*.` at the very start. It refuses `*.*.domains…`, `a.*…`, `**.…`, `*domains…`, `*speck.page` and `*.evil.com`.
- A second wildcard, `*.speck.page` in place of the approved one, and `origin` as type `A` fit the pattern but are refused as not approved.
- `spf` or `dmarc` proxied, `origin` not proxied, another CNAME target, another name and another TTL are all refused by the gate. `infra-guard` refuses a changed target and a proxied `spf` in `dns.tf`.
- The `.test.sh` changes are only the expected message, a comment, a label, and the counts (3 to 5 records, 4 to 6 creates in all).

## Serving

From the repository, no request to `origin.speck.page` or `<anything>.domains.speck.page` reaches a Worker.

- Neither `wrangler.jsonc` has a route, and `deploy-guard` refuses `routes`, `route` and `custom_domain`. `infra/` declares none.
- MANUAL.md records two Custom Domains, `speck.page` and `app.speck.page`. Neither is a wildcard, and it records no `*.speck.page` route.
- If a request did arrive, `spectral-api` answers 404 on any host not its own, before routing (T-0235). The viewer answers 404 unless the host is a live connected domain (T-0236), and no code in the repository writes a row to `domains`.

**Not verified:** the zone's live routes and Custom Domains (only the dashboard shows them), and that T-0235 and T-0236 are deployed (they are on `main`).

## The founder's steps

Steps 1 to 6 match R-0027 §5 A, in order, and can be followed without it. Advanced Certificate Manager is declined, the fallback origin is set only in step 2, the customer's record is DNS only, and both test objects are deleted. Nothing adds a route, a token or a paid feature; B and the rollback rule are marked for D4. The cost text agrees with R-0027 §2. "Wait for the `infra` run to pass" is right: this merge's own run is the one that can pass; later ones are rejected. The only 32-digit ID on added lines is the `speck.page` zone's, already public here. No email, token or real person's domain.

## Suggestions

1. In "Custom domains", add one sentence: after this merge, later `infra` runs are rejected until the executive records the two IDs; product deploys are not affected.
2. In step 1, say what to do if the records are missing after a green run: stop and tell the executive. If another commit reaches `main` first, the run skips its work and still shows green (`scripts/fresh`), and nothing is created.

## What was run

| Check | Result |
| --- | --- |
| `scripts/infra-validate`; `tofu fmt -check` | exit 0 |
| `scripts/infra-guard`, `scripts/deploy-guard` | exit 0 |
| `scripts/infra-gate schema` and `r0a`, on the committed inventory | exit 0 |
| `shellcheck` on the four changed scripts | exit 0 |
| `infra-guard.test.sh` | 160 passed, 0 failed |
| `infra-gate.test.sh`, as it is | exit 1: 551 passed, 216 failed |
| the same on `origin/main` (`2b8acda`) | exit 1: 551 passed, 216 failed, the same output |
| `infra-gate.test.sh`, scratch copy with `/usr/bin/rm` also on the stub `PATH` | 767 passed, 0 failed; `origin/main` the same |
| `infra-drift-github`, `deploy-guard`, `deploy-preflight`, `shadowing`, `fresh` suites | 117, 590, 10, 50 and 8 passed, 0 failed |
| `scripts/work-check lint` | 243 tasks ok, before this file was added |

The 216 failures come from this session's `rm` wrapper, as the result says, and not from the change.

Not run: `tofu plan` or `apply`, anything with credentials, `infra-gate r0b` against the real API, and the product tests (no product code changed). Not verified: that Cloudflare accepts the records, and the dashboard names in the steps.
