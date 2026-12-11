#!/usr/bin/env bash
# T-0045 experiment: what does Claude Code do with what the toy MCP server sends while the agent is idle?
#
#   bash experiments/T-0045/run.sh task        modern era (2026-07-28): a tool call answered with an MCP task that
#                                              completes after 20 seconds, while the agent has ended its turn.
#                                              In a cloud session, the variables that mark the session as a cloud
#                                              session are unset for the child, so that it behaves as a terminal one.
#   bash experiments/T-0045/run.sh task-cloud  the same, with the environment left as it is.
#   bash experiments/T-0045/run.sh notify      legacy era (2025-11-25): five notifications sent 5 seconds after
#                                              the turn ended.
#
# It starts `claude` in non-interactive streaming mode with only the toy server, sends ONE user message, keeps
# the input open for a while without sending anything else, and stamps every output line with the time.
# A model turn that starts after the first `result` line, with no second user message, is a wake.
#
# Cost: one or two short model turns on the signed-in account (the small model). No network use by the server.
# Output goes under "$TMPDIR/spectral-plane/T-0045/run/".
set -euo pipefail

mode="${1:-task}"
here="$(cd "$(dirname "$0")" && pwd)"
out="${TMPDIR:-/tmp}/spectral-plane/T-0045/run"
mkdir -p "$out"
stamp="$(date -u +%H%M%S)"
toy_log="$out/$mode-$stamp.server.jsonl"
cli_log="$out/$mode-$stamp.claude.jsonl"

unset_vars=()
case "$mode" in
  task | task-cloud)
    era=modern; hold="${HOLD:-70}"
    if [ "$mode" = task ]; then
      unset_vars=(-u CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST -u CLAUDE_CODE_REMOTE -u CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE
        -u CLAUDE_CODE_ENTRYPOINT -u CLAUDE_CODE_CHILD_SESSION)
    fi
    prompt="Call the tool mcp__toy__wait_for_answer exactly once. Then reply with the single word WAITING and end your turn. Do not call any other tool and do not wait."
    ;;
  notify)
    era=legacy; hold="${HOLD:-40}"
    prompt="Call the tool mcp__toy__poke exactly once. Then reply with the single word IDLE and end your turn. Do not call any other tool."
    ;;
  *) echo "usage: run.sh task|task-cloud|notify" >&2; exit 2 ;;
esac

config="$(jq -n --arg server "$here/toy-server.mjs" --arg era "$era" --arg log "$toy_log" \
  '{mcpServers: {toy: {command: "node", args: [$server], env: {TOY_ERA: $era, TOY_LOG: $log}}}}')"
message="$(jq -cn --arg text "$prompt" '{type: "user", message: {role: "user", content: $text}}')"

# The documented conditions for a non-interactive session to get MCP tasks (code.claude.com/docs/en/mcp,
# "What a call needs to become an MCP task").
export CLAUDE_AUTO_BACKGROUND_TASKS=1

{ printf '%s\n' "$message"; sleep "$hold"; } |
  env "${unset_vars[@]}" claude -p --model haiku --input-format stream-json --output-format stream-json --verbose \
    --mcp-config "$config" --strict-mcp-config --allowedTools 'mcp__toy__wait_for_answer,mcp__toy__poke' |
  while IFS= read -r line; do
    printf '%s\t%s\n' "$(date -u +%H:%M:%S)" "$line"
  done >"$cli_log" || true

echo "server log: $toy_log"
echo "claude log: $cli_log"
echo "--- what the server received and sent (method or result kind) ---"
jq -r '[.t[11:19], .dir, (.message.method // (if .message.result then "result:" + (.message.result.status // .message.result.resultType // "ok") else (.message.error.message // "") end))] | @tsv' "$toy_log"
echo "--- what Claude Code printed (time, type, text or tool) ---"
while IFS=$'\t' read -r at line; do
  printf '%s\t%s\n' "$at" "$(jq -rc '[.type, (.subtype // ""), ((.message.content // []) | if type == "array" then map(.text // .name // (.content | tostring? // "")) | join(" | ") else tostring end)] | @tsv' <<<"$line" 2>/dev/null | cut -c1-300)"
done <"$cli_log"
