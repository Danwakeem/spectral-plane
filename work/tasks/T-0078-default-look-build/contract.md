---
id: T-0078
title: A default look that a page links in one line (R-0013 task 1, with the founder's chosen look)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-013, AP-014, AP-017]
risk: boundary
---

## Objective
An agent that publishes a page for a person who named no style links one line and the page comes out looking good. This is R-0013 §10 task 1: the stylesheet at a fixed address under `/_sdk/`, the publish check accepting it, and the words that tell agents about it. The founder has since chosen the look (2026-12-13/14), so there is no placeholder stage:

- **The look is shadcn/ui's** (https://ui.shadcn.com/, MIT): its default neutral theme, its variable names (`--background`, `--foreground`, `--card`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, `--radius` and the `-foreground` partners), thin borders, small rounded corners, restrained shadows, light and dark. We take the tokens and the styling, not the React components: the stylesheet styles plain HTML.
- **Type:** Inter for text, and a monospace of the Iosevka family for headings, labels and code (the founder liked the pairing on opencode.ai, whose "OpenMono" is a cut of Iosevka). Both self-hosted under `/_sdk/`; nothing loads from another host.
- **L4:** the words say "use it unless the person asked for a style", never a requirement (AP-013).

Read `docs/research/R-0013-default-look.md` §1, §3, §4, §6, §7 and §10, and **all of** `work/tasks/T-0076-default-look/verification.md` "Corrections" and suggestions (where the report and the review disagree, the review is right). Start from `experiments/T-0076/look.css` (the structure, the classless approach, the checks), `packages/core/src/sdk.ts` and `sdk-files.ts`, `scripts/vendor-sdk`, `workers/view/assets/` and `assets/_headers`, `workers/api/src/mcp.ts`, `scripts/smoke`, `scripts/deploy-guard`.

## Scope
- **The stylesheet** at `/_sdk/@speck/look@0.1.0/look.css`:
  - shadcn's neutral theme as CSS variables with shadcn's names, light and dark (follow `prefers-color-scheme`; also honour a `class="dark"` or `class="light"` on `<html>` so a page can pin one);
  - styles plain elements with no class names needed: headings, text, links, lists, `button` and the input types, `select`, `textarea`, `table`, `code`/`pre`, `blockquote`, `hr`, `details`, `figure`, `img`/inline SVG; cards as `article`/`section` inside `main` or a small documented attribute, as the experiment did; keep `data-look="grid"` and `data-look="wide"` and treat every documented hook as an API that later looks must keep (review suggestion 2);
  - in a cascade layer or with low specificity, so a page's own rule always wins;
  - the floors of R-0013 §6: contrast, visible focus, reduced motion, 360 pixels without sideways scroll, comfortable tap sizes;
  - loads nothing but the two fonts below, by relative `url()` inside the same `/_sdk/@speck/look@0.1.0/` directory.
- **Fonts**, in the same directory, as `woff2`: Inter (https://github.com/rsms/inter) and one Iosevka-family monospace (Iosevka itself, https://github.com/be5invis/Iosevka, unless another cut's licence is as clear and it looks closer; say what you chose and why). Before adding any file, **read each font's licence in its own repository and record the repository, release, file and licence text's address in the result**; both are expected to be the SIL Open Font License 1.1. Honour reserved font names if a licence has any. Serve each licence text beside its font. Subset to Latin to keep the total small (aim: under 150 KB for all font files; say the sizes); the subsetting may use a tool outside the repository as a one-off, with the exact commands recorded in the result so it can be repeated. `font-display: swap`, with a system fallback stack. If a licence cannot be confirmed, ship that role with a system font stack, and report it; do not guess.
- **Serving and the publish check:** the files in the served list (`sdk-files.ts` and the viewer's assets, however `/_sdk/` is fed today) with the existing `/_sdk/` headers and `Content-Type: text/css` / `font/woff2`; `scripts/vendor-sdk` keeps our own files when it rebuilds the list; `packages/core/src/sdk.ts` (`refused()` and `refusedOnceResolved()`) accepts the served `@speck/look` paths (review correction 1) while every existing refusal test still passes; a wrong look version or file is refused with an error that gives the right address. The address is written once in `packages/core` beside the SDK versions (AP-003). No new capability (AP-009).
- **The words** (R-0013 §3, about 500 characters, L4's strength): in the MCP server's `instructions` and in `publish_artifact`'s description, giving the one link line, saying when to use it (the person named no style) and that a revision keeps the look the page has. Both `/mcp` on the app host and the key-authenticated MCP endpoint answer the same way.
- **Frozen for ever:** a manifest test holding the hash of every file under `@speck/look@0.1.0/`, so a later change to a released look fails CI; the smoke compares production's bytes for `look.css` with the repository's.
- **Tests:** a browser test in the real two-Worker stack (not the experiment's stand-in): three fixture pages (an article, a table/comparison, a form) with only the link line, in light and dark, at 360 and 1,280 pixels, under the viewer's real headers: nothing blocked by the policy, fonts load, no sideways scroll, a page's own rule wins. Save screenshots of the three fixtures (light and dark, phone and desktop) under the task's scratch root and list their paths in the result for the founder. A contrast check on the tokens. `scripts/smoke`: fetch the look from production (status, `Content-Type: text/css`, the `/_sdk/` headers, the repository's bytes: review correction 2), publish a page with the link line, and confirm a wrong version is refused; one passing and one failing case in the smoke's tests.
- **Docs:** `workers/api/README.md` and `workers/view/README.md` (the link line, the hooks, the fonts and their licences, the rule that a released look never changes); an `/_sdk/@speck/look@0.1.0/` licence note for shadcn/ui's MIT terms where its values are reused.
- Out: `infra/`, governance files, `.github/` unless a new check must be wired (then say so and stop), any theme picker or per-account default, a `get_page_starter` tool, React or any framework, changing the viewer's content security policy or any existing route's headers, injecting anything into a page.

## Threat model
- What the public viewer serves is one of the three boundaries. The only new things served are static files at fixed paths under `/_sdk/@speck/look@0.1.0/`, under the existing `/_sdk/` lock-down. The policy and the header set of every existing route are unchanged (a test shows it).
- The publish check gets wider by exactly the served `@speck/look` files and nothing else: no other package name, no path traversal, no other version. The existing refusals hold.
- A published page never changes under its reader: no page can link the look before this task; after it, the address serves the same bytes for ever.
- The stylesheet and fonts contain no remote `url()`, no `@import`, no script.

## Acceptance criteria
1. A page published through `/mcp` whose only styling is the link line shows the shadcn-neutral look with Inter and the monospace, in Chromium under the viewer's real headers, light and dark, at 360 pixels with no sideways scroll; the browser test proves it and the screenshots exist.
2. A page linking a wrong look version or file is refused, and the error gives the right address; every existing `/_sdk/` refusal test passes unchanged.
3. `initialize` and `tools/list` from a connected agent both contain the address and the "unless the person asked for a style" words.
4. The header set of every existing route is unchanged; the existing smoke passes; the new smoke step passes against the local stack and fails in its failing case.
5. Each font's licence was read, is recorded with its source, and is served beside the font; total font bytes are stated.
6. After the merge and deploy (executive): the smoke fetches the look from production; check C of R-0013 with at least one agent that is not Claude Code is added to the result as proof.

## Budget / stopping condition
About 150 tool steps. Stop and report rather than widen: if the viewer's policy would have to change, if a font licence is unclear, or if `/_sdk/` is fed in a way that makes our own files hard to keep apart from the vendored package. Run only the tests for what you touched (`npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` if you touch what it guards).
Review rounds: 0
