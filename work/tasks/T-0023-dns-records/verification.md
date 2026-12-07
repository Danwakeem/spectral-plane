---
task: T-0023
reviewer: reviewer
verdict: pass-with-notes
---

# Round 2: pass with notes

Head `c0c8860`. Scope: the round 1 blocker, the changes since `b5921eb`, and regressions from them. The reviewer ran on Claude Opus because the usual OpenAI reviewer hit its usage limit.

**In short:** the blocker is fixed and I found no regression. Acceptance criterion 5 stays open until after the merge, which still waits for the executive. All plans and listings below are synthetic.

## Criteria

1. **Pass.** `TMPDIR=/tmp scripts/ci-local` on `c0c8860` ended `ci-local: PASS` (step 3, bash 3.x, N/A). Both `work-check` runs on the PR are green.
2. **Pass.** With my own fixtures and the committed rules, the three creates pass with only the `AAAA` live. Scope item 3's other cases are unchanged since round 1, and the suite still covers them.
3. **Pass.** All four round 1 gaps are closed (below).
4. **Pass.** `result.md` and `MANUAL.md` also cover a deleted record now.
5. **Open** until after the merge.

Scope item 5 (the exact follow-up edit), which failed in round 1: **pass**.

## Adversarial checks

**1. Blocker: fixed.** I applied the documented edit with fake IDs in scratch copies, for none and for each of the 7 non-empty subsets of the records. All 8 gave the same result:

```
infra-guard: ok | infra-gate: r0a ok | infra-gate.test: 731 passed, 0 failed | infra-guard.test: 138 passed, 0 failed
```

With all three recorded, `infra-drift-github.test.sh` (the only other suite that mentions `infra`), `tofu fmt -check` and `tofu validate` also pass. Guard fixtures now reset the DNS entries to `pending` themselves, and the committed files are still checked as they are at the end. No test in these suites depends on the live inventory's pending state.

**2. The `AAAA` rule: correct.**
- It fails closed: without the row, the first create run and the recovery run are both rejected. The suite also covers an empty answer through R0b, other names, other types, and no-ops.
- A listing like today's passes, and so does `SPECK.page.`.
- It should not reject the first real run by mistake. It needs only a row the executive's API read found on 2026-12-06, and it ignores content and the proxy flag. What remains is that CI's token has never listed the zone; if its answer lacked the row, nothing would be applied.

**3. Test gaps: closed.** All four missed defects are now caught: several trailing dots, unknown `data`, values skipped on a no-op, and CNAME/NS anywhere in the zone. Of five new defects in the `AAAA` rule, four are caught. The fifth is suggestion 1.

**4. Recovering a deleted record: the logic is right.** The author is also right that my round 1 suggestion (make it `pending` again) does not work, because the gate reads the stored state. With the gate's rules:

| Situation | Result |
| --- | --- |
| As documented: state deleted, new ID recorded, five imports | passes in adopt mode; the next run is all no-op |
| State not deleted | rejected, `[state]` |
| The hand-made record differs from `dns.tf` | rejected, `[rule3]` and `[rule7]` |
| An entry is still `pending`, so the plan creates it | rejected, `[rule7]` |
| The old ID is still recorded and the plan creates the record | rejected, `[rule6]` and `[rule7]` |
| A record not imported, or a replacement | rejected, `[rule7]`; `[rule1]` |
| Another record's ID recorded by mistake | rejected, `[rule5]` |

- **Nothing is destroyed:** deleting the state object removes only OpenTofu's record of the resources, and all five have an `import` block by then. Adopt mode allows only no-op imports, so that run writes state and nothing else.
- **CI cannot duplicate a record:** adopt mode rejects every create. The only create is the one made by hand (suggestion 2).
- Not tried for real, as `MANUAL.md` says.

**5. Approval wording: matches.** `scripts/infra-gate:18` and `infra/MANUAL.md:49` agree with FDN-022 as the contract quotes it. They add "within approved scope, recorded in the task contract", which is narrower than the quote. I did not check the Notion record.

## Alignment

The changes stay within the review findings. R-0004 describes the new rule. No governance files changed.

## Blocking issues

None.

## Suggestions

1. **One untested branch of the `AAAA` rule.** If a zone missing from the listing counted as fine, no test would fail. Creates are still rejected by rule 6, and R0b always lists the zone, so it is not reachable today. A no-op case with `.dns = {}` would cover it.
2. **Recovery step 1:** tell the person to confirm that the record is really gone (name and type) before creating it by hand. The gate does not look for duplicates of records that are already recorded.

---

# Round 1: fail (on `b5921eb`)

Round 1, head `b5921eb`, against `origin/main` `10ab099`. The reviewer ran on Claude Opus because the usual OpenAI reviewer hit its usage limit.

**In short:** I found no way to create, change or delete any record other than these three, and no collision the gate misses in a complete listing. One blocking issue: the documented follow-up edit makes `infra-guard.test.sh` fail, so the follow-up PR would go red while infra runs are rejected by design. The fix is one line in a test.

## Criteria

1. **Checks pass: pass.** `TMPDIR=/tmp scripts/ci-local` on `b5921eb` ended `ci-local: PASS` (step 3, bash 3.x, N/A), including `tofu fmt -check`, `init -backend=false` and `validate`. In a scratch copy: `infra-gate.test: 704 passed, 0 failed`, `infra-guard.test: 138 passed, 0 failed`, `infra-guard: ok`. Both `work-check` runs on the PR are green.
2. **Synthetic plans: pass.** With my own fixtures (not the author's) and the **committed** gate and inventory, the three creates with both Workers no-op pass in change mode. Every case of scope item 3 is rejected (below).
3. **Planted defects: pass, with gaps.** 20 of my 27 were caught. Of the 7 others, 3 do not change behaviour and 4 are real test gaps (suggestion 2). Each new rule has at least one test that fails when it is broken. The author's script for the 28 mutations is not committed, so I could not rerun it.
4. **Result covers the real run and partial failure: pass.** The paths described are right (below).
5. **After merge: open.** Not checkable yet.

**Scope item 5 (document the exact follow-up edit): fail.** See blocking issue 1.

## Adversarial checks

### Only these three records
122 plan and inventory cases on the committed gate, 0 unexpected results:
- The apex `AAAA` under its own address, as create, update, delete, no-op, forget, replace and read: all rejected (`[rule2]`).
- An approved import ID that is really the `AAAA`'s, shown as a no-op import: rejected (`[rule5] before.type differs`).
- An indexed address, a module address, a second (deposed) change at `spf`, a record missing from the plan, and an empty state (adopt mode): all rejected.
- For each record: wrong, wrongly typed (`"0"`, `false`, `"1"`, `true`), missing or unknown values, and other spellings of name, type and zone: all rejected.
- `comment`, `tags`, `settings` and `private_routing` are not pinned in the gate; plans that set them pass. `infra-guard` does not allow them in `dns.tf`, and they do not change what these records answer.

### Listing validation (T-0021's last fix)
I read the code and ran 486 listing files through `infra-gate plan`:
- **Look-alikes:** every Unicode character whose NFKC case-folded or lower-case form is a letter used in our names or types (461 characters, including the long s and the Kelvin sign), substituted into the name and, where it applies, the type: all rejected.
- **Malformed:** relative, empty, escaped, padded and foreign names, two trailing dots, lower-case types, control characters, raw NUL bytes, invalid UTF-8, truncated or repeated documents, missing or extra keys, wrong types, and repeated or missing Workers: all rejected.
- **Collisions** with upper case, a trailing dot, or a CNAME or NS at the name: rejected. Unrelated rows (`www` CNAME, wildcard TXT, apex CAA) pass.
- **Real shape** (one `AAAA` at `speck.page`, both Workers, and unrelated Workers): passes.
- **The one surprise:** an empty zone (`[]`) passes (suggestion 1).

I also ran 21 cases through `r0b` with a stubbed `curl`. The real shape passes. A collision on page 2 is found. Missing, empty or repeated pages, a changing or missing `total_count`, `success: false` and non-JSON answers are rejected, and no listing is written. An answer that understates `total_count` cannot be detected.

The ASCII check comes first in both matchers, and names are folded the same way in the schema and in rule 6. I found no bypass.

### The additions beyond the contract
- **Pinned values: correct, and needed for criterion 2.** Identity covers only zone, name and type.
- **CNAME/NS collisions: correct.** They only add rejections.
- **Narrower P2: correct.** An update passes only towards the approved content.
- R-0004 revision 5 describes all three, and matches the code.

### Provider 5.29.0 (source at tag v5.29.0)
- **Null MX:** the provider's acceptance test `TestAccCloudflareRecord_MXNull` uses exactly `content = "."` and `priority = 0` (at a subdomain, with `ttl = 300`). I read this test; I did not run it.
- **TXT quoting:** `cloudflare-go` documents that TXT content "must consist of quoted character strings", and Cloudflare's docs say quotes are added if missing. Writing the quotes is therefore the right form.
- **Plan shape:** `priority` and `data` are optional and not computed, so they are null for TXT, as the gate expects. `content`, `ttl` and `proxied` are set, so they are known.
- **Drift:** `ModifyPlan` compares non-CNAME content exactly and keeps `modified_on`, empty `tags` and default `settings` from state. I expect no drift if the API echoes the values. The API docs say `priority` "may still be returned" for other types; if it is returned for TXT, each run would show an `["update"]`. Only the real run can settle this, and `result.md` and `MANUAL.md` say to look for it.

### Partial failure
For all 7 non-empty subsets of the three records:
- Created and in state, inventory still `pending`: rejected with `[state]`.
- Then recorded: those are no-op, the rest are created. Passes.
- Created but not in state: rejected with `[rule6]`; once recorded, imported as a no-op while the rest are created. Passes.

The provider's `Create` saves state only after a successful, parsed answer, so a lost answer leads to the "not in state" path, which is documented. Nothing needs deleting.

### The follow-up edit, with fake IDs
I followed `MANUAL.md` steps 1 to 4 literally in a scratch copy, first for `spf` only and then for all three. `infra-guard`, `infra-gate r0a`, `infra-gate.test.sh` (704 passed), `tofu fmt -check` and `tofu validate` pass both times. `infra-guard.test.sh` fails both times (blocking issue 1).

### Planted defects that no test caught
| Defect | Effect |
| --- | --- |
| Case-insensitive match after the ASCII check; no ASCII check on types and zone IDs; `!= null and` in the address approval | None: behaviour is the same |
| Listing schema accepts several trailing dots | `speck.page..` would no longer collide |
| An unknown `data` is accepted | Not reachable: `data` is not computed, and the guard does not allow it |
| Values not checked on a no-op | None today; the comment says "whatever the action" |
| A CNAME or NS anywhere in the zone counts as a collision | Rejects too much (fails closed) |

## Alignment

The work serves the objective and stays within scope. It follows FDN-018 to FDN-020 and FDN-022 (one zone), decision 8 (the Custom Domain's record is untouched) and AP-025 (nothing was provisioned). No governance files changed.

The contract's list of blocking findings does not name the follow-up. I treat it as blocking because scope item 5 asks for the exact edit, and that edit fails its own step 4.

## Blocking issues

1. **The documented follow-up breaks `infra-guard.test.sh`.** After steps 1 to 3 of `infra/MANUAL.md` ("Record the IDs after the first apply"), step 4 fails:

   ```
   FAIL: another zone: output lacks 'zone_id is not an approved zone'
       infra/inventory.json: infra-gate: REJECT: [schema] cloudflare_dns_record.spf: import_id must be <account or zone id>/<state_id>
   infra-guard.test: 137 passed, 1 failed
   ```

   - **Cause:** `scripts/infra-guard.test.sh:278` changes only `identity.zone_id` of the committed `spf` entry. Once that entry has an `import_id`, the schema check rejects it first, with another message.
   - **Why the suite misses it:** the `follow_up` rehearsal runs the guard on the edited files, but not the test suite itself.
   - **Effect:** `ci-local`, and so `work-check`, would fail on the follow-up PR, and on a partial recovery that records `spf`. Every infra run is rejected until that PR merges.
   - **A fix that works:** have the test also reset the entry to `pending`, for example `|= {pending: true, identity: (.identity | .zone_id = "1111…")}`. In scratch copies this gave 138 passed both before and after the follow-up edit.

## Suggestions

1. **Require a known row in the DNS listing.** An empty but successful answer passes R0b and the gate, although the zone is known to hold the `AAAA`. For Workers the gate already requires the known ones, because otherwise "'absent' means nothing". Requiring recorded DNS records, or the apex `AAAA` while creates are pending, would do the same here.
2. **Close the four test gaps** in the table above. The trailing-dots case matters most: add `speck.page..` to the rejected listing names.
3. **Document a record deleted in the dashboard.** `MANUAL.md` says the next run "would put the value back". That holds for edits. A deleted record is not recreated: the gate rejects the create because the entry is not `pending`. The way back (make it `pending` again, and remove its approved import and `import` block) is not written down.
4. **Update who approves.** `scripts/infra-gate:18` and `infra/MANUAL.md:49` still say that adding an approved ID needs the founder's approval. The contract cites FDN-022, under which the executive may approve our own targets, and the follow-up relies on that.
