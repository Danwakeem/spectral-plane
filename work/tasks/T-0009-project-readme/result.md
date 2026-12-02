---
task: T-0009
author: worker
---

## Summary
Published the founder-approved `README.md` and Prism Orbit banner (`docs/brand/prism-orbit.svg`), both committed byte for byte as handed off:

- `README.md`: SHA-256 `5ec4fc7603c77f134a74d579fedef98079b4cbe02cfd5e89075521ea7c29cdae`
- `docs/brand/prism-orbit.svg`: SHA-256 `b240378bb1e4de6ceec4f9383aa39444d062b28d4e2723d34441787dfdf50dc1`

Other files: this result and the contract's `status:` line.

## Acceptance criteria
1. Banner and status: the banner is line 1 of `README.md`. "First milestone: publish, view, revise" describes the planned loop; "Status" says the repo holds research, experiments and tooling, and that publishing is not an installable feature today.
2. Links and SVG: checked with a one-off Python script (not committed). Output:
   ```text
   link docs/brand/prism-orbit.svg OK
   link work/tasks/ OK
   link work/README.md OK
   link docs/research/ OK
   link experiments/ OK
   xml parsed; ids ['title', 'ring', 'word'] duplicates False
   ref title OK
   ref ring OK
   ref ring OK
   ref word OK
   ref word OK
   brand files ['prism-orbit.svg']
   failures 0
   ```
3. CI and merge: `scripts/ci-local` output is posted as a PR comment; required checks and the merge are recorded on the PR.

## How to verify
```sh
xmllint --noout docs/brand/prism-orbit.svg
grep -o '](\([^)]*\))' README.md          # each target exists in the repo
grep -oE '(href="#|labelledby=")[a-z]+' docs/brand/prism-orbit.svg   # ids: title, ring, word
ls -A docs/brand
shasum -a 256 README.md docs/brand/prism-orbit.svg
scripts/ci-local
```

## Limitations and follow-ups
- The SVG was validated structurally; its rendering was not re-reviewed by the worker (the founder approved the design).
- No external links are in the README, so none were checked.

## Proposals
none
