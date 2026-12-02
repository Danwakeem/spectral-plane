#!/usr/bin/env bash
# T-0004 language benchmark harness: one benchmark run for one language.
#
# Usage: experiments/T-0004/run.sh LANGUAGE [--model PROVIDER/MODEL] [--timeout-min N] [--keep]
#   LANGUAGE   go | rust | typescript   (see languages.conf)
#   --model    default claude-agent/sonnet (pinned; never rely on the agent default)
#   --timeout-min  wall-clock cap for the agent session, default 60 (contract budget)
#   --measure-only DIR [--events FILE]  skip the agent; measure an existing implementation
#              directory (harness testing, or re-measuring a run without spending quota).
#
# What it does:
#   1. Creates a fresh empty directory outside the repository (mktemp -d), renders TASK.md
#      (task.md + language name + one-line setup hint) and the same worker agent definition
#      and permission rules the repository uses.
#   2. Runs `opencode run --agent worker -m MODEL --format json --archived` in that directory.
#   3. Copies the source (no build outputs) to a second fresh directory and measures, there:
#      cold build, tests, dist size, startup, idle and post-suite memory, and the hidden suite.
#   4. Appends one JSON line to results/results.jsonl and keeps per-run evidence in
#      results/runs/RUN_ID/.
# The hidden suite (hidden/) is never copied into, or named in, anything the agent receives.
set -u

HERE=$(cd "$(dirname "$0")" && pwd -P)
REPO=$(cd "$HERE/../.." && pwd -P)
LANGUAGE=${1:-}
shift || true
MODEL=claude-agent/sonnet
TIMEOUT_MIN=60
MEASURE_ONLY=""
EVENTS_IN=""
while [ $# -gt 0 ]; do
  case $1 in
    --model) MODEL=$2; shift 2 ;;
    --timeout-min) TIMEOUT_MIN=$2; shift 2 ;;
    --measure-only) MEASURE_ONLY=$2; shift 2 ;;
    --events) EVENTS_IN=$2; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
LINE=$(grep "^$LANGUAGE|" "$HERE/languages.conf" 2>/dev/null || true)
if [ -z "$LANGUAGE" ] || [ -z "$LINE" ]; then
  echo "usage: run.sh {go|rust|typescript} [--model M] [--timeout-min N]" >&2
  exit 2
fi
LANG_NAME=$(printf '%s' "$LINE" | cut -d'|' -f2)
SETUP_HINT=$(printf '%s' "$LINE" | cut -d'|' -f3-)

for tool in opencode jq curl python3; do
  command -v "$tool" >/dev/null || { echo "missing required tool: $tool" >&2; exit 2; }
done

now_ms() { python3 -c 'import time; print(int(time.time() * 1000))'; }
log() { echo "[run.sh $(date -u +%H:%M:%S)] $*" >&2; }
tree_pids() { echo "$1"; for c in $(pgrep -P "$1" 2>/dev/null); do tree_pids "$c"; done; }
rss_kib() { # sum RSS of a process tree, KiB
  local pids
  pids=$(tree_pids "$1" | paste -sd, -)
  ps -o rss= -p "$pids" 2>/dev/null | awk '{s += $1} END {print s + 0}'
}
kill_tree() { for p in $(tree_pids "$1" | sort -rn); do kill "$p" 2>/dev/null; done; }
copy_source() { # copy_source FROM TO: everything except build outputs, deps and agent config
  (cd "$1" && tar cf - --exclude=./node_modules --exclude=./target --exclude=./dist \
    --exclude=./.opencode --exclude=./opencode.jsonc --exclude=./.git .) | (cd "$2" && tar xf -)
}

RUN_ID=$(date -u +%Y%m%dT%H%M%SZ)-$LANGUAGE
OUT="$HERE/results/runs/$RUN_ID"
if [ -n "$MEASURE_ONLY" ]; then
  WORK=$(cd "$MEASURE_ONLY" && pwd -P) || exit 2
  RUN_ID="$RUN_ID-measure-only"
  OUT="$HERE/results/runs/$RUN_ID"
  mkdir -p "$OUT"
else
  mkdir -p "$OUT"
  WORK=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-agent.XXXXXX")" && pwd -P)
  case "$WORK/" in "$REPO/"*) echo "agent dir is inside the repository; refusing" >&2; exit 2 ;; esac
fi

# ---- 1. prepare the agent's directory ----------------------------------------------------
if [ -z "$MEASURE_ONLY" ]; then
LANG_NAME="$LANG_NAME" SETUP_HINT="$SETUP_HINT" awk '{
  gsub(/\{\{LANGUAGE\}\}/, ENVIRON["LANG_NAME"]); gsub(/\{\{SETUP_HINT\}\}/, ENVIRON["SETUP_HINT"]); print
}' "$HERE/task.md" >"$WORK/TASK.md"
mkdir -p "$WORK/.opencode/agents"
cp "$REPO/.opencode/agents/worker.md" "$WORK/.opencode/agents/worker.md"
cp "$REPO/opencode.jsonc" "$WORK/opencode.jsonc"
PROMPT=$(cat "$HERE/prompt.txt")
cp "$WORK/TASK.md" "$OUT/TASK.rendered.md"
printf '%s\n' "$PROMPT" >"$OUT/prompt.txt"
if grep -Eq 'hidden|suite\.sh|experiments/T-0004' "$WORK/TASK.md" "$OUT/prompt.txt"; then
  echo "prompt or TASK.md references the hidden suite; refusing" >&2
  exit 2
fi
fi

TOOLCHAINS=$(jq -n \
  --arg go "$(go version 2>/dev/null)" \
  --arg rustc "$(rustc --version 2>/dev/null)" \
  --arg cargo "$(cargo --version 2>/dev/null)" \
  --arg node "$(node --version 2>/dev/null)" \
  --arg npm "$(npm --version 2>/dev/null)" \
  --arg opencode "$(opencode --version 2>/dev/null)" \
  --arg os "$(uname -sm)" \
  '{go:$go, rustc:$rustc, cargo:$cargo, node:$node, npm:$npm, opencode:$opencode, os:$os}')

# ---- 2. run the agent ----------------------------------------------------------------------
TIMEOUT_CMD=""
command -v timeout >/dev/null && TIMEOUT_CMD="timeout ${TIMEOUT_MIN}m"
if [ -n "$MEASURE_ONLY" ]; then
  if [ -n "$EVENTS_IN" ]; then cp "$EVENTS_IN" "$OUT/events.jsonl"; else : >"$OUT/events.jsonl"; fi
  AGENT_EXIT=0 AGENT_MS=0
else
log "run $RUN_ID: agent working in $WORK (model $MODEL, cap ${TIMEOUT_MIN}m)"
T0=$(now_ms)
(cd "$WORK" && $TIMEOUT_CMD opencode run --agent worker -m "$MODEL" --format json --archived --auto \
  --title "T-0004 bench $RUN_ID" "$PROMPT") >"$OUT/events.jsonl" 2>"$OUT/opencode.stderr.log"
AGENT_EXIT=$?
T1=$(now_ms)
AGENT_MS=$((T1 - T0))
log "agent finished: exit $AGENT_EXIT after $((AGENT_MS / 1000))s"
fi
EVENTS=$(bash "$HERE/parse-events.sh" "$OUT/events.jsonl" 2>/dev/null || echo '{}')
grep '^{' "$OUT/events.jsonl" | jq -rs '[.[] | select(.type == "text") | .part.text // empty] | last // ""' \
  >"$OUT/final-text.md" 2>/dev/null
# Did anything the agent did touch the hidden suite or the repository? (should be 0)
EXPOSURE=$(grep -cE 'hidden/suite|reference-server|experiments/T-0004|'"$REPO" "$OUT/events.jsonl" 2>/dev/null)

# ---- 3. measure from a clean copy of the source -------------------------------------------
mkdir -p "$OUT/src"
copy_source "$WORK" "$OUT/src"
rm -f "$OUT/src/TASK.md"
BUILD=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/t0004-$LANGUAGE-build.XXXXXX")" && pwd -P)
copy_source "$WORK" "$BUILD"
log "clean-copy build in $BUILD"
BUILD_OK=false TEST_OK=false STARTED=false
BUILD_MS=null TEST_MS=null START_MS=null DIST_KIB=null IDLE_KIB=null AFTER_KIB=null
SUITE='{"passed":0,"total":37,"failed":[]}'
if [ -f "$BUILD/build.sh" ]; then
  B0=$(now_ms)
  (cd "$BUILD" && bash build.sh) >"$OUT/build.log" 2>&1 && BUILD_OK=true
  BUILD_MS=$(($(now_ms) - B0))
fi
[ -d "$BUILD/dist" ] && DIST_KIB=$(du -sk "$BUILD/dist" | awk '{print $1}')
if [ -f "$BUILD/test.sh" ] && [ "$BUILD_OK" = true ]; then
  B0=$(now_ms)
  (cd "$BUILD" && $TIMEOUT_CMD bash test.sh) >"$OUT/test.log" 2>&1 && TEST_OK=true
  TEST_MS=$(($(now_ms) - B0))
fi
if [ "$BUILD_OK" = true ] && [ -f "$BUILD/start.sh" ]; then
  PORT=$((20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 20000))
  B0=$(now_ms)
  (cd "$BUILD" && PORT=$PORT exec bash start.sh) >"$OUT/server.log" 2>&1 &
  SPID=$!
  i=0
  while [ $i -lt 600 ]; do
    if curl -s -o /dev/null -m 1 "http://127.0.0.1:$PORT/healthz"; then STARTED=true; break; fi
    kill -0 "$SPID" 2>/dev/null || break
    sleep 0.1
    i=$((i + 1))
  done
  if [ "$STARTED" = true ]; then
    START_MS=$(($(now_ms) - B0))
    sleep 2
    IDLE_KIB=$(rss_kib "$SPID")
    bash "$HERE/hidden/suite.sh" "http://127.0.0.1:$PORT" >"$OUT/suite.log" 2>&1
    SUITE=$(tail -n 1 "$OUT/suite.log")
    AFTER_KIB=$(rss_kib "$SPID")
  fi
  kill_tree "$SPID"
  wait "$SPID" 2>/dev/null
fi
log "build=$BUILD_OK test=$TEST_OK started=$STARTED suite=$SUITE"

# ---- 4. record ----------------------------------------------------------------------------
STEP_CAP=$(sed -n 's/^steps: *//p' "$REPO/.opencode/agents/worker.md" | head -n 1)
RESULT=$(jq -nc \
  --arg run_id "$RUN_ID" --arg language "$LANGUAGE" --arg model "$MODEL" \
  --arg agent_dir "$WORK" --arg build_dir "$BUILD" \
  --argjson agent_exit "$AGENT_EXIT" --argjson agent_ms "$AGENT_MS" \
  --argjson events "$EVENTS" --argjson exposure "${EXPOSURE:-0}" \
  --argjson build_ok "$BUILD_OK" --argjson build_ms "$BUILD_MS" \
  --argjson test_ok "$TEST_OK" --argjson test_ms "$TEST_MS" \
  --argjson started "$STARTED" --argjson start_ms "$START_MS" \
  --argjson dist_kib "$DIST_KIB" --argjson idle_rss_kib "$IDLE_KIB" --argjson after_suite_rss_kib "$AFTER_KIB" \
  --argjson suite "$SUITE" --argjson toolchains "$TOOLCHAINS" --argjson step_cap "${STEP_CAP:-0}" \
  '{run_id:$run_id, language:$language, model:$model, agent_exit:$agent_exit,
    wall_ms:$agent_ms, steps:($events.steps // 0), tokens:($events.tokens // {}),
    tool_calls:($events.tool_calls // 0), tool_errors:($events.tool_errors // 0),
    suite_passed:$suite.passed, suite_total:$suite.total, suite_failed:$suite.failed,
    build_ok:$build_ok, cold_build_ms:$build_ms, test_ok:$test_ok, test_ms:$test_ms,
    started:$started, startup_ms:$start_ms, dist_kib:$dist_kib,
    idle_rss_kib:$idle_rss_kib, after_suite_rss_kib:$after_suite_rss_kib,
    intervention: {
      needed: ($agent_exit != 0 or ($build_ok | not) or ($test_ok | not) or ($started | not)
               or (($events.steps // 0) >= $step_cap and $step_cap > 0)
               or (($events.question_attempts // 0) > 0)),
      agent_exit_nonzero: ($agent_exit != 0),
      hit_step_cap: (($events.steps // 0) >= $step_cap and $step_cap > 0),
      question_attempts: ($events.question_attempts // 0),
      permission_denials: ($events.permission_denials // 0)
    },
    hidden_suite_exposure_matches:$exposure,
    events:$events, toolchains:$toolchains, agent_dir:$agent_dir, build_dir:$build_dir}')
printf '%s\n' "$RESULT" >"$OUT/result.json"
RESULTS_FILE="$HERE/results/results.jsonl"
[ -n "$MEASURE_ONLY" ] && RESULTS_FILE="$HERE/results/measure-only.jsonl"
printf '%s\n' "$RESULT" >>"$RESULTS_FILE"
printf '%s\n' "$RESULT" | jq .
