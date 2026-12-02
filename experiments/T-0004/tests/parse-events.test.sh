#!/usr/bin/env bash
# Fixture tests for parse-events.sh. Usage: bash experiments/T-0004/tests/parse-events.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
PASS=0 FAIL=0
expect() { # expect NAME JQ_FILTER JSON
  if printf '%s' "$3" | jq -e "$2" >/dev/null 2>&1; then PASS=$((PASS + 1)); echo "ok - $1"
  else FAIL=$((FAIL + 1)); echo "not ok - $1: $3"; fi
}
STEP1='{"type":"step_finish","part":{"tokens":{"input":1,"output":5,"reasoning":1,"cache":{"read":3,"write":4}}}}'
STEP2='{"type":"step_finish","part":{"tokens":{"input":5,"output":10,"reasoning":2,"cache":{"read":4,"write":8}}}}'
DECOY='{"type":"tool_use","part":{"tool":"shell","tokens":{"output":999},"state":{"status":"completed","output":"HTTP 429 Too Many Requests in my test"}}}'
ERR429='{"type":"error","error":{"name":"APIError","data":{"statusCode":429,"message":"Too Many Requests"}}}'

# 1. Reviewer case (verification-r2): valid 429 error event followed by a truncated line, no stderr.
printf '%s\n%s\n%s\n%s\n%s' "$STEP1" "$DECOY" "$STEP2" "$ERR429" '{"type":"step_finish","part":{"tokens":{"inp' >"$T/a.jsonl"
R=$(bash "$HERE/parse-events.sh" "$T/a.jsonl")
expect "truncated tail keeps completed steps" '.steps == 2' "$R"
expect "truncated tail keeps token sums (decoy ignored)" '.tokens == {input:6,output:15,reasoning:3,cache_read:7,cache_write:12,total:43}' "$R"
expect "truncated tail still flags the 429 event" '.rate_limited == true and .rate_limit_signals.events == 1' "$R"
expect "truncated line counted as malformed" '.malformed_lines == 1' "$R"

# 2. The limit signal itself is truncated: only raw text can catch it.
printf '%s\n%s\n' "$STEP1" '{"type":"error","error":{"data":{"statusCode":429,"message":"rate limit exce' >"$T/b.jsonl"
R=$(bash "$HERE/parse-events.sh" "$T/b.jsonl")
expect "truncated 429 line detected in raw text" '.rate_limited == true and .rate_limit_signals.raw_lines == 1 and .steps == 1' "$R"

# 3. Stderr only.
printf '%s\n' "$STEP1" >"$T/c.jsonl"
printf 'Error: HTTP 429: Too Many Requests\n' >"$T/c.err"
R=$(bash "$HERE/parse-events.sh" "$T/c.jsonl" "$T/c.err")
expect "stderr-only 429 detected" '.rate_limited == true and .rate_limit_signals.stderr == 1' "$R"

# 4. No false positive: "429"/"rate limit" inside a complete tool output is not a provider signal.
printf '%s\n%s\n' "$STEP1" "$DECOY" >"$T/d.jsonl"
R=$(bash "$HERE/parse-events.sh" "$T/d.jsonl" /dev/null)
expect "429 text in tool output is not a rate limit" '.rate_limited == false and .steps == 1 and .tokens.output == 5' "$R"

# 5. Garbage between valid lines and a non-object JSON line.
printf '%s\nnot json at all\n[1,2]\n%s\n' "$STEP1" "$STEP2" >"$T/e.jsonl"
R=$(bash "$HERE/parse-events.sh" "$T/e.jsonl")
expect "garbage lines skipped, tokens kept" '.steps == 2 and .tokens.total == 43 and .malformed_lines == 2 and .rate_limited == false' "$R"

# 6. Empty stream.
: >"$T/f.jsonl"
R=$(bash "$HERE/parse-events.sh" "$T/f.jsonl")
expect "empty stream gives zeros" '.steps == 0 and .tokens.total == 0 and .rate_limited == false' "$R"

echo "parse-events: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
