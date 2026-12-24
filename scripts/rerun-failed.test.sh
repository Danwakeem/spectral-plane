#!/usr/bin/env bash
# The main path of scripts/rerun-failed, with a stand-in gh that answers from
# fixtures and records each call. No network.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/rerun-failed-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT

mkdir "$TMP/bin"
cat >"$TMP/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$FIXTURES/calls"
case "$*" in
  "api repos/o/r/pulls/7") cat "$FIXTURES/pull.json" ;;
  "api repos/o/r/actions/workflows/work-check.yml/runs?"*) cat "$FIXTURES/runs.json" ;;
  "api --method POST "*) [ ! -e "$FIXTURES/refuse" ] ;;
  *) exit 1 ;;
esac
STUB
chmod +x "$TMP/bin/gh"

SHA=1111111111111111111111111111111111111111
passed=0
failed=0

# run NUMBER ATTEMPT STATUS CONCLUSION [EVENT [WORKFLOW]]: one run, its id 100 + NUMBER.
run() {
  jq -n --argjson n "$1" --argjson a "$2" --arg s "$3" --arg c "$4" --arg e "${5:-pull_request}" \
    --arg p ".github/workflows/${6:-work-check}.yml" --arg sha "$SHA" \
    '{id: (100 + $n), run_number: $n, run_attempt: $a, status: $s, conclusion: (if $c == "" then null else $c end), event: $e, path: $p, head_sha: $sha}'
}

# check LABEL WANT_RUN_ID_OR_NONE MESSAGE [RUN...]: WANT is the run re-run, or 'none'.
check() {
  local label=$1 want=$2 message=$3 out status posted expected=''
  shift 3
  rm -rf "$TMP/f" && mkdir "$TMP/f"
  printf '{"head":{"sha":"%s"}}\n' "$SHA" >"$TMP/f/pull.json"
  printf '%s\n' "$@" | jq -s '{workflow_runs: .}' >"$TMP/f/runs.json"
  : >"$TMP/f/calls"
  [ -z "${REFUSE-}" ] || : >"$TMP/f/refuse"
  out=$(PATH="$TMP/bin:$PATH" FIXTURES="$TMP/f" REPO=o/r PR_NUMBER=7 COMMENT_BODY="${BODY-/rerun-failed}" \
    "$BASH" "$HERE/rerun-failed" 2>&1)
  status=$?
  posted=$(grep -- '--method' "$TMP/f/calls")
  [ "$want" = none ] || expected="api --method POST repos/o/r/actions/runs/$want/rerun-failed-jobs"
  if [ "$status" = "${STATUS-0}" ] && [ "$posted" = "$expected" ] && [[ $out == *"$message"* ]]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $label (exit $status, posted '$posted')"
    printf '%s\n' "$out" | sed 's/^/    /'
  fi
}

failed_once=$(run 1 1 completed failure)
check "failed on attempt 1" 101 "asked GitHub to re-run" "$failed_once"
BODY=$'  /rerun-failed\r\n' check "the command with space around it" 101 "asked GitHub" "$failed_once"
check "already re-run" none "already re-run" "$(run 1 2 completed failure)"
check "passed" none "did not fail" "$(run 1 1 completed success)"
check "cancelled" none "did not fail" "$(run 1 1 completed cancelled)"
check "in progress" none "has not finished" "$(run 1 1 in_progress '')"
check "no run" none "no work-check run"
check "a push run, a deploy run and an infra run" none "no work-check run" \
  "$(run 1 1 completed failure push)" "$(run 2 1 completed failure push deploy)" \
  "$(run 3 1 completed failure pull_request infra)"
check "other runs beside the failed one" 101 "asked GitHub" "$failed_once" \
  "$(run 2 1 completed failure push)" "$(run 3 1 completed failure pull_request deploy)"
check "the latest of several, listed last" 109 "asked GitHub" \
  "$(run 2 1 completed success)" "$(run 9 1 completed failure)"
check "the latest passed, an older one failed" none "did not fail" \
  "$(run 9 1 completed success)" "$(run 2 1 completed failure)"
for body in '/rerun-failed now' 'please /rerun-failed' '/Rerun-Failed' ''; do
  BODY=$body check "body '$body'" none "not exactly" "$failed_once"
done
REFUSE=1 STATUS=1 check "GitHub refuses" 101 "refused to re-run" "$failed_once"

echo "rerun-failed.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
