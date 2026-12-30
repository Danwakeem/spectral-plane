# T-0287 result

By the executive. Two sentences in `workers/api/README.md` (the exit codes line and "After exit `3` of `take-down`") now say what `scripts/agent-artifact` prints: run `show`; use the latest number if the page is down and the take-down is yours; take it down again only if it is not down; a page that is already down is refused. No code changed. `scripts/work-check lint` passes.
