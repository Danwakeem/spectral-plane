# T-0257 result

In-app agent B3: the counted model call, its daily caps and the two guards. Nothing calls it; nothing a person sees changes. No model, Workers AI, paid API or Browser Run was called, and nothing touched the Cloudflare account.

## What was built

| Part | Where |
| --- | --- |
| Binding `AI` | `workers/api/wrangler.jsonc`, `src/env.ts`; guard `check_ai_setting` in `scripts/deploy-guard` |
| Table `model_calls` (one row a call: day, account, `page` 0/1, neurons, outcome; no words) | `workers/api/migrations/0031_model_calls.sql` |
| `MODEL_CAP`, `ASSISTANT_MODEL`, `worstCaseNeurons`, `checkModelRequest`, `reserveModelCall`, `settleModelCall` | `packages/core/src/capabilities.ts` |
| `guardTemplateData`, `COVERED_DATES` | `packages/core/src/model-guards.ts` |
| `makeTemplateData(env, {accountId, templateId, words}, now)` | `workers/api/src/model.ts` |
| Stand-in and tests | `workers/api/test/model-standin.ts`, `model.test.ts` (28 tests) |
| Docs | `infra/MANUAL.md` "Workers AI", `workers/api/README.md` |

## Worst-case neurons (criterion 8)

Rates for `@cf/google/gemma-4-26b-a4b-it`: 9,091 neurons per million input tokens, 27,273 per million output tokens (developers.cloudflare.com/workers-ai/platform/pricing/, read 2026-12-23; they reproduce R-0029's first gemma call, 337 in and 133 out = 6.69).

`worst = ceil((input × 9,091 + 2,500 × 27,273) / 1,000,000)`

- Output is fixed at 2,500 tokens (`max_completion_tokens`).
- Input is bounded per call by the request's UTF-8 bytes plus 64, not by an estimate: a token holds at least one byte. That this holds for gemma's tokenizer and chat format is reasoning, not measured. At most 16,000; a larger request is not sent.
- 2,000 input tokens: **87** (R-0029's "about 86"). The ceiling: **214**. A first call with 200 bytes of words reserves 80 to 82; the same words are 7 to 25 once settled (R-0029 §3).

## The count

- One statement (`INSERT … SELECT … WHERE`) judges the account (exists, not suspended, not absorbed), the account's pages and neurons and the day's neurons, and writes the row. Tested against D1 in workerd: eight reservations sent at once with room for one, for each of the three caps, give one. With the store temporarily rewritten as read-then-insert, all three tests failed (8 passed instead of 1); then restored.
- A page is counted with its first call, whatever comes of it (a refused date, two bad answers, a failure of the platform). The repair call adds neurons, not a page.
- No figure, a failed call, or a settle that fails: the worst case stays. A figure of 0 or less counts as none. A figure above the reservation is not recorded (fix round 1).
- A day is the UTC day the request started; a repair made just after midnight counts to it.

## The guards

- **Links.** A link field, or an address inside a text, stays only if it appears in the person's words: the same address after trimming, scheme and host in lower case, no scheme read as `https:`, a bare e-mail as `mailto:`, port, path, query and fragment exactly the same. How an address is read was changed in fix round 1 (below).
- A dropped link's text stays; a text that was only an address becomes `(link removed)` if required or in a list, and is left out otherwise. The `links` entries of `summary` and `explainer` need their address, so the whole entry goes.
- **Dates.** `rsvp.date`, `rsvp.replyBy`, `trip.days[].date`, `calendar.events[].date` (its `endDate` is never earlier). Before the person's today (fix round 1): the request fails, naming up to three dates, with no repair call. `summary.date` is a report's date and is not covered; the other templates have no date (a `plan` has none).
- **Consequence to judge:** a calendar cannot hold a past event even when the person wrote its date, as the contract says.

## Verified and not

Read on 2026-12-23: the binding's config form `{"ai": {"binding": "AI"}}`; Workers AI has no local simulation; 10,000 free neurons a day, past which a call on Workers Free fails (error 3036, HTTP 429); gemma is available on Workers Free; the model's parameters. `@cloudflare/workers-types` 5.20261201.1 types the model with a chat-completions output.

**Not verified: no call was made through the binding. A later build must check on its first real call:**

1. **That `usage.neurons` is there.** The saved REST answers of R-0029 have it; the binding's types do not list it. Without it every call keeps its worst case (about 81), so an account gets about 4 calls a day, not 10 pages. `model_calls.outcome` must read `settled`, not `unreported`. If it reads `unreported`, the executive decides whether to settle from `usage.prompt_tokens` and `completion_tokens` at the rates above (not built: the contract says to keep the reservation).
2. That the text is at `choices[0].message.content` (otherwise every answer reads as empty, is repaired once and fails).
3. That `chat_template_kwargs.enable_thinking: false` turns thinking off through the binding, and `finish_reason` is not `length`.
4. That `prompt_tokens` is below the byte bound used to reserve.
5. That the reported neurons match the dashboard, and that a call with no third argument shows no AI Gateway use.
6. What a failure past the allowance looks like. All failures give the same words to the person today.
7. The `-external` model name (R-0029 §6, R-0030): no outside person's words until Cloudflare answers.
8. That the deploy token may add the binding (first deploy).

## Choices and what is not done

- `npm run dev` is now `wrangler dev --local`: with an `ai` binding, a plain `wrangler dev` would connect to the real account and its calls would count and could cost. The tests' copy of the config drops `ai` as it drops `browser`.
- R-0028 §2 proposed that a refusal from Cloudflare stops the rest of the day, as Browser Run's `429` does. The contract does not ask for it and it is **not built**: each later request is still counted and fails at Cloudflare, bounded by the caps, at no cost on Free.
- No time limit of our own on the call (no timers, FDN-027).
- Old rows of `model_calls` are not removed.
- Existing tests, additions that any new migration or binding needs, no check weakened: `rollback.test.ts`'s list of migrations gained `0031_model_calls.sql`; in `deploy-guard.test.sh` the fixture that builds a second API config also deletes `.ai` (as T-0251 did for Durable Objects) and `EXPECTED_CHECKS` went up by the 10 new cases.

## Checks

Rebased on `466f8d9` (T-0256). One conflict, `EXPECTED_CHECKS` in `deploy-guard.test.sh`: 679 (T-0256) plus this task's 10 cases is 689, as a run of the suite counted. T-0256's new guard rules accept the config with the `ai` binding.

The worktree's shared `node_modules` is older than the lockfile (wrangler 4.170.0, vitest plugin 1.10.2), so after the rebase the checks ran in a clone under `/tmp/spectral-plane/T-0257/` after `npm ci --ignore-scripts`: wrangler 4.176.0, on Node 22 (CI uses 26).

| Check | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | pass |
| `npx vitest run` (workers, view and smoke), the full run | 2484 of 2484 |
| `bash scripts/deploy-guard.test.sh` | 689 passed, 0 failed |
| `scripts/deploy-guard`, `scripts/shadowing.test.sh`, `shellcheck` on both guard files | pass |
| `log-guard` browser test | 1 of 1 |
| `wrangler deploy --dry-run` of the API (4.176.0) | accepted; lists `env.AI` |
| `scripts/work-check lint` | pass |

## Fix round 1

For the independent review of `17139ac` (verdict: fail). No model, Workers AI, Browser Run or Cloudflare call.

1. **Blocking: the link guard cut addresses.** In the person's words a name with no scheme is now read a whole word at a time: every dotted label and a port, with any ending of two letters or more (or punycode), and nothing counts that is only part of a longer name or run of characters (`a.com_b`, `foo-www.example.com`, `sam@example.com` out of `sam@example.com.au`). In the model's text, a name followed by a path takes any ending too. **An apostrophe inside an address is part of it, on purpose**; only punctuation at the end is taken off. So `https://good.com's` in the words allows neither `https://good.com/` nor anything else a model would write. Each row of the review has a test in both directions.
2. **Code fence.** Taken off with string steps; a test sends 20,000 spaces, fenced whole and unfinished.
3. **Reported figure.** Never recorded above the reservation; the row's outcome is then `over` (no new column; `0031`'s comment names it). Tested with 500 and 1e300 against 69.
4. **A cleaned text** is cleaned again until nothing changes, so `https:<https://bad.com>//evil.com` leaves no `https://evil.com`.
5. **The person's date** (contract amendment by the executive): `makeTemplateData` takes an optional `localDate`, used for the prompt and the date guard only if it is the UTC date or a day either side (`personsDay`, in the core). Caps stay per UTC day.

### Known limits, not changed

- A bare name such as `evil.com` in a text stays as plain text; no template makes it a link. So do other unlinked forms the review named (`//evil.com`, `javascript:…`, an address broken by a zero-width space).
- In the words, a name run together with other text is not read (for example straight after Chinese or Japanese characters, or after `site:`), so a link the person wrote that way is dropped. It errs on the side of dropping.
- A calendar event or trip already under way is refused: only its start date is judged.
- Old rows of `model_calls` are never removed, and the call has no time limit of ours.

### Checks

In a clone after `npm ci --ignore-scripts` (lockfile versions), on Node 22.

| Check | Result |
| --- | --- |
| `build:app`, `check`, `lint:react`, `scripts/deploy-guard` | pass |
| `vitest --project workers` / `view` / `smoke` | 1928 / 517 / 55, all pass |
| `rollback.test` alone | 10 of 10 |
| `deploy-guard.test.sh` | 689 passed, 0 failed |

The `log-guard` browser test and the dry run were not run again: no config, binding or logging changed.
