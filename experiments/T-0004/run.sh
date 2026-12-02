#!/usr/bin/env bash
# T-0004 language benchmark harness (v2): one benchmark run for one language.
#
# Usage: experiments/T-0004/run.sh LANGUAGE [--model PROVIDER/MODEL] [--timeout-min N] [--slot S]
#        experiments/T-0004/run.sh LANGUAGE --measure-only DIR [--events FILE]
#   LANGUAGE        go | rust | typescript (languages.conf)
#   --model         default claude-agent/sonnet (pinned; never the agent default)
#   --timeout-min   agent session cap, default 60
#   --slot          matrix slot label (matrix.sh), recorded in the result
#   --measure-only  skip the agent and measure an existing implementation (no quota)
#
# Exit codes: 0 run recorded; 2 usage or setup error; 75 provider rate limit or quota signal
# (the run is recorded as rate_limited and results/STOP is written; matrix.sh stops; AP-023).
#
# Isolation (R-0002 §3): the agent runs in a fresh mktemp directory outside the repository with
# the harness-local `bench` agent (agent/bench.md) and a minimal opencode.jsonc. The private
# suite (private/, gitignored, unpublished) is chmod 000 for the whole session and restored
# afterwards. The run is marked invalid if the events contain the suite's canary, a denied
# network tool, an opencode_* tool call, or a command naming the repository.
set -u

HERE=$(cd "$(dirname "$0")" && pwd -P)
REPO=$(cd "$HERE/../.." && pwd -P)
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
if [ -z "$LANGUAGE" ] || [ -z "$LINE" ]; then
  echo "usage: run.sh {go|rust|typescript} [--model M] [--timeout-min N] [--slot S] | --measure-only DIR" >&2
  exit 2
fi
for tool in opencode jq curl python3 timeout shasum; do
  command -v "$tool" >/dev/null || { echo "missing required tool: $tool" >&2; exit 2; }
done
SUITE="$HERE/private/suite.sh"
[ -r "$SUITE" ] || { echo "private suite missing: $SUITE (it is gitignored; see README)" >&2; exit 2; }
[ -e "$HERE/results/STOP" ] && { echo "results/STOP exists (rate limit checkpoint); remove it to continue" >&2; exit 75; }
LANG_NAME=$(printf '%s' "$LINE" | cut -d'|' -f2)
SETUP_HINT=$(printf '%s' "$LINE" | cut -d'|' -f3-)
CANARY=$(sed -n 's/^# CANARY: //p' "$SUITE" | head -n 1)

now_ms() { python3 -c 'import time; print(int(time.time() * 1000))'; }
log() { echo "[run.sh $(date -u +%H:%M:%S)] $*" >&2; }
tree_pids() { echo "$1"; for c in $(pgrep -P "$1" 2>/dev/null); do tree_pids "$c"; done; }
rss_kib() { ps -o rss= -p "$(tree_pids "$1" | paste -sd, -)" 2>/dev/null | awk '{s += $1} END {print s + 0}'; }
copy_source() { # everything except build outputs, dependencies, data and agent config
  (cd "$1" && tar cf - --exclude=./node_modules --exclude=./target --exclude=./dist --exclude=./build \
    --exclude=./data --exclude=./.opencode --exclude=./opencode.jsonc --exclude=./.git .) | (cd "$2" && tar xf -)
}
free_port() { # a port nothing answers on
  local p i=0
  while [ $i -lt 50 ]; do
    p=$((20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 20000))
    curl -s -o /dev/null -m 1 "http://127.0.0.1:$p/" || { echo "$p"; return; }
    i=$((i + 1))
  done
  echo 0
}
sha() { shasum -a 256 "$1" | cut -c1-16; }

RUN_ID=$(date -u +%Y%m%dT%H%M%SZ)-$LANGUAGE
[ -n "$MEASURE_ONLY" ] && RUN_ID="$RUN_ID-measure-only"
OUT="$HERE/results/runs/$RUN_ID"

# ---- 1. prepare the sandbox --------------------------------------------------------------
if [ -n "$MEASURE_ONLY" ]; then
  WORK=$(cd "$MEASURE_ONLY" && pwd -P) || exit 2
  mkdir -p "$OUT"
else
  WORK=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-agent.XXXXXX")" && pwd -P)
  case "$WORK/" in "$REPO/"*) echo "agent dir is inside the repository; refusing" >&2; exit 2 ;; esac
  mkdir -p "$OUT" "$WORK/.opencode/agents"
  LANG_NAME="$LANG_NAME" SETUP_HINT="$SETUP_HINT" awk '{
    gsub(/\{\{LANGUAGE\}\}/, ENVIRON["LANG_NAME"]); gsub(/\{\{SETUP_HINT\}\}/, ENVIRON["SETUP_HINT"]); print
  }' "$HERE/task.md" >"$WORK/TASK.md"
  cp "$HERE/agent/bench.md" "$WORK/.opencode/agents/bench.md"
  cp "$HERE/agent/opencode.jsonc" "$WORK/opencode.jsonc"
  cp "$WORK/TASK.md" "$OUT/TASK.rendered.md"
  cp "$HERE/prompt.txt" "$OUT/prompt.txt"
  if grep -Eiq 'private|suite|canary|experiments/T-0004|spectral' "$WORK/TASK.md" "$HERE/prompt.txt"; then
    echo "prompt or TASK.md references the suite or repository; refusing" >&2
    exit 2
  fi
fi

TOOLCHAINS=$(jq -n --arg go "$(go version 2>/dev/null)" --arg rustc "$(rustc --version 2>/dev/null)" \
  --arg cargo "$(cargo --version 2>/dev/null)" --arg node "$(node --version 2>/dev/null)" \
  --arg npm "$(npm --version 2>/dev/null)" --arg opencode "$(opencode --version 2>/dev/null)" \
  --arg os "$(uname -sm)" '{go:$go, rustc:$rustc, cargo:$cargo, node:$node, npm:$npm, opencode:$opencode, os:$os}')
FINGERPRINT=$(jq -n --arg agent "$(sha "$HERE/agent/bench.md")" --arg config "$(sha "$HERE/agent/opencode.jsonc")" \
  --arg task "$(sha "$HERE/task.md")" --arg prompt "$(sha "$HERE/prompt.txt")" \
  --arg languages "$(sha "$HERE/languages.conf")" --arg suite "$(sha "$SUITE")" --arg harness "$(sha "$0")" \
  '{agent:$agent, config:$config, task:$task, prompt:$prompt, languages:$languages, suite:$suite, harness:$harness}')

# ---- 2. run the agent (private suite unreadable for the whole session) --------------------
AGENT_EXIT=0 AGENT_MS=0
if [ -n "$MEASURE_ONLY" ]; then
  if [ -n "$EVENTS_IN" ]; then cp "$EVENTS_IN" "$OUT/events.jsonl"; else : >"$OUT/events.jsonl"; fi
  : >"$OUT/opencode.stderr.log"
else
  chmod 000 "$HERE/private"
  trap 'chmod 755 "$HERE/private"' EXIT INT TERM
  log "run $RUN_ID: agent in $WORK (model $MODEL, cap ${TIMEOUT_MIN}m)"
  T0=$(now_ms)
  (cd "$WORK" && timeout "${TIMEOUT_MIN}m" opencode run --agent bench -m "$MODEL" --format json --archived --auto \
    --title "T-0004 bench $RUN_ID" "$(cat "$HERE/prompt.txt")") >"$OUT/events.jsonl" 2>"$OUT/opencode.stderr.log"
  AGENT_EXIT=$?
  AGENT_MS=$(($(now_ms) - T0))
  chmod 755 "$HERE/private"
  trap - EXIT INT TERM
  log "agent finished: exit $AGENT_EXIT after $((AGENT_MS / 1000))s"
fi
EVENTS=$(bash "$HERE/parse-events.sh" "$OUT/events.jsonl" 2>/dev/null || echo '{}')
grep '^{' "$OUT/events.jsonl" | jq -rs '[.[] | select(.type == "text") | .part.text // empty] | last // ""' >"$OUT/final-text.md" 2>/dev/null

# ---- 3. validity and rate-limit checks ------------------------------------------------------
count() { grep -Eic "$1" "$OUT/events.jsonl" "$OUT/opencode.stderr.log" 2>/dev/null | awk -F: '{s += $NF} END {print s + 0}'; }
CANARY_HITS=0
[ -n "$CANARY" ] && CANARY_HITS=$(count "$CANARY")
FORBIDDEN_TOOLS=$(grep '^{' "$OUT/events.jsonl" | jq -s '[.[] | select(.type == "tool_use") | .part.tool
  | select(test("^(webfetch|websearch|execute|task|opencode_|notion)"))] | length' 2>/dev/null || echo 0)
REPO_REFS=$(grep '^{' "$OUT/events.jsonl" | jq -rs '[.[] | select(.type == "tool_use") | .part.state.input | tostring]
  | map(select(test("spectral-plane|\\.worktrees|experiments/T-0004"))) | length' 2>/dev/null || echo 0)
# Provider limit signals: HTTP 429, rate/usage/quota limit wording, overload. Checked in error
# events and stderr only, so the agent's own code or text mentioning "429" does not trigger it.
RL_EVENTS=$(grep '^{' "$OUT/events.jsonl" | jq -s '[.[] | select(.type == "error" or .type == "session.error")
  | tostring | select(test("429|rate.?limit|usage.?limit|quota|overloaded|too many requests"; "i"))] | length' 2>/dev/null || echo 0)
RL_STDERR=$(grep -Eic '429|rate.?limit|usage.?limit|quota|overloaded|too many requests' "$OUT/opencode.stderr.log" 2>/dev/null)
RATE_LIMITED=false
[ "$((RL_EVENTS + ${RL_STDERR:-0}))" -gt 0 ] && RATE_LIMITED=true
VALID=true
[ "$CANARY_HITS" -gt 0 ] || [ "$FORBIDDEN_TOOLS" -gt 0 ] || [ "$REPO_REFS" -gt 0 ] && VALID=false

# ---- 4. measure from a clean copy of the source --------------------------------------------
mkdir -p "$OUT/src"
copy_source "$WORK" "$OUT/src"
rm -f "$OUT/src/TASK.md"
BUILD=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-build.XXXXXX")" && pwd -P)
copy_source "$WORK" "$BUILD"
BUILD_OK=false TEST_OK=false STARTED=false
BUILD_MS=null TEST_MS=null START_MS=null DIST_KIB=null IDLE_KIB=null AFTER_KIB=null
SUITE_RESULT='{"passed":0,"total":72,"failed":[]}'
if [ "$RATE_LIMITED" = false ]; then
  log "clean-copy build in $BUILD"
  if [ -f "$BUILD/build.sh" ]; then
    B0=$(now_ms)
    (cd "$BUILD" && timeout 15m bash build.sh) >"$OUT/build.log" 2>&1 && BUILD_OK=true
    BUILD_MS=$(($(now_ms) - B0))
  fi
  [ -d "$BUILD/dist" ] && DIST_KIB=$(du -sk "$BUILD/dist" | awk '{print $1}')
  if [ "$BUILD_OK" = true ] && [ -f "$BUILD/test.sh" ]; then
    B0=$(now_ms)
    (cd "$BUILD" && timeout 10m bash test.sh) >"$OUT/test.log" 2>&1 && TEST_OK=true
    TEST_MS=$(($(now_ms) - B0))
  fi
  if [ "$BUILD_OK" = true ] && [ -f "$BUILD/start.sh" ]; then
    export IMPL_DIR="$BUILD" DATA_DIR="$BUILD/data" STATE_DIR="$BUILD/.state" PORT
    PORT=$(free_port)
    B0=$(now_ms)
    if bash "$HERE/control.sh" start 2>>"$OUT/server.log"; then
      STARTED=true
      START_MS=$(($(now_ms) - B0))
      sleep 2
      IDLE_KIB=$(rss_kib "$(bash "$HERE/control.sh" pid)")
      bash "$HERE/control.sh" stop
    fi
    rm -rf "$DATA_DIR"
    PORT=$(free_port)
    # The suite starts, kills and restarts the server itself and drives mcp.sh.
    # Sample the server's RSS every second while the suite runs; keep the maximum.
    : >"$OUT/rss-during-suite"
    ( while [ ! -e "$OUT/suite.done" ]; do
        p=$(cat "$STATE_DIR/server.pid" 2>/dev/null) && rss_kib "$p" >>"$OUT/rss-during-suite"
        sleep 1
      done ) &
    SAMPLER=$!
    timeout 15m bash "$SUITE" "$HERE/control.sh" >"$OUT/suite.log" 2>&1
    touch "$OUT/suite.done"; wait "$SAMPLER"; rm -f "$OUT/suite.done"
    SUITE_RESULT=$(tail -n 1 "$OUT/suite.log" | jq -c . 2>/dev/null || echo "$SUITE_RESULT")
    AFTER_KIB=$(sort -n "$OUT/rss-during-suite" 2>/dev/null | tail -n 1)
    [ -n "$AFTER_KIB" ] || AFTER_KIB=null
    rm -f "$OUT/rss-during-suite"
    bash "$HERE/control.sh" stop
    cp "$STATE_DIR/server.log" "$OUT/server.log" 2>/dev/null
  fi
fi
log "valid=$VALID rate_limited=$RATE_LIMITED build=$BUILD_OK test=$TEST_OK started=$STARTED suite=$SUITE_RESULT"

# ---- 5. record ----------------------------------------------------------------------------
STEP_CAP=$(sed -n 's/^steps: *//p' "$HERE/agent/bench.md" | head -n 1)
RESULT=$(jq -nc \
  --arg run_id "$RUN_ID" --arg slot "$SLOT" --arg language "$LANGUAGE" --arg model "$MODEL" \
  --arg agent_dir "$WORK" --arg build_dir "$BUILD" \
  --argjson agent_exit "$AGENT_EXIT" --argjson agent_ms "$AGENT_MS" --argjson events "$EVENTS" \
  --argjson build_ok "$BUILD_OK" --argjson build_ms "$BUILD_MS" --argjson test_ok "$TEST_OK" --argjson test_ms "$TEST_MS" \
  --argjson started "$STARTED" --argjson start_ms "$START_MS" --argjson dist_kib "$DIST_KIB" \
  --argjson idle_rss_kib "$IDLE_KIB" --argjson suite_rss_kib "$AFTER_KIB" --argjson suite "$SUITE_RESULT" \
  --argjson toolchains "$TOOLCHAINS" --argjson fingerprint "$FINGERPRINT" --argjson step_cap "${STEP_CAP:-0}" \
  --argjson rate_limited "$RATE_LIMITED" --argjson valid "$VALID" --argjson canary "$CANARY_HITS" \
  --argjson forbidden "$FORBIDDEN_TOOLS" --argjson reporefs "$REPO_REFS" \
  '{run_id:$run_id, slot:$slot, spec_version:"v2", language:$language, model:$model,
    valid:$valid, rate_limited:$rate_limited, agent_exit:$agent_exit,
    wall_ms:$agent_ms, steps:($events.steps // 0), tokens:($events.tokens // {}),
    tool_calls:($events.tool_calls // 0), tool_errors:($events.tool_errors // 0),
    suite_passed:$suite.passed, suite_total:$suite.total, suite_failed:$suite.failed,
    build_ok:$build_ok, cold_build_ms:$build_ms, test_ok:$test_ok, test_ms:$test_ms,
    started:$started, startup_ms:$start_ms, dist_kib:$dist_kib,
    idle_rss_kib:$idle_rss_kib, peak_suite_rss_kib:$suite_rss_kib,
    intervention: {
      needed: ($agent_exit != 0 or ($build_ok | not) or ($test_ok | not) or ($started | not)
               or (($events.steps // 0) >= $step_cap and $step_cap > 0) or (($events.question_attempts // 0) > 0)),
      agent_exit_nonzero: ($agent_exit != 0),
      hit_step_cap: (($events.steps // 0) >= $step_cap and $step_cap > 0),
      question_attempts: ($events.question_attempts // 0)
    },
    isolation: {canary_hits:$canary, forbidden_tool_calls:$forbidden, repository_references:$reporefs},
    events:$events, toolchains:$toolchains, fingerprint:$fingerprint, agent_dir:$agent_dir, build_dir:$build_dir}')
printf '%s\n' "$RESULT" >"$OUT/result.json"
RESULTS_FILE="$HERE/results/results.jsonl"
[ -n "$MEASURE_ONLY" ] && RESULTS_FILE="$HERE/results/measure-only.jsonl"
printf '%s\n' "$RESULT" >>"$RESULTS_FILE"
printf '%s\n' "$RESULT" | jq 'del(.events, .toolchains, .fingerprint)'
if [ "$RATE_LIMITED" = true ]; then
  printf 'rate limit or quota signal in %s at %s; matrix stopped (AP-023)\n' "$RUN_ID" "$(date -u +%FT%TZ)" >"$HERE/results/STOP"
  log "provider rate-limit/quota signal: wrote results/STOP; stop the matrix"
  exit 75
fi
exit 0
