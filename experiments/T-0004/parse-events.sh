#!/usr/bin/env bash
# Summarize an `opencode run --format json` event stream (one JSON object per line).
# Usage: parse-events.sh EVENTS.jsonl  -> one JSON object on stdout.
# Re-runnable on stored events so metrics can be recomputed without re-running an agent (AP-017).
set -eu
EV=${1:?usage: parse-events.sh EVENTS.jsonl}
# Ignore any non-JSON lines defensively.
grep '^{' "$EV" | jq -s '
  def n: . // 0;
  [ .[] | select(.type == "step_finish") ] as $steps
  | [ .[] | select(.type == "tool_use") ] as $tools
  | {
      steps: ($steps | length),
      tokens: {
        input:       ([$steps[].part.tokens.input      | n] | add // 0),
        output:      ([$steps[].part.tokens.output     | n] | add // 0),
        reasoning:   ([$steps[].part.tokens.reasoning  | n] | add // 0),
        cache_read:  ([$steps[].part.tokens.cache.read  | n] | add // 0),
        cache_write: ([$steps[].part.tokens.cache.write | n] | add // 0)
      },
      reported_cost: ([$steps[].part.cost | n] | add // 0),
      tool_calls: ($tools | length),
      tool_counts: ($tools | group_by(.part.tool) | map({key: (.[0].part.tool // "unknown"), value: length}) | from_entries),
      tool_errors: ([$tools[] | select(.part.state.status == "error")] | length),
      question_attempts: ([$tools[] | select(.part.tool == "question")] | length),
      permission_denials: ([$tools[] | select((.part.state.error // "" | tostring | test("permission|denied"; "i")))] | length),
      error_events: ([ .[] | select(.type == "error") ] | length),
      finish_reasons: ([$steps[].part.reason // empty] | group_by(.) | map({key: .[0], value: length}) | from_entries),
      session_id: ([ .[] | .sessionID // .part.sessionID // empty ] | first)
    }
  | .tokens.total = (.tokens.input + .tokens.output + .tokens.reasoning + .tokens.cache_read + .tokens.cache_write)
'
