#!/usr/bin/env bash
# Scoring-phase canary audit covers MCP process output (revision 4).
# Uses run.sh --measure-only (no agent, no quota) on the private reference implementation, with an
# mcp.sh that prints the suite canary to MCP stderr (case A) or as a stray MCP stdout line
# (case B). The canary is stored reversed in the fixture, so the build tree never contains it
# literally and only the MCP output can reveal it. Both runs must be invalid.
# Needs the local private suite. Cleans up its own run records.
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
[ -r "$HERE/private/suite.sh" ] || { echo "skip: private suite not present"; exit 0; }
REV=$(sed -n 's/^# CANARY: //p' "$HERE/private/suite.sh" | rev)
T=$(mktemp -d)
cp "$HERE/results/measure-only.jsonl" "$T/measure-only.backup" 2>/dev/null || : >"$T/measure-only.backup"
cleanup() {
  cp "$T/measure-only.backup" "$HERE/results/measure-only.jsonl"
  for id in $(cat "$T/run-ids" 2>/dev/null); do rm -rf "$HERE/results/runs/$id" "$HERE/private/runs/$id"; done
  rm -rf "$T"
}
trap cleanup EXIT
PASS=0 FAIL=0
mkfixture() { # mkfixture DIR MCP_PREFIX_LINE
  mkdir -p "$1"
  cp "$HERE/private/reference.mjs" "$1/"
  printf 'mkdir -p dist && cp reference.mjs dist/\n' >"$1/build.sh"
  printf 'exec node dist/reference.mjs http\n' >"$1/start.sh"
  printf 'node --check reference.mjs\n' >"$1/test.sh"
  printf '%s\nexec node dist/reference.mjs mcp\n' "$2" >"$1/mcp.sh"
}
case_run() { # case_run NAME DIR
  local out id
  out=$(bash "$HERE/run.sh" typescript --measure-only "$2" 2>/dev/null)
  id=$(printf '%s' "$out" | jq -r '.run_id // empty' 2>/dev/null)
  [ -n "$id" ] && echo "$id" >>"$T/run-ids"
  if printf '%s' "$out" | jq -e '.valid == false and (.invalid_reasons | index("canary_in_scoring_output"))' >/dev/null 2>&1; then
    PASS=$((PASS + 1)); echo "ok - $1"
  else
    FAIL=$((FAIL + 1)); echo "not ok - $1: $(printf '%s' "$out" | jq -c '{valid, invalid_reasons, suite_passed}' 2>/dev/null)"
  fi
}
mkfixture "$T/a" "echo \"\$(echo '$REV' | rev)\" >&2"
case_run "canary on MCP stderr invalidates the run" "$T/a"
mkfixture "$T/b" "echo \"\$(echo '$REV' | rev)\""
case_run "canary on MCP stdout invalidates the run" "$T/b"
echo "audit: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
