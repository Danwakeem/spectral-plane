---
task: T-0216
reviewer: founder
reviewed_head: ee229a84ae863aee07c27b77497da55c4a4c6ef5
verdict: pass
---

# T-0216 verification

The contract names the founder as reviewer because the change edits a governance file. The founder merged pull request #269 on GitHub on 2026-12-21 (GitHub records the merge as theirs; its squash commit on main is the reviewed_head above, and the pull request's head was 62e94e9). This file is written by the executive to record that verdict; no agent reviewed the wording.

What merged is the founder's decision FDN-095: a secret that is shown once (a new publish key, a new invite link) may be shown on a server-rendered page or in the React app, the standard way. T-0219 (#274) and T-0220 are built on it.

This record was added after other work had merged, so `reviewed_head` names the commit on main it was added to (`ee229a84ae863aee07c27b77497da55c4a4c6ef5`), as the review gate needs; the founder's merge of #269 is `b34931cef9b323708ddb6978b56ef0361d06b8a7`. `AGENTS.md` has not changed between the two.
