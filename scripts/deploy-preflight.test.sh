#!/usr/bin/env bash
# scripts/deploy-preflight: an incomplete bootstrap stops the run.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/preflight-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/workers/api"
cd "$TMP" || exit 1

passed=0
failed=0
# check LABEL WANT_CODE TOKEN ACCOUNT KEY DATABASE_ID
check() {
  local out code
  printf '{"d1_databases":[{"database_id":"%s"}]}\n' "$6" >workers/api/wrangler.jsonc
  out=$(HAVE_API_TOKEN=$3 HAVE_ACCOUNT_ID=$4 HAVE_E2E_KEY=$5 "$BASH" "$HERE/deploy-preflight" 2>&1)
  code=$?
  if [ "$code" -eq "$2" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1: exit $code; $out"
  fi
}
ID=12345678-1234-1234-1234-123456789abc
check "complete bootstrap" 0 true true true "$ID"
check "no secrets at all" 1 false false false "$ID"
check "no token" 1 false true true "$ID"
check "no account id" 1 true false true "$ID"
check "no e2e key" 1 true true false "$ID"
check "flags unset" 1 '' '' '' "$ID"
check "placeholder database id" 1 true true true 00000000-0000-0000-0000-000000000000
check "empty database id" 1 true true true ''
check "database id that is not an id" 1 true true true spectral-prod
check "truncated database id" 1 true true true 12345678-1234

echo "deploy-preflight.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
