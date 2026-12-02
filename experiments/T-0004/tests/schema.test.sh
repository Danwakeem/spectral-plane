#!/usr/bin/env bash
# Generated schema test for score.sh (revision 6). From valid baseline results files, delete each
# required field in turn, set it to null, corrupt its type, and (for numbers) make it negative.
# Every variant must yield INVALID_COMPARISON, never RECOMMEND, INCONCLUSIVE or INCOMPLETE.
# Usage: bash experiments/T-0004/tests/schema.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
# Reuse the row()/full() fixture helpers from score.test.sh.
sed -n '/^row() {/,/^}/p;/^full() {/p' "$HERE/tests/score.test.sh" >"$T/helpers.sh"
. "$T/helpers.sh"
PASS=0 FAIL=0
outcome() { bash "$HERE/score.sh" "$1" 2>/dev/null | jq -r '.outcome + "|" + (.reason // "")' 2>/dev/null; }

# Every field the decision rule or the validity filter reads (R-0002 §8, "Required fields").
FIELDS="run_id slot language model valid rate_limited started intervention.needed suite_passed suite_total
tokens.input tokens.output tokens.reasoning tokens.cache_read tokens.cache_write wall_ms fingerprint
toolchains toolchains.go toolchains.rustc toolchains.cargo toolchains.node toolchains.npm
toolchains.opencode toolchains.os cold_build_ms startup_ms idle_rss_kib dist_kib"

# Baseline A: RECOMMEND go (plus a pilot row, which must also be well formed).
{ row pilot-v2 true 73 false 1 1 1 1 1 1; full typescript 300 300 100; full go 100 100 100; full rust 300 300 100; } >"$T/A.jsonl"
# Baseline B (reviewer r5 class): TS and Go tie on performance -> INCONCLUSIVE; Rust performs best
# but fails the gate with two interventions. Losing one intervention flag must not let Rust win.
{ full typescript 100 100 100; full go 100 100 100
  row b1.rust true 73 true 10 10 10 10 10 10; row b2.rust true 73 true 10 10 10 10 10 10
  row b3.rust true 73 false 10 10 10 10 10 10; } >"$T/B.jsonl"
for base in A B; do
  o=$(outcome "$T/$base.jsonl")
  case "$base:$o" in A:RECOMMEND\|*|B:INCONCLUSIVE\|*) PASS=$((PASS + 1)); echo "ok - baseline $base: $o" ;;
    *) FAIL=$((FAIL + 1)); echo "not ok - baseline $base unexpected: $o" ;; esac
done

# variant BASE LINE_SELECTOR(slot) FIELD KIND -> writes $T/v.jsonl
variant() {
  jq -c --arg slot "$2" --arg f "$3" --arg kind "$4" '
    ($f | split(".")) as $p
    | if .slot != $slot then .
      elif $kind == "delete" then delpaths([$p])
      elif $kind == "null" then setpath($p; null)
      elif $kind == "negative" then setpath($p; -1)
      else (getpath($p)) as $v
        | setpath($p; if ($v | type) == "number" then "x" elif ($v | type) == "boolean" then "true"
                      elif ($v | type) == "string" then 7 else "x" end)
      end' "$T/$1.jsonl" >"$T/v.jsonl"
}
check() { # check LABEL
  local o
  o=$(outcome "$T/v.jsonl")
  case "$o" in
    INVALID_COMPARISON\|"invalid comparison: "*) PASS=$((PASS + 1)) ;;
    *) FAIL=$((FAIL + 1)); echo "not ok - $1 -> $o" ;;
  esac
}
for spec in A:b2.typescript A:pilot-v2 B:b1.rust; do
  base=${spec%%:*} slot=${spec#*:}
  for f in $FIELDS; do
    for kind in delete null corrupt; do variant "$base" "$slot" "$f" "$kind"; check "$base $slot $f $kind"; done
    case $f in tokens.*|wall_ms|suite_passed|suite_total|*_ms|*_kib) variant "$base" "$slot" "$f" negative; check "$base $slot $f negative" ;; esac
  done
done
# Non-object and truncated lines.
{ cat "$T/A.jsonl"; printf '{"run_id":"b9","slot":"b1.go","valid":tr\n'; } >"$T/v.jsonl"; check "truncated line"
{ cat "$T/A.jsonl"; printf '[1,2]\n'; } >"$T/v.jsonl"; check "non-object line"
# Out-of-range values that are well-typed.
jq -c 'if .slot == "b1.go" then .suite_passed = 99 else . end' "$T/A.jsonl" >"$T/v.jsonl"; check "suite_passed > suite_total"
jq -c 'if .slot == "b1.go" then .suite_total = 0 | .suite_passed = 0 else . end' "$T/A.jsonl" >"$T/v.jsonl"; check "suite_total 0"
jq -c 'if .slot == "b1.go" then .suite_passed = 72.5 else . end' "$T/A.jsonl" >"$T/v.jsonl"; check "suite_passed fractional"
jq -c 'if .slot == "b1.go" then .language = "python" else . end' "$T/A.jsonl" >"$T/v.jsonl"; check "unknown language"
jq -c 'if .slot == "b1.go" then .language = "rust" else . end' "$T/A.jsonl" >"$T/v.jsonl"; check "slot/language mismatch"
# The reviewer's exact class: delete the intervention flag where it decides the gate.
variant B b1.rust intervention.needed delete
o=$(outcome "$T/v.jsonl")
case "$o" in INVALID_COMPARISON\|*) PASS=$((PASS + 1)); echo "ok - reviewer r5 case (intervention flag deleted) -> $o" ;;
  *) FAIL=$((FAIL + 1)); echo "not ok - reviewer r5 case -> $o" ;; esac
echo "schema: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
