---
id: T-0024
title: Add scripts/agent-publish so agents can publish artifacts without seeing the key
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-009, AP-017, AP-025]
---

## Objective
An agent can publish an HTML file to Spectral Plane with one command and get back its `https://speck.page/a/<linkId>` link, without the publish key ever entering its context.

## Rationale
R-0003 Task D criterion 7 is "The dogfood artifact is published by an agent and viewed by the founder as a guest". Agents have no publish key today. The founder is asked to create one for agents and save it locally.

## Relevant decisions
- R-0003 decision 6: per-agent publish keys. The key's label (`agent:claude`) is recorded as `createdBy`.
- The API is `https://spectral-api.spectral-plane.workers.dev`, and `POST /v1/artifacts` takes `{"title","html"}` (`workers/api/README.md`). `viewUrl` is returned once and cannot be recovered.
- The harness denies agents access to `~/.config/spectral-plane/`; wrappers read keys internally. `scripts/agent-flags` is the pattern to follow (AP-003): the key never enters argv or the environment, goes to curl on stdin, and is redacted from all output.
- FDN-008: Bash 5, POSIX utilities, `git` and `jq`, plus `curl` as in `agent-flags`.
- AP-009: the API is the capability; this script is a thin client and does not duplicate its validation.

## Scope
1. `scripts/agent-publish --title TITLE FILE`: reads the key from `~/.config/spectral-plane/publish-key` (exactly 64 lowercase hex characters, with an optional trailing newline; refuse the file if group- or world-readable), publishes, and prints the artifact ID and link. API errors are shown as the API's code and message.
2. The host is a constant. Never follow redirects, never send the key anywhere else, and ignore the user's curl configuration. Check that the returned link is on `https://speck.page/a/`.
3. No automatic retry of a publish. If the outcome is unknown (timeout or broken response), say so, because an artifact may exist.
4. `scripts/agent-publish.test.sh` with a stubbed `curl`, run by `ci-local`, following the existing suites (LES-010: no helpers that shadow system commands).
5. Docs: `workers/api/README.md`, and `infra/MANUAL.md`'s publish-key section (the key file, and that `publish-key-hashes.json` in the same folder is the founder's local copy of the full `PUBLISH_KEY_HASHES` object, so one label can be changed without regenerating the others).
6. A small self-contained dogfood page at `work/tasks/T-0024-agent-publish/dogfood.html` that says what it is, uses at least one component from the self-hosted SDK by a root-relative `/_sdk/` path, and has something interactive. It must contain nothing private: the repository and the link are public.

## Non-goals
No reading, listing, revoking or updating of artifacts. No change to the API, the keys or governance files. Do not create or read a real key, and do not call the production publish endpoint: the executive runs the first real publish.

## Acceptance criteria
1. Tests show that the key never appears in argv, the environment, stdout or stderr, including on curl failure, on an API error that echoes it, and under `bash -x`.
2. Tests cover: a missing, malformed or too-permissive key file; a redirect; a link on another origin; a 4xx with the API's error shape; an invalid response; a timeout; and HTML with quotes, newlines and non-ASCII characters sent unchanged.
3. Planting a defect for each protection in criterion 1 makes a test fail.
4. The dogfood page passes the API's publish validation and renders with its SDK component working in the local browser tests or an equivalent local check.
5. `scripts/ci-local` passes, and CI is green.

## Dependencies
None to start. **Do not merge until the executive says so:** it is coordinating a publish-key rotation, during which nothing may deploy.

## Threat model
In scope: the key leaking through output, argv, environment, tracing, curl configuration, redirects or a changed host; and a duplicate publish caused by a silent retry. Out of scope: another process running as the same OS user.

## Reviewer definition of done
Try to make the script reveal a fake key or send it to another host, and plant defects. Blocking: any leak, any silent retry, or tests that don't fail on the defect.

## Budget / stopping condition
One PR, at most three review rounds (LES-007). Keep the script small: if it approaches the size of `agent-flags`, stop and say why.

## Changes
none
