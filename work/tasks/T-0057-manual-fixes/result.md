# T-0057 result

Changed `infra/MANUAL.md`, section "Publish keys", only:

- **S5:** add-a-key step 6 now moves an existing `publish-key` to `publish-key.old` before writing the new key, says how to put it back if `whoami` fails, and step 11 of the migration lists `publish-key.old` among the files to delete at the end.
- **S2:** "The way back" now has "after step 9, before step 10" (paste the list back) and "after step 10" (revert K-3 first, then paste).
- **S3:** "Before you change any key", item 3, adds that it is not known whether an automatic rollback succeeds when a secret changed, and what to do if the rollback step fails.
- **S4:** `KEY_FOUNDER` is marked type Secret in migration step 6; "Replace a key that may have leaked" starts with the deploy check.
- Migration checklist step 2 is ticked (T-0056 merged as #96).

Evidence: `scripts/work-check lint` passes. The added shell line was run by the executive in a scratch `HOME` (output under "Round 2" below).

Not done: S1 (a trailing new line in a label can print an empty line in `agent-artifact whoami`) and S6 (API error messages printed without filtering control characters); both need script changes and tests, proposed for the K-3 task.

## Round 2

Round 1 failed on B1: a second run of the step 6 block moved the new key onto `publish-key.old` and lost the old one. The line now does nothing when `publish-key.old` exists, and the text says so. N2 taken ("wait ten seconds").

Run in a scratch `HOME`, old key `OLD`, new key `NEW`, block run twice; then in a second scratch `HOME` with no file at the start:

```
after run 1: NEW OLD
after run 2: NEW OLD
publish-key
```
