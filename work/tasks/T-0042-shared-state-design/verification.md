---
task: T-0042
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 5b502c524f109f735728bc58f5f49a4ed83a2a68
verdict: pass-with-notes
---

## Criteria

**Round 2.** This round re-checks only round 1's blocking issue, in the lines that `git diff f69b18a 5b502c5` changed. That diff touches `docs/research/R-0007-shared-state-design.md` (revision 2) and `result.md`. `scripts/work-check lint` gives "39 task(s) ok". The round-1 evidence below still holds, because the lines it rests on did not change, except where marked **[re-checked]**.

1. **What a person does and sees, step by step, with capabilities → met** (round 1). §3 tables the four capabilities; §3.1 has 7 inbox steps and §3.2 has 8 wish-list steps, each naming the capability it calls.
2. **Every founder decision in one section, with options, a recommendation and a reply → met.**
   - **[re-checked]** Decisions 9 and 10 are rewritten. Each now separates "What has happened [V: the executive, 2026-12-11]" from what is still open:
     - Decision 9: a separate `agent:claude-cloud` key or keep sharing one. Replies: `D9: separate key` / `D9: keep shared`.
     - Decision 10: may the handoff's ID be in the repository. Replies: `D10: fine` / `D10: keep the ID out of the repository`.
   - Each has a recommendation and a reply.
   - Nothing undecided is stated as decided in the changed lines. "Until T-0043 is live, a cloud session should open no page…" is worded as a recommendation and proposed as a governance line in `result.md`.
   - The founder has since decided D2 and D3. The report still lists them as open, which is correct for when it was written.
3. **Isolation: which R-0003 §1.5 guarantee changes, what a hostile page gains, and how the three boundaries hold → met. [re-checked: publish keys]**
   - The page-channel evidence is unchanged from round 1 (§5.1–§5.3; author's experiment reproduced).
   - **Publish keys** are now covered in three places:
     - §5.4 adds "In a cloud session, the key can be used without being stolen… T-0043 closes it in the API. Tasks H and S2 don't start before T-0043 is live".
     - §5.4 then adds "After T-0043, G1 holds again in a cloud session for web pages. It doesn't cover other code in the session".
     - The bullet "A change made with a key is recorded with that key's label, never as `guest`".
4. **Cost arithmetic from cited public pricing, with retrieval dates → met** (round 1).
   - Every §8 row recomputes.
   - **[re-checked]** The new misuse line is correct: 5,000,000 ÷ 105 = 47,619 requests, and 105 ÷ 5 = 21, "about 20 times".
   - The cited Cloudflare sources: not checked, host not reachable.
5. **Which Notion moves can start before shared-state code, and what each still lacks → met.**
   - **[re-checked]** §10.2 now records that the handoff has moved (2026-12-11).
   - Its "What it still lacks" cell now names T-0043, task H, the ID in the resume commands, and a key of its own if decision 9 says so.

## Adversarial checks

**Round 2: the round-1 blocking issue only.**

- **Decision 9 says plainly what a saved network secret protects and what it doesn't.**
  - Protected: "the key's value. No session, agent or command can read it, print it or copy it elsewhere".
  - Not protected: "the key's use… anything in a session that can send a request acts with the key: any agent or subagent, any command, any script a dependency runs, and **any web page opened in a browser inside the session**".
  - It links this to R-0003 G1 ("In a cloud session, they now do"), and it says what remains after T-0043: "Agents, commands and scripts in the session still can; that is what the key is for".
  - The interim rule is: "Until T-0043 is live: a cloud session should open no page in a browser except on speck.page".
- **§0 says it in the summary.** A new paragraph, "A new risk that is not about state", says the saved key is added to every request, that a web page in a session browser can act with it, that T-0043 closes it, and gives the interim rule.
- **§5.4** carries the same, as quoted under criterion 3.
- **The dependencies are stated.**
  - §11: "The order is T-0043, then H, and S1 → S2 → S3… **H and S2 depend on it.**"
  - Task H: "**Depends on T-0043.**"
  - Task S2: "**Depends on S1 and on T-0043.**"
  - S1 is allowed alongside, which is sound: S1 adds keyed `set_state`, but it is flagged off and only reaches pages in the same way existing keyed calls already do.
  - `result.md` repeats the dependencies.
- **Compared with the T-0043 contract** (`/home/user/spectral-plane/.worktrees/T-0043/work/tasks/T-0043-no-key-from-browsers/contract.md`):
  - **The rule is worded differently.** The contract treats a request carrying `Origin` **or `Sec-Fetch-Site`** as keyless on `/v1/*` and `/mcp`. R-0007 (decision 9, §11) words it as `Origin` **or a body that isn't `Content-Type: application/json`**.
  - **One claim is wrong under the contract's rule.** Decision 9 says "A page can still cause keyed `GET` requests, for example with an image tag; they change nothing… [I]". Under the contract's rule, such requests carry `Sec-Fetch-Site` and are treated as keyless.
  - Task H's "sends `Content-Type: application/json` and no `Origin`" still passes the contract's rule: `curl` sends no `Sec-Fetch-*`.
  - Following the report would not leave the boundary open, because the contract is what gets built. So these are suggestions, not blockers.
- **Not re-run:** browser probes. The text change needs none, and the round-1 evidence is quoted and attributed in R-0007 §13, which says it was "Taken from others, in revision 2".

**Round 1 (unchanged, summary):**

- The author's experiment was reproduced.
- Redirects from `/s/` drop the CSP path check: same-origin requests arrive, and their answers can't be read. R-0007 §4.2 now says "`/s/` never redirects".
- `/s%2F…` passes CSP and reaches the server raw. §4.2 now matches the raw path, with S2 tests.
- Under the `/s/` policy, JSON preflights and credentialed requests fail.
- No other route gains CORS.
- The take-down check is unflagged and in the same statement as the read or write.
- Writes are bounded at about 2.4 MB a page.
- In this session, the keyed request from a no-cors page was answered 400 rather than 401, which is what raised the blocking issue.

## Alignment

- Round 1's alignment notes still hold: AP-009, AP-014, AP-003, AP-017, AP-020, AP-025, FDN-030 and FDN-027 are respected, and no governance file is modified.
- **[re-checked]** The report is now up to date with the executive's facts:
  - the `agent:claude-code` key is saved (decision 9);
  - the handoff has moved and its link is kept out of the repository (decision 10, §10);
  - Q2 is answered;
  - §10.1 correction 2 (the `env -i` `curl`) still stands, and task H handles it.
- The new governance lines are proposals in `result.md`. They cover the decision 3 rule before S3, the interim browser rule in `/team-resume`, and `infra/MANUAL.md`. They are not applied.

## Blocking issues

None. Round 1's blocking issue is resolved. Decision 9, §0 and §5.4 now state plainly what the saved key protects and what it doesn't, and who in a session can act with it. Tasks H and S2 depend on T-0043, which closes the issue in the API.

## Suggestions

- Reword T-0043's rule in decision 9 and §11 to match its contract: `Origin` **or `Sec-Fetch-Site`** makes a request keyless. Alternatively, just name T-0043 and drop the restatement.
- Correct decision 9's "a page can still cause keyed `GET` requests, for example with an image tag". Under T-0043's rule those requests carry `Sec-Fetch-Site` and are keyless.
- Still open from round 1: the `25 billion rows` and `10 million requests` figures in §8's 100× paragraph could cite their page directly.
