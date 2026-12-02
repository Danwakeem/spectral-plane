#!/usr/bin/env bash
# Proves the hidden suite discriminates (T-0004 acceptance criterion 2): runs suite.sh against
# the reference server in each mode and checks the score. Exit 0 if correct scores N/N and
# broken/stub each score at most a third of N.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
PORT=${PORT:-18471}
STATUS=0
for mode in correct broken stub; do
  MODE=$mode PORT=$PORT node "$DIR/reference-server.mjs" &
  pid=$!
  i=0
  until curl -s -o /dev/null "http://127.0.0.1:$PORT/healthz" || [ $i -ge 50 ]; do sleep 0.1; i=$((i + 1)); done
  out=$(bash "$DIR/suite.sh" "http://127.0.0.1:$PORT")
  kill "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
  summary=$(printf '%s\n' "$out" | tail -n 1)
  passed=$(printf '%s' "$summary" | jq -r .passed)
  total=$(printf '%s' "$summary" | jq -r .total)
  echo "$mode: $passed/$total $summary"
  case $mode in
    correct) [ "$passed" = "$total" ] || { STATUS=1; printf '%s\n' "$out" | grep '^not ok'; } ;;
    *) [ $((passed * 3)) -le "$total" ] || STATUS=1 ;;
  esac
done
exit $STATUS
