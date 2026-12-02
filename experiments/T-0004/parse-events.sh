#!/usr/bin/env bash
# Summarize an `opencode run --format json` event stream (one JSON object per line).
# Usage: parse-events.sh EVENTS.jsonl [STDERR.log]  -> one JSON object on stdout.
#
# Each line is parsed on its own, so a truncated or partial line never loses the token counts of
# complete events. Rate-limit or quota signals are detected in three places: parsed error
# events, the raw text of lines that do not parse (e.g. a truncated error event), and stderr.
# Tool output inside complete, well-formed events is NOT scanned, so an agent writing "429" in
# its own code cannot stop the matrix.
set -eu
EV=${1:?usage: parse-events.sh EVENTS.jsonl [STDERR.log]}
ERR=${2:-/dev/null}
RL='429|rate.?limit|usage.?limit|quota|overloaded|too many requests'

# Lines that are not complete JSON objects.
MALFORMED=$(jq -cR 'fromjson? | objects | 1' "$EV" 2>/dev/null | wc -l | tr -d ' ')
TOTAL=$(grep -c . "$EV" 2>/dev/null || true)
MALFORMED=$(( ${TOTAL:-0} - ${MALFORMED:-0} ))
RL_RAW=$(jq -rR 'select([fromjson? | objects] | length == 0)' "$EV" 2>/dev/null | grep -Eic "$RL" || true)
RL_STDERR=$(grep -Eic "$RL" "$ERR" 2>/dev/null || true)

jq -cR 'fromjson? | objects' "$EV" 2>/dev/null | jq -s \
  --arg rl "$RL" --argjson malformed "$MALFORMED" \
  --argjson rl_raw "${RL_RAW:-0}" --argjson rl_stderr "${RL_STDERR:-0}" '
  def n: . // 0;
  [ .[] | select(.type == "step_finish") ] as $steps
  | [ .[] | select(.type == "tool_use") ] as $tools
  | ([ .[] | select(.type == "error" or .type == "session.error") | tostring | select(test($rl; "i")) ] | length) as $rl_events
  | {
      steps: ($steps | length),
      tokens: {
        input:       ([$steps[].part.tokens.input       | n] | add // 0),
        output:      ([$steps[].part.tokens.output      | n] | add // 0),
        reasoning:   ([$steps[].part.tokens.reasoning   | n] | add // 0),
        cache_read:  ([$steps[].part.tokens.cache.read  | n] | add // 0),
        cache_write: ([$steps[].part.tokens.cache.write | n] | add // 0)
      },
      tool_calls: ($tools | length),
      tool_counts: ($tools | group_by(.part.tool) | map({key: (.[0].part.tool // "unknown"), value: length}) | from_entries),
      tool_errors: ([$tools[] | select(.part.state.status == "error")] | length),
      question_attempts: ([$tools[] | select(.part.tool == "question")] | length),
      error_events: ([ .[] | select(.type == "error" or .type == "session.error") ] | length),
      malformed_lines: $malformed,
      rate_limit_signals: {events: $rl_events, raw_lines: $rl_raw, stderr: $rl_stderr},
      rate_limited: (($rl_events + $rl_raw + $rl_stderr) > 0),
      session_id: ([ .[] | .sessionID // .part.sessionID // empty ] | first)
    }
  | .tokens.total = (.tokens.input + .tokens.output + .tokens.reasoning + .tokens.cache_read + .tokens.cache_write)
'
