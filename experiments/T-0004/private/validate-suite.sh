#!/usr/bin/env bash
# Proves the private v2 suite discriminates: correct must score N/N; broken (plausible but wrong)
# below 3/4 of N while failing every category it breaks; stub at most N/10.
set -u
DIR=$(cd "$(dirname "$0")" && pwd -P)
CTL="$DIR/../control.sh"
STATUS=0
for mode in correct broken stub badversion echoversion; do
  IMPL=$(mktemp -d "${TMPDIR:-/tmp}/t0004-ref.XXXXXX")
  cp "$DIR/reference.mjs" "$IMPL/"
  printf 'MODE=%s exec node reference.mjs http\n' "$mode" >"$IMPL/start.sh"
  printf 'MODE=%s exec node reference.mjs mcp\n' "$mode" >"$IMPL/mcp.sh"
  out=$(IMPL_DIR=$IMPL DATA_DIR=$IMPL/data PORT=${PORT:-18472} STATE_DIR=$IMPL/state bash "$DIR/suite.sh" "$CTL" 2>&1)
  summary=$(printf '%s\n' "$out" | tail -n 1)
  passed=$(printf '%s' "$summary" | jq -r .passed 2>/dev/null || echo 0)
  total=$(printf '%s' "$summary" | jq -r .total 2>/dev/null || echo 0)
  echo "$mode: $passed/$total"
  case $mode in
    correct) [ "$passed" = "$total" ] && [ "$total" -gt 0 ] || { STATUS=1; printf '%s\n' "$out" | grep -v '^ok'; } ;;
    broken) printf '%s\n' "$out" | grep '^not ok' | sed 's/ (status.*//' | sed 's/^/  /'
      [ $((passed * 4)) -lt $((total * 3)) ] || STATUS=1 ;;
    stub) [ $((passed * 10)) -le "$total" ] || STATUS=1 ;;
    badversion|echoversion) # must fail only the version checks
      printf '%s\n' "$out" | grep '^not ok' | sed 's/ (status.*//' | sed 's/^/  /'
      [ "$passed" -lt "$total" ] && ! printf '%s\n' "$out" | grep '^not ok' | grep -qv 'protocol' || STATUS=1 ;;
  esac
  rm -rf "$IMPL"
done
exit $STATUS
