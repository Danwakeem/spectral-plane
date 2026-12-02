#!/usr/bin/env bash
# T-0004 matrix runner, fixed design (R-0002 §8): exactly 3 runs per language, run one at a time.
# Slot order is fixed: b1 go, rust, typescript; b2 rust, typescript, go; b3 typescript, go, rust.
# Per slot (non-rate-limited rows only): a valid row ends the slot; an invalid row is rerun once;
# a second invalid row is final (recorded invalid). Rate limit or quota signal: stop with exit 75
# (results/STOP); rerunning matrix.sh later resumes at the first unfinished slot.
# Usage: experiments/T-0004/matrix.sh [--model M]     Then: experiments/T-0004/score.sh
set -u
HERE=$(cd "$(dirname "$0")" && pwd -P)
MODEL=claude-agent/sonnet
[ "${1:-}" = --model ] && MODEL=$2
RESULTS="$HERE/results/results.jsonl"
SLOTS="b1.go b1.rust b1.typescript b2.rust b2.typescript b2.go b3.typescript b3.go b3.rust"
attempts() { # attempts SLOT -> "valid" | number of invalid non-rate-limited attempts
  [ -f "$RESULTS" ] || { echo 0; return; }
  jq -rR --arg s "$1" 'fromjson? | objects | select(.slot == $s and (.rate_limited | not)) | .valid' "$RESULTS" \
    | awk 'BEGIN {n = 0; v = 0} $1 == "true" && n < 2 {v = 1} $1 == "false" && !v {n++} END {print (v ? "valid" : n)}'
}
for slot in $SLOTS; do
  while :; do
    state=$(attempts "$slot")
    case $state in
      valid) echo "$slot: done (valid)"; break ;;
      2) echo "$slot: done (invalid twice; recorded invalid)"; break ;;
    esac
    echo "$slot: run (previous invalid attempts: $state)"
    bash "$HERE/run.sh" "${slot#*.}" --model "$MODEL" --slot "$slot" >/dev/null
    rc=$?
    [ $rc -eq 75 ] && { echo "rate limit or quota signal at $slot; stopped (see results/STOP)" >&2; exit 75; }
    [ $rc -ne 0 ] && { echo "harness error ($rc) at $slot; stopped" >&2; exit $rc; }
  done
done
echo "matrix complete; run experiments/T-0004/score.sh"
