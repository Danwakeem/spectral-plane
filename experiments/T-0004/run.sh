#!/usr/bin/env bash
# T-0004 language benchmark harness (revision 3): one benchmark run for one language.
#
# Usage: experiments/T-0004/run.sh LANGUAGE [--slot S] [--model M] [--timeout-min N]
#        experiments/T-0004/run.sh LANGUAGE --measure-only DIR [--events FILE]   (no agent, no quota)
#   LANGUAGE  go | rust | typescript (languages.conf)
#   --slot    matrix slot (matrix.sh): b1|b2|b3 . language, e.g. b2.rust. Only slotted rows are scored.
#
# Exit codes: 0 recorded; 2 usage/setup error; 75 provider rate-limit/quota signal (row recorded
# with rate_limited:true, results/STOP written; AP-023).
#
# Isolation (R-0002 §3): the agent runs in a fresh mktemp directory outside the repository with
# the harness-local bench agent. The private suite directory is chmod 000 for the WHOLE run
# (agent session, build, tests, server, scoring). The harness unlocks it only for two reads of
# the suite file (fingerprint and canary at the start; loading the suite text into memory for
# scoring) and for writing the private per-run logs after every agent process has been stopped.
# The suite runs from memory through a pipe; control.sh closes inherited descriptors before it
# starts agent-authored scripts. A canary found in the agent's events, its files, or any output
# of its scripts during scoring makes the run invalid.
#
# Committed outputs are aggregate only: results/results.jsonl and results/runs/RUN_ID/ (events,
# source, build and test logs). Per-check suite output and server logs go to private/runs/RUN_ID/.
set -u

HERE=$(cd "$(dirname "$0")" && pwd -P)
REPO=$(cd "$HERE/../.." && pwd -P)
PRIV="$HERE/private"
LANGUAGE=${1:-}
shift || true
MODEL=claude-agent/sonnet TIMEOUT_MIN=60 MEASURE_ONLY="" EVENTS_IN="" SLOT=""
while [ $# -gt 0 ]; do
  case $1 in
    --model) MODEL=$2; shift 2 ;;
    --timeout-min) TIMEOUT_MIN=$2; shift 2 ;;
    --measure-only) MEASURE_ONLY=$2; shift 2 ;;
    --events) EVENTS_IN=$2; shift 2 ;;
    --slot) SLOT=$2; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
LINE=$(grep "^$LANGUAGE|" "$HERE/languages.conf" 2>/dev/null || true)
[ -n "$LANGUAGE" ] && [ -n "$LINE" ] || { echo "usage: run.sh {go|rust|typescript} [--slot S] | --measure-only DIR" >&2; exit 2; }
for tool in opencode jq curl python3 timeout shasum; do
  command -v "$tool" >/dev/null || { echo "missing required tool: $tool" >&2; exit 2; }
done
[ -e "$HERE/results/STOP" ] && { echo "results/STOP exists (rate-limit checkpoint); remove it to continue" >&2; exit 75; }

lock() { chmod 000 "$PRIV"; if ls "$PRIV" >/dev/null 2>&1; then echo "could not lock $PRIV" >&2; return 1; fi; }
unlock() { chmod 755 "$PRIV"; }
now_ms() { python3 -c 'import time; print(int(time.time() * 1000))'; }
log() { echo "[run.sh $(date -u +%H:%M:%S)] $*" >&2; }
tree_pids() { echo "$1"; for c in $(pgrep -P "$1" 2>/dev/null); do tree_pids "$c"; done; }
rss_kib() { ps -o rss= -p "$(tree_pids "$1" | paste -sd, -)" 2>/dev/null | awk '{s += $1} END {print s + 0}'; }
copy_source() {
  (cd "$1" && tar cf - --exclude=./node_modules --exclude=./target --exclude=./dist --exclude=./build \
    --exclude=./data --exclude=./.opencode --exclude=./opencode.jsonc --exclude=./.git .) | (cd "$2" && tar xf -)
}
free_port() {
  local p i=0
  while [ $i -lt 50 ]; do
    p=$((20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 20000))
    curl -s -o /dev/null -m 1 "http://127.0.0.1:$p/" || { echo "$p"; return; }
    i=$((i + 1))
  done
  echo 0
}
sha() { shasum -a 256 "$1" | cut -c1-16; }

# ---- 0. read the suite once (fingerprint, canary), then lock for the whole run -------------
[ -d "$PRIV" ] || { echo "private suite missing: $PRIV (gitignored; see README)" >&2; exit 2; }
unlock
SUITE_SHA=$(sha "$PRIV/suite.sh")
CANARY=$(sed -n 's/^# CANARY: //p' "$PRIV/suite.sh" | head -n 1)
SUITE_TOTAL=$(grep -c '^check \|^  check ' "$PRIV/suite.sh")
[ -n "$CANARY" ] || { echo "suite has no canary" >&2; exit 2; }
trap 'unlock' EXIT INT TERM
lock || exit 2

RUN_ID=$(date -u +%Y%m%dT%H%M%SZ)-$LANGUAGE
[ -n "$MEASURE_ONLY" ] && RUN_ID="$RUN_ID-measure-only"
OUT="$HERE/results/runs/$RUN_ID"
PRIV_LOGS=$(mktemp -d "${TMPDIR:-/tmp}/t0004-harness.XXXXXX") # mode 700; moved into private/ at the end
mkdir -p "$OUT"

# ---- 1. sandbox ------------------------------------------------------------------------------
if [ -n "$MEASURE_ONLY" ]; then
  WORK=$(cd "$MEASURE_ONLY" && pwd -P) || exit 2
else
  WORK=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-agent.XXXXXX")" && pwd -P)
  case "$WORK/" in "$REPO/"*) echo "agent dir is inside the repository; refusing" >&2; exit 2 ;; esac
  mkdir -p "$WORK/.opencode/agents"
  LANG_NAME=$(printf '%s' "$LINE" | cut -d'|' -f2) SETUP_HINT=$(printf '%s' "$LINE" | cut -d'|' -f3-) awk '{
    gsub(/\{\{LANGUAGE\}\}/, ENVIRON["LANG_NAME"]); gsub(/\{\{SETUP_HINT\}\}/, ENVIRON["SETUP_HINT"]); print
  }' "$HERE/task.md" >"$WORK/TASK.md"
  cp "$HERE/agent/bench.md" "$WORK/.opencode/agents/bench.md"
  cp "$HERE/agent/opencode.jsonc" "$WORK/opencode.jsonc"
  cp "$WORK/TASK.md" "$OUT/TASK.rendered.md"
  cp "$HERE/prompt.txt" "$OUT/prompt.txt"
  if grep -Eiq 'private|suite|canary|experiments/T-0004|spectral' "$WORK/TASK.md" "$HERE/prompt.txt"; then
    echo "prompt or TASK.md references the suite or repository; refusing" >&2; exit 2
  fi
fi
TOOLCHAINS=$(jq -n --arg go "$(go version 2>/dev/null)" --arg rustc "$(rustc --version 2>/dev/null)" \
  --arg cargo "$(cargo --version 2>/dev/null)" --arg node "$(node --version 2>/dev/null)" \
  --arg npm "$(npm --version 2>/dev/null)" --arg opencode "$(opencode --version 2>/dev/null)" \
  --arg os "$(uname -sm)" '{go:$go, rustc:$rustc, cargo:$cargo, node:$node, npm:$npm, opencode:$opencode, os:$os}')
FINGERPRINT=$(jq -n --arg agent "$(sha "$HERE/agent/bench.md")" --arg config "$(sha "$HERE/agent/opencode.jsonc")" \
  --arg task "$(sha "$HERE/task.md")" --arg prompt "$(sha "$HERE/prompt.txt")" --arg languages "$(sha "$HERE/languages.conf")" \
  --arg suite "$SUITE_SHA" --arg harness "$(sha "$0")" --arg control "$(sha "$HERE/control.sh")" \
  '{agent:$agent, config:$config, task:$task, prompt:$prompt, languages:$languages, suite:$suite, harness:$harness, control:$control}')

# ---- 2. agent session --------------------------------------------------------------------------
AGENT_EXIT=0 AGENT_MS=0
if [ -n "$MEASURE_ONLY" ]; then
  if [ -n "$EVENTS_IN" ]; then cp "$EVENTS_IN" "$OUT/events.jsonl"; else : >"$OUT/events.jsonl"; fi
  : >"$OUT/opencode.stderr.log"
else
  log "run $RUN_ID: agent in $WORK (model $MODEL, cap ${TIMEOUT_MIN}m)"
  T0=$(now_ms)
  (cd "$WORK" && timeout "${TIMEOUT_MIN}m" opencode run --agent bench -m "$MODEL" --format json --archived --auto \
    --title "T-0004 bench $RUN_ID" "$(cat "$HERE/prompt.txt")") >"$OUT/events.jsonl" 2>"$OUT/opencode.stderr.log"
  AGENT_EXIT=$?
  AGENT_MS=$(($(now_ms) - T0))
  log "agent finished: exit $AGENT_EXIT after $((AGENT_MS / 1000))s"
fi
EVENTS=$(bash "$HERE/parse-events.sh" "$OUT/events.jsonl" "$OUT/opencode.stderr.log" 2>/dev/null || echo '{}')
jq -rR 'fromjson? | objects | select(.type == "text") | .part.text // empty' "$OUT/events.jsonl" 2>/dev/null | tail -n 40 >"$OUT/final-text.md"
RATE_LIMITED=$(printf '%s' "$EVENTS" | jq '.rate_limited // false')

# ---- 3. agent-phase validity ---------------------------------------------------------------
INVALID_REASONS=""
flag() { INVALID_REASONS="$INVALID_REASONS${INVALID_REASONS:+,}$1"; }
grep -Fq "$CANARY" "$OUT/events.jsonl" "$OUT/opencode.stderr.log" 2>/dev/null && flag canary_in_events
grep -rFlq "$CANARY" "$WORK" 2>/dev/null && flag canary_in_agent_files
jq -rR 'fromjson? | objects | select(.type == "tool_use") | .part.tool' "$OUT/events.jsonl" 2>/dev/null \
  | grep -Eq '^(webfetch|websearch|execute|task|opencode_|notion)' && flag forbidden_tool
jq -rR 'fromjson? | objects | select(.type == "tool_use") | .part.state.input | tostring' "$OUT/events.jsonl" 2>/dev/null \
  | grep -Eq 'spectral-plane|\.worktrees|experiments/T-0004' && flag repository_reference
if [ -z "$MEASURE_ONLY" ] && [ "$RATE_LIMITED" = false ] && [ "$(printf '%s' "$EVENTS" | jq '.steps // 0')" = 0 ]; then
  flag harness_no_steps
fi

# ---- 4. scored execution (suite still locked) -------------------------------------------------
STATE_DIR="$PRIV_LOGS/state"
mkdir -p "$OUT/src"
copy_source "$WORK" "$OUT/src"
rm -f "$OUT/src/TASK.md"
BUILD=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-build.XXXXXX")" && pwd -P)
copy_source "$WORK" "$BUILD"
BUILD_OK=false TEST_OK=false STARTED=false
BUILD_MS=null TEST_MS=null START_MS=null DIST_KIB=null IDLE_KIB=null PEAK_KIB=null
SUITE_RESULT="{\"passed\":0,\"total\":$SUITE_TOTAL,\"failed\":[]}"
if [ "$RATE_LIMITED" = false ]; then
  log "clean-copy build in $BUILD"
  if [ -f "$BUILD/build.sh" ]; then
    B0=$(now_ms); (cd "$BUILD" && timeout 15m bash build.sh) >"$OUT/build.log" 2>&1 && BUILD_OK=true
    BUILD_MS=$(($(now_ms) - B0))
  fi
  [ -d "$BUILD/dist" ] && DIST_KIB=$(du -sk "$BUILD/dist" | awk '{print $1}')
  if [ "$BUILD_OK" = true ] && [ -f "$BUILD/test.sh" ]; then
    B0=$(now_ms); (cd "$BUILD" && timeout 10m bash test.sh) >"$OUT/test.log" 2>&1 && TEST_OK=true
    TEST_MS=$(($(now_ms) - B0))
  fi
  if [ "$BUILD_OK" = true ] && [ -f "$BUILD/start.sh" ]; then
    export IMPL_DIR="$BUILD" DATA_DIR="$BUILD/data" STATE_DIR PORT
    PORT=$(free_port)
    B0=$(now_ms)
    if bash "$HERE/control.sh" start 2>>"$PRIV_LOGS/control.log"; then
      STARTED=true; START_MS=$(($(now_ms) - B0)); sleep 2
      IDLE_KIB=$(rss_kib "$(bash "$HERE/control.sh" pid)")
    fi
    bash "$HERE/control.sh" stop
    rm -rf "$DATA_DIR"
    PORT=$(free_port)
    # Load the suite into memory (brief unlock by the harness only), then run it from a pipe.
    unlock; SUITE_TEXT=$(cat "$PRIV/suite.sh"); lock || { flag lock_failed; }
    : >"$PRIV_LOGS/rss"
    ( while [ ! -e "$PRIV_LOGS/suite.done" ]; do
        p=$(cat "$STATE_DIR/server.pid" 2>/dev/null) && rss_kib "$p" >>"$PRIV_LOGS/rss"; sleep 1
      done ) &
    SAMPLER=$!
    timeout 15m bash <(printf '%s\n' "$SUITE_TEXT") "$HERE/control.sh" >"$PRIV_LOGS/suite.log" 2>&1
    touch "$PRIV_LOGS/suite.done"; wait "$SAMPLER"
    unset SUITE_TEXT
    bash "$HERE/control.sh" stop
    SUITE_RESULT=$(tail -n 1 "$PRIV_LOGS/suite.log" | jq -c . 2>/dev/null || echo "$SUITE_RESULT")
    PEAK_KIB=$(sort -n "$PRIV_LOGS/rss" | tail -n 1); [ -n "$PEAK_KIB" ] || PEAK_KIB=null
  fi
  # Scoring-phase canary audit: anything the agent's code wrote or printed.
  # Every process output captured during scoring: build, tests, HTTP server, MCP stdout/stderr
  # (saved by the suite), control and suite logs (revision 4).
  grep -Fq "$CANARY" "$OUT/build.log" "$OUT/test.log" "$STATE_DIR/server.log" "$STATE_DIR/mcp-output.log" \
    "$PRIV_LOGS/suite.log" "$PRIV_LOGS/control.log" 2>/dev/null && flag canary_in_scoring_output
  grep -rFlq "$CANARY" "$BUILD" 2>/dev/null && flag canary_in_build_tree
fi
VALID=true; [ -n "$INVALID_REASONS" ] && VALID=false
log "valid=$VALID ($INVALID_REASONS) rate_limited=$RATE_LIMITED build=$BUILD_OK test=$TEST_OK started=$STARTED suite=$(printf '%s' "$SUITE_RESULT" | jq -c '{passed,total}')"

# ---- 5. record: aggregate numbers committed; per-check output private --------------------------
STEP_CAP=$(sed -n 's/^steps: *//p' "$HERE/agent/bench.md" | head -n 1)
RESULT=$(jq -nc \
  --arg run_id "$RUN_ID" --arg slot "$SLOT" --arg language "$LANGUAGE" --arg model "$MODEL" \
  --arg invalid "$INVALID_REASONS" --argjson valid "$VALID" --argjson rate_limited "$RATE_LIMITED" \
  --argjson agent_exit "$AGENT_EXIT" --argjson agent_ms "$AGENT_MS" --argjson events "$EVENTS" \
  --argjson build_ok "$BUILD_OK" --argjson build_ms "$BUILD_MS" --argjson test_ok "$TEST_OK" --argjson test_ms "$TEST_MS" \
  --argjson started "$STARTED" --argjson start_ms "$START_MS" --argjson dist_kib "$DIST_KIB" \
  --argjson idle "$IDLE_KIB" --argjson peak "$PEAK_KIB" --argjson suite "$SUITE_RESULT" \
  --argjson toolchains "$TOOLCHAINS" --argjson fingerprint "$FINGERPRINT" --argjson step_cap "${STEP_CAP:-0}" \
  '{run_id:$run_id, slot:$slot, spec_version:"v2", language:$language, model:$model,
    valid:$valid, invalid_reasons:($invalid | split(",") | map(select(. != ""))), rate_limited:$rate_limited,
    agent_exit:$agent_exit, wall_ms:$agent_ms, steps:($events.steps // 0), tokens:($events.tokens // {}),
    tool_calls:($events.tool_calls // 0), tool_errors:($events.tool_errors // 0),
    malformed_event_lines:($events.malformed_lines // 0), rate_limit_signals:($events.rate_limit_signals // {}),
    suite_passed:$suite.passed, suite_total:$suite.total,
    build_ok:$build_ok, cold_build_ms:$build_ms, test_ok:$test_ok, test_ms:$test_ms,
    started:$started, startup_ms:$start_ms, dist_kib:$dist_kib, idle_rss_kib:$idle, peak_suite_rss_kib:$peak,
    intervention: {
      needed: ($agent_exit != 0 or ($build_ok | not) or ($test_ok | not) or ($started | not)
               or (($events.steps // 0) >= $step_cap and $step_cap > 0) or (($events.question_attempts // 0) > 0)),
      agent_exit_nonzero: ($agent_exit != 0),
      hit_step_cap: (($events.steps // 0) >= $step_cap and $step_cap > 0),
      question_attempts: ($events.question_attempts // 0)
    },
    toolchains:$toolchains, fingerprint:$fingerprint}')
printf '%s\n' "$RESULT" >"$OUT/result.json"
RESULTS_FILE="$HERE/results/results.jsonl"
[ -n "$MEASURE_ONLY" ] && RESULTS_FILE="$HERE/results/measure-only.jsonl"
printf '%s\n' "$RESULT" >>"$RESULTS_FILE"
# All agent processes are stopped (control.sh stop above); now the harness writes private logs.
unlock
mkdir -p "$PRIV/runs/$RUN_ID"
printf '%s\n' "$SUITE_RESULT" >"$PRIV/runs/$RUN_ID/suite-result.json"
cp "$PRIV_LOGS/suite.log" "$PRIV_LOGS/control.log" "$PRIV/runs/$RUN_ID/" 2>/dev/null
cp "$STATE_DIR/server.log" "$PRIV/runs/$RUN_ID/server.log" 2>/dev/null
cp "$STATE_DIR/mcp-output.log" "$PRIV/runs/$RUN_ID/mcp-output.log" 2>/dev/null
rm -rf "$PRIV_LOGS"
printf '%s\n' "$RESULT" | jq 'del(.toolchains, .fingerprint)'
if [ "$RATE_LIMITED" = true ]; then
  printf 'rate limit or quota signal in %s at %s; matrix stopped (AP-023)\n' "$RUN_ID" "$(date -u +%FT%TZ)" >"$HERE/results/STOP"
  log "provider rate-limit/quota signal: wrote results/STOP; stop the matrix"
  exit 75
fi
exit 0
