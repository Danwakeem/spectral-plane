---
task: T-0268
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 9d54ad91d3327bacfff73747059b66a8f1345dfe
verdict: pass
---

# T-0268 verification

No blocking finding.

## Criteria

1. **The tests pass and fail against the mutations: pass.** Table below.
2. **The guard and what a line can carry: pass.** The existing record rules in `log-guard.ts` are unchanged; the new class is added beside them and
   builds the line from checked values. Tried with a throwaway test: 12 bodies (not JSON, bare values, string, object, fractional, negative and
   huge codes, 100,000 errors, `__proto__` keys, a token-like string in every field) with 11 statuses, through all six operations and the DNS
   read. Every failed call wrote exactly one line, and every line was the fixed words, a status and at most five integers.
3. **The checks: pass.** The only edited existing test line is an import; no assertion changed.

## Behaviour

- **Words.** The client reports a kind; the capability picks the words. 401 and 403 give the new ones, the rest the old. They are said only after
  the record was found right and the line was logged, so they hold (but see suggestions 1 and 2).
- **A live domain is not taken down.** With 401, 403 and 500 on every operation but remove, a live domain stayed `live`, served and holding its
  place through a press and both crons. `recordWasFound` changes a row only if it is `failed` with a record problem, or after a refused create,
  which is sent only for a row with no Cloudflare id. A takeover followed by a refused `get` stays `issuing`, and the cron makes it live.
- **The deviation (a refused create keeps its place) is right.** The place is reserved before the call, and freeing it without a definite "not
  there" would be a new way to free one, which the contract forbids. A later Check looks the name up, retries once five minutes have
  passed, and takes no second place. If the person does nothing, the cron frees the place once `find` answers "not there"; while `find` is
  refused too, the place stays held. Then connect, live and remove worked as before, ending with no place held and no hostname left.
- **The card** reads the screen again after a refused check, so the new reason replaces the old one (by reading `domain-card.tsx`).
- **Docs.** The README section and the manual's step 6 match the code (but see suggestion 4).

## Adversarial checks

Not applicable (`risk: standard`); what was tried is above.

## Runs (scratch clone of the reviewed commit, `npm ci`)

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check` | exit 0 each |
| `npx vitest run --project workers` | 2054 passed, exit 0 |
| `npx vitest run --project view` | 517 passed, exit 0 |
| `npx vitest run --project smoke` | 55 passed, exit 0 |
| `scripts/deploy-guard`, `bash scripts/deploy-guard.test.sh` | exit 0; 723 passed, exit 0 |
| `scripts/work-check lint` (worktree) | exit 0 |

Mutations, each alone, over `workers/api/test/domains.test.ts` (84 tests):

| Mutation | Failed |
| --- | --- |
| No Cloudflare log line for an answered call | 4 |
| Old words for a refusal (first of the two places) | 5 |
| Stale reason kept | 6 |
| `recordWasFound` does nothing | 7 |
| No DNS log line | 1 |
| `recordWasFound` always writes `failed` | 3 |

## Blocking issues

None.

## Suggestions

1. **Check again on a live domain while the token is refused** says "custom domains are not set up correctly on our side yet" beside a Live badge
   and a working address. Before, it said nothing. For a live row, keep silent or use other words.
2. **Any 403 reads as our set-up.** If Cloudflare also answers 403 for a name it will not take (not known here), the words would blame the
   set-up. The logged code would tell the two apart.
3. **After a refused create, a second press within five minutes** shows "The certificate is being issued" when `find` works, though nothing was
   made. The worker reported this; it corrects itself through the cron.
4. **Stale sentences.** `infra/MANUAL.md` ("has not seen a live answer", under "Shapes D4 must check") and the header of
   `workers/api/src/domains.ts` ("have not been seen live") no longer agree with the manual's new State line.
5. **A narrow race.** `recordWasFound` reads the row and then writes. If another press makes the domain live between the two, it is set back to
   `failed`, and a further press repairs it. Putting the condition in the `UPDATE` would close it. By reading, not reproduced.

## Not checked

Cloudflare, a real resolver, production logs, and the browser tests (not run, as instructed).
