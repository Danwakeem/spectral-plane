#!/usr/bin/env bash
# matrix.sh schedule test with a stand-in run.sh (no agent, no quota).
# Usage: bash experiments/T-0004/tests/matrix.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
mkdir -p "$T/results"
cp "$HERE/matrix.sh" "$T/"
# Stand-in: b1.go invalid then valid; b1.rust invalid twice; b2.go rate-limited on its first call.
cat >"$T/run.sh" <<'EOF'
#!/usr/bin/env bash
D=$(cd "$(dirname "$0")" && pwd)
slot=$5  # run.sh LANG --model M --slot SLOT
echo "$slot" >>"$D/calls"
n=$(grep -cx "$slot" "$D/calls")
valid=true rl=false rc=0
case "$slot:$n" in
  b1.go:1|b1.rust:1|b1.rust:2) valid=false ;;
  b2.go:1) rl=true rc=75 ;;
esac
printf '{"slot":"%s","valid":%s,"rate_limited":%s}\n' "$slot" "$valid" "$rl" >>"$D/results/results.jsonl"
exit $rc
EOF
PASS=0 FAIL=0
t() { if eval "$2"; then PASS=$((PASS + 1)); echo "ok - $1"; else FAIL=$((FAIL + 1)); echo "not ok - $1"; fi; }
bash "$T/matrix.sh" >"$T/out1" 2>&1; rc1=$?
t "stops with 75 on a rate-limit signal" '[ $rc1 = 75 ]'
t "invalid slot rerun once, valid rerun ends it" '[ "$(grep -cx b1.go "$T/calls")" = 2 ]'
t "invalid twice is final (no third attempt)" '[ "$(grep -cx b1.rust "$T/calls")" = 2 ]'
t "order before the stop is fixed" '[ "$(paste -sd" " "$T/calls")" = "b1.go b1.go b1.rust b1.rust b1.typescript b2.rust b2.typescript b2.go" ]'
bash "$T/matrix.sh" >"$T/out2" 2>&1; rc2=$?
t "resume completes the matrix" '[ $rc2 = 0 ] && grep -q "matrix complete" "$T/out2"'
t "resume retries the rate-limited slot and skips finished ones" '[ "$(tail -n 4 "$T/calls" | paste -sd" " -)" = "b2.go b3.typescript b3.go b3.rust" ]'
t "nine slots, eleven non-rate-limited attempts in total" '[ "$(jq -s "[.[] | select(.rate_limited | not)] | length" "$T/results/results.jsonl")" = 11 ]'
echo "matrix: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
