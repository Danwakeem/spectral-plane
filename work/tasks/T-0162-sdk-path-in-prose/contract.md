---
id: T-0162
title: Publishing accepts a page whose prose only mentions an SDK path
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Found by using the product (2026-12-17, DIS-030): `publish_artifact` and `revise_artifact` refuse html whose visible text merely names the SDK directory (`/_sdk/…`, `_sdk/…`) or the package `@ui-sdk/web` in a sentence. Two agents copying engineering notes hit it and had to hide invisible breaks inside the words. The check (`sdkRefusal` in `packages/core/src/sdk.ts`, called from `htmlBytesOf` in `packages/core/src/capabilities.ts`) reads the whole document as text and cannot tell a reference a browser would load from prose.

AP-009: validation stays in the core. AP-017: test what matters.

## Scope
- First write down in `result.md`, from the code, its tests and `workers/view/README.md`, what the check protects (what would go wrong if it were absent, given that the viewer serves only listed `/_sdk/` files under a fixed security policy). The change must keep that.
- Then make the check apply to places a browser loads or resolves an address from (attributes that take a URL, `<script>` and `<style>` contents, `srcset`, `<meta http-equiv=refresh>`, inline `style`, and anything else you find the current tests rely on), and not to text a person reads (text nodes outside script and style). Everything the check refuses today in a loading position must still be refused, in every encoded form its tests cover.
- No HTML parser dependency unless one is already in the core; if this cannot be done soundly without one, stop and report with the options.
- Update `workers/api/README.md` where it describes the refusal, and the refusal message if it now misleads.
- Out: the viewer Worker and its policy, the look's files, the list of served SDK files, any new capability.

## Threat model
1. **A page loads an SDK file the viewer does not serve, or a version it should not.** Every reference in a position a browser loads from is still refused exactly as today, in every encoded form the current tests cover.
2. **A reference is hidden so the check reads it as prose but a browser loads it** (entities, odd casing, comments, `<noscript>`, `<template>`, `<textarea>`/`<title>` raw text, unclosed tags, SVG and MathML attributes, `srcdoc`). When the check cannot tell, it refuses: an unsure case is treated as a loading position.
3. **The check grows a parser that disagrees with browsers.** Keep the separation small and conservative; say in `result.md` which constructs are treated as text and why each is safe.
4. **The viewer's own rules are weakened.** Nothing in `workers/view` or its header set changes; the viewer still serves only listed files.

## Acceptance criteria
1. A page whose paragraphs say, for example, "served under /_sdk/" and "the @ui-sdk/web package" publishes and revises, over MCP and `/v1`, with no workaround. One workers test shows it.
2. Every existing test of the check passes unchanged, apart from cases that assert a refusal for plain visible text: list each of those in `result.md` with why it is safe to accept now.
3. A reference in a loading position (a script `src`, a stylesheet `href`, an `import` inside a script, `url()` in a style) to an unsupported version or file is still refused; tests show at least those four.
4. `npx tsc --noEmit -p .`, `npx vitest run --project workers` for the files you touched, and `scripts/work-check lint` pass.

## Budget / stopping condition
About 60 tool steps. Stop and report if keeping what the check protects needs the check to read prose after all, or if the separation needs a new dependency.
Review rounds: 1
