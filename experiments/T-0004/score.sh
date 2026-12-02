#!/usr/bin/env bash
# T-0004 pre-registered decision rule (R-0002 §8), computed from results.jsonl alone.
# Usage: score.sh [RESULTS.jsonl]   (default experiments/T-0004/results/results.jsonl)
# Output: one JSON object; .outcome is RECOMMEND, INCONCLUSIVE or INCOMPLETE.
# Exit 0 for RECOMMEND/INCONCLUSIVE, 3 for INCOMPLETE, 2 for usage errors.
#
# Fixed design: slots b1, b2, b3 for each of go, rust, typescript (9 slots). For each slot only
# non-rate-limited rows count, in file order. The first attempt decides unless it is invalid; then
# the second attempt decides (valid, or recorded invalid). An invalid first attempt with no second
# attempt leaves the slot pending. Rows without such a slot (pilots, measure-only) are ignored.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd -P)
IN=${1:-$HERE/results/results.jsonl}
[ -f "$IN" ] || { echo "no results file: $IN" >&2; exit 2; }
OUT=$(jq -cR 'fromjson? | objects' "$IN" | jq -s '
  # ---- constants (pre-registered) ----
  def langs: ["go", "rust", "typescript"];
  def deploy: {typescript: 1.0, rust: 0.7, go: 0.3};
  def W: {tokens: 0.35, time: 0.25, eff: 0.15, deploy: 0.25};
  def median: sort | if length == 0 then null else .[(length - 1) / 2 | floor] end;  # N=3: middle value
  def fl: if . == null then null elif . < 1 then 1 else . end;                     # floor at 1 (no divide by 0)
  def qtok($c): .tokens.input + .tokens.output + .tokens.reasoning + .tokens.cache_write + $c * .tokens.cache_read;

  [ .[] | select((.slot // "") | test("^b[123]\\.(go|rust|typescript)$")) | select(.rate_limited | not) ] as $rows
  | [ langs[] as $l | range(1; 4) as $b | "b\($b).\($l)" ] as $slots
  | [ $slots[] as $s | [ $rows[] | select(.slot == $s) ] as $a
      | if ($a | length) == 0 then {slot: $s, state: "pending"}
        elif ($a[0].valid) then {slot: $s, state: "valid", row: $a[0]}
        elif ($a | length) == 1 then {slot: $s, state: "pending", note: "invalid once; rerun owed"}
        elif ($a[1].valid) then {slot: $s, state: "valid", row: $a[1]}
        else {slot: $s, state: "invalid"} end ] as $st
  | ([ $st[] | select(.state != "pending") | .row.fingerprint // empty ] | unique) as $fps
  | if any($st[]; .state == "pending") then
      {outcome: "INCOMPLETE", reason: "pending slots", pending: [ $st[] | select(.state == "pending") | .slot ]}
    elif ($fps | length) > 1 then
      {outcome: "INCOMPLETE", reason: "configuration fingerprint changed during the matrix", fingerprints: $fps}
    else
      # ---- per-language aggregates ----
      [ langs[] as $l
        | [ $st[] | select(.slot | endswith(".\($l)")) | select(.state == "valid") | .row ] as $v
        | [ $v[] | select(.started) ] as $up
        | ($v | map(.suite_passed / .suite_total) | median) as $corr
        | ($v | map(select(.intervention.needed)) | length) as $int
        | { language: $l, valid_runs: ($v | length), median_suite_fraction: $corr, interventions: $int,
            qualified: (($v | length) == 3 and ($corr // 0) >= 0.9 and $int <= 1),
            gate_failures: ([ (if ($v | length) < 3 then "fewer than 3 valid runs" else empty end),
                              (if ($corr // 0) < 0.9 then "median suite below 90%" else empty end),
                              (if $int > 1 then "more than one intervention" else empty end) ]),
            runs: $v, up: $up } ] as $agg
      | [ $agg[] | select(.qualified) ] as $q
      # score($c, $wd, $mode): mode "median" for everyone, or {lead, runner} variance case
      | def metrics($x; $c; pick):
          { tokens: ($x.runs | map(qtok($c)) | pick | fl), time: ($x.runs | map(.wall_ms) | pick | fl),
            build: ($x.up | map(.cold_build_ms) | pick | fl), start: ($x.up | map(.startup_ms) | pick | fl),
            rss: ($x.up | map(.idle_rss_kib) | pick | fl), dist: ($x.up | map(.dist_kib) | pick | fl) };
        def scores($c; $wd; $worst; $best):
          [ $q[] | . as $x
            | metrics($x; $c; if $x.language == $worst then max elif $x.language == $best then min else median end)
            + {language: $x.language} ] as $m
          | ([ $m[].tokens ] | min) as $bt | ([ $m[].time ] | min) as $bw
          | ([ $m[].build ] | min) as $bb | ([ $m[].start ] | min) as $bs
          | ([ $m[].rss ] | min) as $br | ([ $m[].dist ] | min) as $bd
          | (W.tokens + W.time + W.eff + $wd) as $sum
          | [ $m[] | {language,
                tokens: ($bt / .tokens), time: ($bw / .time),
                eff: ((($bb / .build) * ($bs / .start) * ($br / .rss) * ($bd / .dist)) | pow(.; 0.25)),
                deploy: deploy[.language]}
              | . + {score: ((W.tokens * .tokens + W.time * .time + W.eff * .eff + $wd * .deploy) / $sum)} ]
          | sort_by(-.score);
        def leader_strict($s): ($s | length) < 2 or ($s[0].score > $s[1].score);
      ( scores(0.1; W.deploy; ""; "") ) as $main
      | ($agg | map(del(.runs, .up))) as $summary
      | if ($q | length) == 0 then {outcome: "INCONCLUSIVE", reason: "no language passes the gates", languages: $summary}
        elif ($q | length) == 1 then {outcome: "RECOMMEND", language: $q[0].language, reason: "only qualifying language", languages: $summary}
        else
          ($main[0].language) as $lead | ($main[1].language) as $run
          | ($main[0].score - $main[1].score) as $margin
          | scores(0.1; W.deploy; $lead; $run) as $var
          | ([ $var[] | select(.language == $lead) | .score ][0] > [ $var[] | select(.language == $run) | .score ][0]) as $var_ok
          | [ scores(0; W.deploy; ""; ""), scores(1; W.deploy; ""; ""), scores(0.1; 0; ""; "") ] as $sens
          | ([ $sens[] | leader_strict(.) and .[0].language == $lead ] | all) as $sens_ok
          | { scores: $main, margin: $margin, variance_check: {passed: $var_ok, scores: $var},
              sensitivity_check: {passed: $sens_ok, leaders: [ $sens[] | {leader: .[0].language, tie: (leader_strict(.) | not)} ]},
              languages: $summary }
          | if $margin < 0.05 then {outcome: "INCONCLUSIVE", reason: "margin below 0.05"} + .
            elif ($var_ok | not) then {outcome: "INCONCLUSIVE", reason: "lead within run-to-run variance"} + .
            elif ($sens_ok | not) then {outcome: "INCONCLUSIVE", reason: "leader changes or ties under the sensitivity check"} + .
            else {outcome: "RECOMMEND", language: $lead, reason: "highest score, robust to variance and sensitivity"} + . end
        end
    end')
printf '%s\n' "$OUT"
[ "$(printf '%s' "$OUT" | jq -r .outcome)" = INCOMPLETE ] && exit 3
exit 0
