#!/usr/bin/env bash
# T-0004 matrix runner: 3 blocks x 3 languages, language order rotated per block so no language
# always runs first or last. Resumable: slots already in results/results.jsonl are skipped.
# Stops immediately on a provider rate-limit/quota signal (run.sh exit 75, results/STOP; AP-023)
# or on any harness error. Extension runs (R-0002 §8 rule 4) use slots b4.*, b5.* via --blocks.
# Usage: experiments/T-0004/matrix.sh [--model M] [--blocks "1 2 3"]
set -u
HERE=$(cd "$(dirname "$0")" && pwd -P)
MODEL=claude-agent/sonnet
BLOCKS="1 2 3"
while [ $# -gt 0 ]; do
  case $1 in
    --model) MODEL=$2; shift 2 ;;
    --blocks) BLOCKS=$2; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
order() { # rotate go rust typescript by block number
  case $(($1 % 3)) in
    1) echo "go rust typescript" ;;
    2) echo "rust typescript go" ;;
    0) echo "typescript go rust" ;;
  esac
}
for b in $BLOCKS; do
  for lang in $(order "$b"); do
    slot="b$b.$lang"
    if [ -f "$HERE/results/results.jsonl" ] && jq -e --arg s "$slot" 'select(.slot == $s and (.rate_limited | not))' \
      "$HERE/results/results.jsonl" >/dev/null 2>&1 && \
      [ -n "$(jq -c --arg s "$slot" 'select(.slot == $s and (.rate_limited | not))' "$HERE/results/results.jsonl")" ]; then
      echo "skip $slot (done)"; continue
    fi
    echo "run $slot"
    bash "$HERE/run.sh" "$lang" --model "$MODEL" --slot "$slot" >/dev/null
    rc=$?
    [ $rc -eq 75 ] && { echo "rate limit or quota signal at $slot; stopped (see results/STOP)" >&2; exit 75; }
    [ $rc -ne 0 ] && { echo "harness error ($rc) at $slot; stopped" >&2; exit $rc; }
  done
done
echo "matrix complete"
