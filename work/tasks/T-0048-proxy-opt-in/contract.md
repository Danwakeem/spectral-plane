---
id: T-0048
title: Let the artifact scripts use a session's proxy when asked to
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
`scripts/agent-artifact` works in a Claude Code cloud session, including its wait. Today it runs `curl` with an empty environment so that nothing can send the publish key through a proxy; a cloud session reaches the internet only through its proxy, which also supplies the key, so the script fails there (`curl exit 6`). The founder chose an explicit opt-in on 2026-12-11 ("proxy: A").

## Scope
- One opt-in, off by default: when the environment variable `SPECTRAL_AGENT_PROXY` is exactly `session`, the script hands `curl` the session's `HTTPS_PROXY` (or `https_proxy`) and `CURL_CA_BUNDLE`, and nothing else from the environment. Any other value, or none, keeps today's behaviour exactly. A value other than `session` or empty is refused with one clear line before anything is sent.
- Apply it wherever these scripts scrub `curl`'s environment the same way: `scripts/agent-artifact`, and `scripts/agent-publish` if it does the same (read it; share the code through `scripts/agent-key.lib` if that is where it belongs, AP-003). Not `scripts/agent-flags` (it talks to PostHog, which a cloud session reaches through a connector).
- With the opt-in on, a proxy address that carries a user name or password is never printed, in any message.
- The key file: a cloud session has no key; the proxy replaces the header. Do not change key loading. Document in `workers/api/README.md` (next to the command's key paragraph) what a cloud session does: set `SPECTRAL_AGENT_PROXY=session` in the environment's variables and create a placeholder key file of 64 zeros with mode 600, and why that is safe (the placeholder opens nothing; the session's proxy supplies the real key to this one host).
- Tests in the scripts' own suites, main path only: off by default (the stub `curl` sees no proxy variable, as now); on (it sees exactly the two, with the session's values); a bad value is refused and nothing is sent; with the opt-in on the existing leak check still passes.
- Run the suites before you report: `PATH=/usr/bin:/bin bash scripts/NAME.test.sh </dev/null` (the session wraps `rm`, which breaks the suites' sandbox). If you cannot run one, say so in the first line of your result.
- Out: the API, the viewer, `scripts/smoke`, `.claude/**`, the environment's settings (the executive proposes those).

## Acceptance criteria
1. Without the variable, `curl`'s environment is what it is today, and every existing test passes unchanged.
2. With `SPECTRAL_AGENT_PROXY=session`, `curl` receives the session's proxy address and CA bundle and no other inherited variable; the request still carries the key only on stdin.
3. Any other non-empty value fails with one clear line and sends nothing.
4. `shellcheck` is clean on the changed scripts and their suites pass.
5. After merge the executive runs `SPECTRAL_AGENT_PROXY=session scripts/agent-artifact state ID` in a cloud session with no wrapper and gets the page's state.

## Budget / stopping condition
About 40 tool steps. If the opt-in cannot be made without weakening the default, stop and report.
Review rounds: 1
