---
id: T-0251
title: "In-app agent B2: the empty Durable Object class, alone"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-012, AP-017, AP-025]
risk: boundary
---

# T-0251: in-app agent B2 — the empty Durable Object class, alone

## Objective

R-0028 (§3 "What it needs from us", and the build table) says the in-app agent's chats live in a Durable Object (FDN-111), and that **a deploy that adds the class cannot be rolled back across**. Our deploy rolls back when the smoke fails. So the class ships first, **alone and empty**, in a deploy that changes nothing else: if anything else were wrong in the same deploy, the rollback would fail.

Build exactly that: one SQLite-backed Durable Object class on `spectral-api`, its binding and its migration, that nothing calls. The founder approved the resource (FDN-111); Durable Objects on Workers Free with the SQLite backend cost $0 (R-0028 §3, sources S27, S28).

## Scope

1. A class (name it for what it will hold, e.g. `AgentChat`) in `workers/api/src/`, exported from the Worker's entry, extending `DurableObject` from `cloudflare:workers`, with **no behaviour**: no `fetch` handler that does anything but answer 404, no storage use, no alarm, no WebSocket. It must not import the `agents` package or need `nodejs_compat` (that is B3a).
2. `workers/api/wrangler.jsonc`: the `durable_objects` binding and a `migrations` entry with `new_sqlite_classes` (the SQLite backend is the only one on Workers Free; a `new_classes` entry would be the paid key-value backend and must be impossible to merge). Use `migrations`, not the newer `exports` form, unless you verify the pinned wrangler version supports it and it is the documented recommendation; say which you chose and why, from Cloudflare's documentation read today.
3. `scripts/deploy-guard` (+ its `.test.sh`, main path and the refusals): the API Worker may declare exactly this one Durable Object binding and class, SQLite-backed, and no other; the viewer Worker none. A config with `new_classes`, a second class, a `script_name` pointing at another Worker, or a deleted/renamed-class migration is refused.
4. **Nothing reaches it.** No route, capability, HTTP or MCP adapter, `/_api/` case or view RPC refers to the binding. Add one test in the workers project that the binding exists in workerd and that no request path of the Worker instantiates the object (for example: the suite's ordinary requests leave the namespace with no object; or a static check that the binding's name appears only in the class file, the env type and the config). Choose the cheaper honest check and say what it does and does not prove.
5. The test setup (`vitest` workers project config) declares the binding so tests still run; no test calls the object.
6. `infra/MANUAL.md`: a short "Durable Objects" section: what exists, that it is $0 on Workers Free with SQLite (limits from R-0028 §3), that the cap must be judged again on any plan change, and **the rollback rule**: a deploy cannot be rolled back to a version from before the class was added; what the founder would see and do if the smoke of this deploy fails (fix forward; the executive is told). `workers/api/README.md`: one paragraph.
7. In `result.md`: what the deploy of this change does step by step in `deploy.yml` (read it): which step creates the namespace, whether the deploy token's permissions are known to allow it (R-0028 marks this not verified: say what is and is not known and what failure would look like), and exactly what happens if the smoke fails after the class is live (does our rollback step fail loudly, and in what state is production left). If the rollback step would leave production broken or silently half-rolled-back, **stop and report** before finishing: that is a finding the executive must take to the founder.

Out of scope: any behaviour, the `ai` binding, `nodejs_compat`, the `agents` package, tables, the chat screen, a change to `deploy.yml` (propose it in the result if item 7 shows one is needed), `infra/*.tf` (OpenTofu ignores Worker settings).

## Acceptance criteria

1. `npx wrangler deploy --dry-run` (or the project's existing bundle check; **never a real deploy**) accepts the config, and the bundle exports the class.
2. `scripts/deploy-guard` passes on the repository and refuses each config named in scope 3; its test script passes.
3. The workers, view and smoke projects and `npm run check` pass with no existing assertion changed. `npm run test:browser` suites that bundle with the real config (`log-guard`) pass.
4. Nothing in the Worker's request paths refers to the binding (scope 4's check).
5. The diff contains nothing but: the class file, the export, the env type, `wrangler.jsonc`, the test config and one test, `deploy-guard` and its test, the two docs, and the task folder.
6. `result.md` answers scope 7 from the files and Cloudflare's documentation, each statement marked verified (with the source) or not verified.

## Threat model

- **Charges (AP-025).** The key-value backend is billed; only `new_sqlite_classes` may ever be declared, and the guard enforces it. Nothing calls the object, so it uses no requests, duration or storage.
- **Rollback.** The one deploy that cannot be rolled back across must change nothing else that could fail the smoke. Keep the diff to the list in criterion 5.
- **The three boundaries.** Untouched: no request path changes. The object must not be reachable from the public viewer or any unauthenticated path, now or by default later (no `fetch` passthrough).

## Budget / stopping condition

Stop and report if the class needs `nodejs_compat` or any other flag, if wrangler's dry run rejects the config, if tests cannot run with the binding declared, or on the finding in scope 7.

Review rounds: 2
