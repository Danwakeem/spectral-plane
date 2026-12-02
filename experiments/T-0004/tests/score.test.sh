#!/usr/bin/env bash
# Fixture tests for score.sh (pre-registered rule, fixed N=3 design).
# Usage: bash experiments/T-0004/tests/score.test.sh
set -u
HERE=$(cd "$(dirname "$0")/.." && pwd -P)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
PASS=0 FAIL=0
# row SLOT VALID SUITE_PASSED INTERVENTION TOKENS WALL BUILD START RSS DIST [RATE_LIMITED] [FP]
row() {
  RUNSEQ=$(( $(cat "$T/.runseq" 2>/dev/null || echo 0) + 1 )); echo "$RUNSEQ" >"$T/.runseq"
  local lang=${1#*.}; case "$1" in pilot*) lang=typescript ;; esac
  local fpv=aaaaaaaaaaaaaaaa; [ "${12:-same}" = same ] || fpv=bbbbbbbbbbbbbbbb
  jq -nc --arg rid "$(printf '20261202T%06dZ-%s' "$RUNSEQ" "$lang")" --arg fpv "$fpv" --arg lang "$lang" --arg slot "$1" --argjson valid "$2" --argjson sp "$3" --argjson iv "$4" --argjson tok "$5" \
    --argjson wall "$6" --argjson b "$7" --argjson s "$8" --argjson r "$9" --argjson d "${10}" \
    --argjson rl "${11:-false}" --arg fp "${12:-same}" --arg model "${TC_MODEL:-claude-agent/sonnet}" \
    --arg node "${TC_NODE:-v26.14.0}" --arg oc "${TC_OPENCODE:-opencode v2.4.3}" \
    '{run_id:$rid, slot:$slot, language:$lang, spec_version:"v2", valid:$valid, rate_limited:$rl,
      suite_passed:$sp, suite_total:73, intervention:{needed:$iv}, started:($b != null),
      tokens:{input:0, output:$tok, reasoning:0, cache_write:0, cache_read:0}, wall_ms:$wall,
      cold_build_ms:$b, startup_ms:$s, idle_rss_kib:$r, dist_kib:$d, fingerprint:{all:$fpv}, model:$model,
      toolchains:{go:"go version go1.27.4 darwin/arm64", rustc:"rustc 1.100.1 (20ddd0171 2026-11-25)", cargo:"cargo 1.100.1 (3acc79c0c 2026-11-05)", node:$node, npm:"11.21.3", opencode:$oc, os:"Darwin arm64"}}'
}
# full LANG TOKENS WALL EFF [SUITE]: three valid runs with identical numbers (EFF used for all four efficiency metrics)
full() { for b in 1 2 3; do row "b$b.$1" true "${5:-73}" false "$2" "$3" "$4" "$4" "$4" "$4"; done; }
expect() { # expect NAME FILE JQ_FILTER
  local out
  out=$(bash "$HERE/score.sh" "$2" 2>/dev/null)
  if printf '%s' "$out" | jq -e "$3" >/dev/null 2>&1; then PASS=$((PASS + 1)); echo "ok - $1"
  else FAIL=$((FAIL + 1)); echo "not ok - $1"; printf '%s' "$out" | jq -c '{outcome,reason,language,margin}' 2>/dev/null || printf '%s\n' "$out"; fi
}

# 1. Reviewer case (verification-r2) in the fixed design: Go and TS qualify, Rust fails the gate.
#    TS tokens/time 110 in every run, Go 100; TS efficiency 10, Go 100. Previously undefined.
{ full typescript 110 110 10; full go 100 100 100; full rust 100 100 100 40; } >"$T/1.jsonl"
expect "reviewer case: defined outcome RECOMMEND typescript, Rust fails the gate" "$T/1.jsonl" \
  '.outcome == "RECOMMEND" and .language == "typescript" and ([.languages[] | select(.language == "rust") | .qualified] == [false]) and (.scores[0].score * 1000 | round) == 945 and (.scores[1].score * 1000 | round) == 690'

# 2. Identical performance: deployability alone separates, so the deploy-weight-0 sensitivity
#    variant ties -> INCONCLUSIVE (a shared 73/73 ceiling alone is not inconclusive; see 3).
{ full typescript 100 100 100; full go 100 100 100; full rust 100 100 100; } >"$T/2.jsonl"
expect "identical performance: INCONCLUSIVE by sensitivity" "$T/2.jsonl" '.outcome == "INCONCLUSIVE" and (.reason | test("sensitivity"))'

# 3. All at the 73/73 ceiling, Go clearly cheaper and faster: RECOMMEND go.
{ full typescript 300 300 100; full go 100 100 100; full rust 300 300 100; } >"$T/3.jsonl"
expect "shared ceiling with a clear efficiency lead: RECOMMEND go" "$T/3.jsonl" '.outcome == "RECOMMEND" and .language == "go"'

# 4. Lead within run-to-run variance: TS leads on medians (equal performance plus deployability),
#    but its worst run (1000) against Go's best (100) reverses the order.
{ row b1.typescript true 73 false 100 100 100 100 100 100; row b2.typescript true 73 false 100 100 100 100 100 100
  row b3.typescript true 73 false 1000 1000 100 100 100 100
  full go 100 100 100; full rust 500 500 100 60; } >"$T/4.jsonl"
expect "variance: INCONCLUSIVE" "$T/4.jsonl" '.outcome == "INCONCLUSIVE" and (.reason | test("variance"))'

# 5. Margin below 0.05.
# TS 106 vs Rust 100 (Go fails the gate): 0.966 vs 0.925.
{ full typescript 106 106 100; full go 100 100 100 50; full rust 100 100 100; } >"$T/5.jsonl"
expect "small margin: INCONCLUSIVE" "$T/5.jsonl" '.outcome == "INCONCLUSIVE" and (.reason | test("margin"))'

# 6. Fewer than 3 valid runs: Rust slot b2 invalid twice -> recorded invalid -> Rust not qualified.
{ full typescript 100 100 100; full go 300 300 300
  row b1.rust true 73 false 50 50 50 50 50 50
  row b2.rust false 73 false 50 50 50 50 50 50; row b2.rust false 73 false 50 50 50 50 50 50
  row b3.rust true 73 false 50 50 50 50 50 50; } >"$T/6.jsonl"
expect "fewer than 3 valid runs: language unqualified; others scored" "$T/6.jsonl" \
  '.outcome == "RECOMMEND" and .language == "typescript" and ([.languages[] | select(.language == "rust") | .gate_failures[0]] == ["fewer than 3 valid runs"])'

# 7. An invalid first attempt followed by a valid rerun counts.
{ full typescript 100 100 100; full go 300 300 300
  row b1.rust false 73 false 50 50 50 50 50 50; row b1.rust true 73 false 60 60 60 60 60 60
  row b2.rust true 73 false 60 60 60 60 60 60; row b3.rust true 73 false 60 60 60 60 60 60; } >"$T/7.jsonl"
expect "invalid then valid rerun: counts, Rust qualifies" "$T/7.jsonl" '[.languages[] | select(.language == "rust") | .valid_runs] == [3]'

# 8. Invalid once, no rerun yet: INCOMPLETE (exit 3).
{ full typescript 100 100 100; full go 100 100 100
  row b1.rust false 73 false 50 50 50 50 50 50; row b2.rust true 73 false 50 50 50 50 50 50
  row b3.rust true 73 false 50 50 50 50 50 50; } >"$T/8.jsonl"
expect "rerun owed: INCOMPLETE with the pending slot" "$T/8.jsonl" '.outcome == "INCOMPLETE" and .pending == ["b1.rust"]'

# 9. Rate-limited rows are ignored; a slot with only a rate-limited row is pending.
{ full typescript 100 100 100; full go 100 100 100
  row b1.rust true 73 false 1 1 1 1 1 1 true; full rust 100 100 100 | tail -n 2; } >"$T/9.jsonl"
expect "rate-limited row ignored: INCOMPLETE pending b1.rust" "$T/9.jsonl" '.outcome == "INCOMPLETE" and .pending == ["b1.rust"]'

# 10. No language passes the gates (median below 90% or 2 interventions).
{ full typescript 100 100 100 60; full go 100 100 100 60
  row b1.rust true 73 true 1 1 1 1 1 1; row b2.rust true 73 true 1 1 1 1 1 1; row b3.rust true 73 false 1 1 1 1 1 1; } >"$T/10.jsonl"
expect "no qualifier: INCONCLUSIVE" "$T/10.jsonl" '.outcome == "INCONCLUSIVE" and .reason == "no language passes the gates"'

# 11. Exactly one qualifier is recommended without scoring.
{ full typescript 100 100 100 60; full go 900 900 900; full rust 100 100 100 60; } >"$T/11.jsonl"
expect "only qualifier: RECOMMEND go" "$T/11.jsonl" '.outcome == "RECOMMEND" and .language == "go" and .reason == "only qualifying language"'

# 12. Pilot and measure-only rows are ignored; mixed fingerprints make the matrix INCOMPLETE.
{ row pilot-v2 true 0 true 1 1 1 1 1 1; full typescript 300 300 100; full go 100 100 100; full rust 300 300 100; } >"$T/12.jsonl"
expect "pilot rows ignored" "$T/12.jsonl" '.outcome == "RECOMMEND" and .language == "go"'
{ full typescript 300 300 100; full go 100 100 100; row b1.rust true 73 false 1 1 1 1 1 1 false other; full rust 300 300 100 | tail -n 2; } >"$T/13.jsonl"
expect "fingerprint change: INCOMPLETE" "$T/13.jsonl" '.outcome == "INCOMPLETE" and (.reason | test("fingerprint"))'

# 14. Zero metrics do not divide by zero.
{ full typescript 0 0 0; full go 100 100 100; full rust 100 100 100; } >"$T/14.jsonl"
expect "zero metrics handled (floored at 1)" "$T/14.jsonl" '.outcome == "RECOMMEND" and .language == "typescript"'

# 15. Revision 5: a metric missing in every run of a language -> invalid comparison.
{ full typescript 300 300 100; full go 300 300 100
  for b in 1 2 3; do row "b$b.rust" true 73 false 100 100 100 100 100 null; done; } >"$T/15.jsonl"
expect "metric missing in all runs: invalid comparison naming metric, language and run" "$T/15.jsonl" \
  '.outcome == "INVALID_COMPARISON" and (.reason | test("^invalid comparison: dist_kib missing in run [0-9]{8}T[0-9]{6}Z-rust$"))'
# 16. Reviewer case (verification-r4): complete data is INCONCLUSIVE; dropping two TS sizes must
#     never turn it into RECOMMEND.
tsrow() { row "b$1.typescript" true 73 false 110 110 100 100 100 "$2"; }  # TS 110 vs Go 100 tokens/time, as in the round-3 case
{ tsrow 1 1; tsrow 2 10000; tsrow 3 20000; full go 100 100 100; full rust 100 100 100 40; } >"$T/16c.jsonl"
expect "reviewer control (complete data): INCONCLUSIVE" "$T/16c.jsonl" '.outcome == "INCONCLUSIVE"'
{ tsrow 1 1; tsrow 2 null; tsrow 3 null; full go 100 100 100; full rust 100 100 100 40; } >"$T/16m.jsonl"
expect "reviewer case (two sizes missing): invalid comparison, never RECOMMEND" "$T/16m.jsonl" \
  '.outcome == "INVALID_COMPARISON" and (.reason | test("^invalid comparison: dist_kib missing in run [0-9]{8}T[0-9]{6}Z-typescript$"))'
# 16b. Reviewer variance case: one missing observation with an unchanged median.
{ tsrow 1 1; tsrow 2 1; tsrow 3 1000000; full go 100 100 100; full rust 100 100 100 40; } >"$T/16v.jsonl"
expect "reviewer variance control (complete data): INCONCLUSIVE on variance" "$T/16v.jsonl" '.outcome == "INCONCLUSIVE" and (.reason | test("variance"))'
{ tsrow 1 1; tsrow 2 1; tsrow 3 null; full go 100 100 100; full rust 100 100 100 40; } >"$T/16w.jsonl"
expect "reviewer variance case (one size missing): invalid comparison" "$T/16w.jsonl" \
  '.outcome == "INVALID_COMPARISON" and (.reason | test("^invalid comparison: dist_kib missing in run [0-9]{8}T[0-9]{6}Z-typescript$"))'
# 16c. A run that never started is not required to have runtime metrics.
{ full typescript 300 300 100; full go 100 100 100; row b1.rust true 0 true 100 100 null null null null
  row b2.rust true 73 false 300 300 100 100 100 100; row b3.rust true 73 false 300 300 100 100 100 100; } >"$T/16n.jsonl"
expect "unstarted run without runtime metrics is not a gap" "$T/16n.jsonl" '.outcome == "RECOMMEND" and .language == "go"'
# 17-19. Revision 4: mixed model or toolchain across counted runs -> invalid comparison, no recommendation.
{ full typescript 300 300 100; full go 100 100 100; full rust 300 300 100 | head -n 2
  TC_MODEL=claude-agent/opus row b3.rust true 73 false 300 300 100 100 100 100; } >"$T/17.jsonl"
expect "mixed model: invalid comparison" "$T/17.jsonl" '.outcome == "INVALID_COMPARISON" and (.reason | startswith("invalid comparison: model"))'
{ full typescript 300 300 100; full go 100 100 100; full rust 300 300 100 | head -n 2
  TC_NODE=v27.0.0 row b3.rust true 73 false 300 300 100 100 100 100; } >"$T/18.jsonl"
expect "mixed toolchain: invalid comparison" "$T/18.jsonl" '.outcome == "INVALID_COMPARISON" and (.reason | startswith("invalid comparison: toolchain"))'
{ full typescript 300 300 100; full go 100 100 100; full rust 300 300 100 | head -n 2
  TC_OPENCODE="opencode v2.5.0" row b3.rust true 73 false 300 300 100 100 100 100; } >"$T/19.jsonl"
expect "mixed opencode version: invalid comparison" "$T/19.jsonl" '.outcome == "INVALID_COMPARISON" and (.reason | test("opencode"))'

echo "score: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
