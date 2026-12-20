---
task: T-0203
author: executive
---

## Summary
A proposal for the founder to merge: one row of the code map in `AGENTS.md` now says picture shrinking is on, which is what the code has done since T-0132.

## What changed
- `AGENTS.md`: the `workers/api/src/images.ts` row. Before: "Pictures. `IMAGE_SHRINK` is off; turning it on uses Cloudflare Images and needs the founder's go-ahead." After: pictures are made small with Cloudflare Images (`IMAGE_SHRINK` is on since T-0132, on the Images Free allowance; past it a picture is stored as sent, with no charge), and activating the paid Images plan needs a founder decision.

## Checks run
- `scripts/work-check lint`: passes.

## Not checked
- Nothing else; no code changed.
