---
task: T-0257
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 7a81cba4e8af36970738422da64d0403bf0dbba6
verdict: pass
---

Round 2. Round 1 reviewed `17139ac` and failed on one finding: the link guard cut a bare address at `.com` or `.co`, so for the words `example.com.au` it kept `https://example.com/` and dropped the right link. It also noted a slow code-fence pattern, reported figures above the reservation, a clean-up that could put an address together, and "today" in UTC. This round reviewed `17139ac..3cd9572` and re-ran the checks. No model, Workers AI, Browser Run, paid API or Cloudflare account was called.

**Rebase onto `947c3d7` (T-0259).** The reviewed code was `3cd9572`; `reviewed_head` is the same work rebased. `git range-diff` shows one difference, `EXPECTED_CHECKS` in `scripts/deploy-guard.test.sh` (689, now 710: 700 on `main` plus this task's 10). T-0259's guard rules read workflow files and this task's `ai` rule reads Wrangler configs, so they do not interfere. Re-run on the rebased head: `scripts/deploy-guard` ok, `deploy-guard.test.sh` 710 passed, `rerun-failed.test.sh` 20 passed. T-0259 changed no TypeScript, config or dependency, so the runs below were not repeated; they are from `3cd9572`.

## Blocking issues

None.

## Round 1 findings, re-checked

| Finding | Now |
| --- | --- |
| Link guard cuts an address (blocking) | Fixed. Every row of the round 1 table behaves correctly: the wrong site is dropped, and the written one is kept (`a.com_b` is read as no address at all, so both are dropped). |
| Code fence slow | Fixed. `unfenced()` uses plain string steps. A fence with 20,000 spaces took 2 to 4 ms, 200,000 letters 4 ms. |
| Reported figure above the reservation | Fixed. The reservation stays and the row says `over`. |
| Clean-up builds a new address | Fixed. It repeats until nothing changes. |
| "Today" in UTC | Changed by the contract amendment: `localDate`, within a day of the UTC date. |

## Adversarial checks

**Links kept only because the person typed exactly that word:** `report.pdf`, `node.js`, and `end.Then` (a missing space after a full stop) allow `https://report.pdf/`, `https://node.js/` and `https://end.then/`. I agree this is acceptable: the model would have to turn that exact word into a link, and no other address becomes possible.

**Dropped or refused, as they should be**
- `v1.2`, `e.g`, `a.b`; `https://the.end/` from "the end.Then"; `report.com` for `report.pdf`; `nodejs.org` for `node.js`.
- The domain of an e-mail address, another mailbox on it, and `sam@good.com` when `sam@good.com.au` was written.
- A subdomain, a parent domain, another path, another port, a longer name (`good.com.au`, `notgood.com`), a trailing-dot host, another case in the path.
- `good.com@evil.com` and `https://good.com@evil.com`: neither site is allowed.
- Look-alike Cyrillic letters, and a different punycode name. `münchen.de` and its own punycode spelling are the same address and are kept.
- Apostrophes: `https://good.com/it's` allows only itself. `good.com'evil.com` and `https://good.com'https://evil.com` allow neither site, and `sam's.evil.com` does not allow `s.evil.com`. Nothing could be smuggled this way.
- A site after a zero-width space, inside a query (`?u=evil.com`) or after a comma in a path.

**Clean-up.** The round 1 case, a doubly nested one, `ht[tp](…)s:[/](…)/evil.com` and `w<www.a.bad>ww.evil.com` all leave no address. It ends because every further pass has removed at least one address, so the text is shorter. The longest texts the template allows, made of repeated awkward pieces, took under 7 ms; 2,000 characters of words took at most 36 ms.

**Settling, on D1 in workerd**
- 20 calls at once for one account, each reporting 500: 5 rows of 69, all `over`, 345 in total.
- 150 accounts at once, each reporting 1,000,000,000: 70 rows, 7,980 of 8,000.
- 69.0001 against 69 is `over`; 69 and 0.25 are `settled` as reported; -5, 0, NaN, Infinity, null and `"7"` keep 69 as `unreported`.
- A second settle changes nothing.
- A repaired request whose first call reports 9,999: 79 (`over`, one page), then 12 (`settled`, no page).

So settling can only lower a total or leave it, and the reserving statement alone decides the caps.

**Answers.** Bare JSON, ` ```json `, ` ``` `, one-line, CRLF, spaces around the fence, and backticks inside a text are all read. An unclosed fence, or prose before the fence, goes to the repair call, as before.

**The person's date.** With UTC at 2026-12-24T02:00, only 2026-12-23, -24 and -25 are used. Two days off, `2026-02-30`, a date with a time or a trailing space, an empty text, null, a number, a list and an object all fall back to UTC. Year end and 29 February work. The value must equal one of three computed dates, so nothing else can reach the prompt. The oldest date the guard can accept is one day before the UTC date. The reservation still uses `now` in UTC.

**Tests.** No assertion that is on `main` changed. In files that exist on `main`, the changes are: one line added to the migration list, the `deploy-guard` cases with their count and the `.ai` deletion in one fixture, and the `ai` binding left out of the tests' config. The changed numbers in "does not make the repair call when it would pass a cap" (290 used, 60 reported) are in this task's own test, which still tests the same thing.

## Suggestions

1. **`www.` names and e-mail addresses are still picked out of a longer bare address.** The words `good.com/www.evil.com/x`, `good.com/?u=www.evil.com` and `good.com/x@evil.com` allow `https://www.evil.com/x`, `https://www.evil.com/` and `mailto:x@evil.com`. The person did type those characters, so this does not block. The README's "no part of a longer name counts" is slightly broader than the code.
2. **Some written links are dropped:** `site:good.com`, `good.com—nice`, `good.com's`, a markdown link to an address with no scheme, and a bare IP address. It errs on the safe side; the result names the first kind.
3. B4 should pass `localDate`. Without it, the evening case of round 1 is still refused.
4. The deliberately kept limits in `result.md` (an event under way is refused, a bare name stays as plain text, no row clean-up, no time limit) are fine at this stage. So are my round 1 rulings: a failed request counts as a page, and a refusal from Cloudflare does not stop the day.

## Criteria

| # | Verdict | Evidence |
| --- | --- | --- |
| 1 | pass | `model.test.ts`, and the fence and repair checks above |
| 2 | pass | edge and at-once tests, and the settling checks above. In round 1 a read-then-insert rewrite failed all three at-once tests; the reserving statement has not changed since |
| 3 | pass | the link and date checks above, with the amended "today" |
| 4 | pass | judged in the reserving statement, unchanged |
| 5 | pass | 689 guard checks. The dry run of round 1 listed `env.AI`; config and lockfile have not changed since |
| 6 | pass | static test |
| 7 | pass | runs below |
| 8 | pass | rates confirmed on Cloudflare's pricing page in round 1; the unverified list is honest |

## Runs

In a clone at the reviewed commit with the lockfile's versions, on Node 22; CI uses 26.

| Check | Result |
| --- | --- |
| `build:app`, `check`, `lint:react`, `scripts/deploy-guard` | pass |
| workers / view / smoke | 1928 / 517 / 55, all pass |
| `deploy-guard.test.sh` | 689 passed, 0 failed |
| `log-guard` browser test | 1 of 1 |

## Not checked

The real binding (`result.md` lists what the first real call must show; an `over` row there means the worst case is wrong). The dry run was not repeated. The other browser tests were not run. Migration `0031` changed only in a comment since round 1, so it was not applied by hand again; the workers tests apply it.
