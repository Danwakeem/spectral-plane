---
task: T-0076
author: architect
---

## Summary

The report is `docs/research/R-0013-default-look.md` (about 175 lines). It informs founder decisions and decides nothing. A local, free experiment is in `experiments/T-0076/`. No product code, `infra/`, script or governance file changed. No cloud resource was created, changed or read.

- **Recommended path:** serve one small stylesheet under `/_sdk/` on the artifact origin, at an address that never changes, and tell agents in about 500 characters to link it when the person named no style. The same words go in the MCP server's `instructions` (it sends none today) and in `publish_artifact`'s description. No new tool now (R-0013 §3).
- **Smallest first step:** build task 1: the file at `/_sdk/@speck/look@0.1.0/look.css` with a plain placeholder look, its entry in `sdk-files.ts`, the two strings, and the checks. It needs no examples (§10).
- **The viewer's policy needs no change.** `style-src` and `font-src` already allow files under `/_sdk/`. What changes is the list of files served there. A page cannot load images from anywhere else, which limits what a look can copy from an example (§1).
- **Viewer styling (way 4) is ruled out**, by the viewer's own rule "never inject anything into an artifact" and by reading a page "exactly as published". Ways 1 to 3 are compared with their failure modes (§2).
- **Published pages do not change.** No page today can link the look, and the viewer's bytes and headers stay as they are. Later looks get new addresses; a released address serves the same bytes for ever, held by a manifest test and the smoke (§5).
- **Who decides "no style":** the agent, from the person's request. The server never reads the HTML to decide (§4).
- **Four founder decisions (L1 to L4)**, eight questions for the examples, and four build tasks, two of them now (§10, §11).

Confidence: high for what the policy allows and for the stylesheet working under it (read in the code at `95b4b2d`, and run in Chrome with the same headers). Medium for the per-view cost (the cache behaviour of a sandboxed page is inferred). Low, until measured, for how reliably each agent follows the words: check C in §8 exists to measure it.

## Acceptance criteria

1. **Four approaches compared with failure modes; one path and its smallest first step** → R-0013 §2 (table), §3 (recommendation, the exact words, the first step).
2. **What the policy allows, what must change, published pages do not change** → §1 and §5.
3. **Questions for the examples and the check, concrete enough to run** → §11 ("What I need from the examples"), §8 (checks A, B, C with the four prompts and the pass rule); `experiments/T-0076/` already runs most of check A.
4. **Build tasks ordered with acceptance; lint passes; nothing else changes** → §10; see "How to verify".

## How to verify

```sh
scripts/work-check lint
git diff --stat origin/main...HEAD   # R-0013, experiments/T-0076/, this file, and the contract
node experiments/T-0076/check.mjs    # sizes, contrast in light and dark; exits 0
node experiments/T-0076/browser.mjs  # 28 checks in Chrome under the viewer's policy; needs npm ci and a Chrome
# spot-check citations:
sed -n '10,26p' workers/view/src/header-constants.ts   # the policy
cat workers/view/assets/_headers                        # the /_sdk/ headers
sed -n '57,62p' workers/api/src/mcp.ts                  # McpServer options: no instructions
grep -n 'rm -rf\|find \. -type f' scripts/vendor-sdk    # the list is rebuilt from the package alone
sed -n '590,596p' scripts/deploy-guard                  # .css and .woff2 allowed under _sdk/
```

What ran here on 2026-12-13: `check.mjs` exit 0; `browser.mjs` exit 0 with 28 of 28 checks, in Chrome 158 (`experiments/T-0076/results.txt`). I looked at the light desktop and dark phone screenshots; they are not committed.

## Limitations and follow-ups

- **I need the HTML of the three published pages** ("The Department of Unnecessary Ghosts", "Intergalactic Department of Unnecessary Decisions", "Sir Quacksworth, Senior Rubber Duck Engineer"). `speck.page` is not reachable from this session and I did not guess. They would show how much styling agents write today, which is the "before" of check C. The design does not depend on them.
- **These could not be read:** `modelcontextprotocol.io` and `ui-sdk.dev` do not resolve in this session. So what ChatGPT and Cursor do with a server's `instructions`, and any length limit on it, is unverified. What I have is the SDK's own type definition (read) and what the client I ran in does (observed). The words go in the tool description too, so the design holds either way.
- **The experiment is a stand-in:** a local server sending the viewer's policy, not the two Workers. Build task 1's browser test settles it in the real stack.
- **Inferred, not verified:** that a sandboxed page fetches the stylesheet again on each visit (one more Worker request per view, $0 at our size); browser support for `light-dark()` and cascade layers outside Chrome 158.
- The placeholder look in the experiment is mine and is not a proposal for the final look.
- Tool steps used: about 30 of 70.

## Proposals

- `AGENTS.md`, code map, the `workers/view/src/index.ts` row: when build task 1 merges, say that `/_sdk/` holds the UI SDK **and the default look**, and that a released file there never changes. I did not change the file.
- Harness: a design task about what agents read needs `modelcontextprotocol.io` allowed in the session's network settings (R-0011 asked for the same).
