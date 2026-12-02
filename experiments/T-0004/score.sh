#!/usr/bin/env bash
# T-0004 pre-registered decision rule (R-0002 §8), computed from results.jsonl alone.
# Usage: score.sh [RESULTS.jsonl]   (default experiments/T-0004/results/results.jsonl)
# Output: one JSON object; .outcome is RECOMMEND, INCONCLUSIVE, INCOMPLETE or INVALID_COMPARISON
# (counted valid runs differ in model ID/variant or any recorded toolchain version, including
# opencode), or any record fails the required-field schema ("invalid comparison: <field>
# <problem> in run <id>"; revision 6). The scorer never substitutes missing values.
# Exit 0 for RECOMMEND/INCONCLUSIVE, 3 INCOMPLETE, 4 INVALID_COMPARISON, 2 usage errors.
#
# Fixed design: slots b1, b2, b3 for each of go, rust, typescript (9 slots). For each slot only
# non-rate-limited rows count, in file order. The first attempt decides unless it is invalid; then
# the second attempt decides (valid, or recorded invalid). An invalid first attempt with no second
# attempt leaves the slot pending. Rows without such a slot (pilots, measure-only) are ignored.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd -P)
IN=${1:-$HERE/results/results.jsonl}
[ -f "$IN" ] || { echo "no results file: $IN" >&2; exit 2; }
# ---- Revision 6: schema validation of EVERY record before any filtering or scoring ----------
# Threat model: results.jsonl is written by our harness; missing or malformed fields (harness
# bugs) are in scope; deliberate, well-formed tampering is out of scope (R-0002 §8).
SCHEMA_ERR=$(jq -rR --slurp '
  def num($v): ($v | type) == "number" and $v >= 0;
  def int($v): num($v) and ($v | floor) == $v;
  def chk($r; $path; $kind):
    ($r | try getpath($path) catch "\u0000badpath") as $v | ($path | join(".")) as $f
    | if $v == "\u0000badpath" or $v == null then "\($f) missing"
      elif $kind == "string" and ($v | type) != "string" then "\($f) is not a string"
      elif $kind == "nonempty" and (($v | type) != "string" or $v == "") then "\($f) is not a non-empty string"
      elif $kind == "boolean" and ($v | type) != "boolean" then "\($f) is not a boolean"
      elif $kind == "number" and ($v | type) != "number" then "\($f) is not a number"
      elif $kind == "number" and $v < 0 then "\($f) out of range (\($v))"
      elif $kind == "count" and (int($v) | not) then "\($f) is not a non-negative integer"
      elif $kind == "object" and (($v | type) != "object" or ($v | length) == 0) then "\($f) is not a non-empty object"
      else empty end;
  # Revision 7: every string field read has an anchored format.
  def fmt($r; $path; $re):
    ($r | try getpath($path) catch null) as $v | ($path | join(".")) as $f
    | if $v == null then "\($f) missing"
      elif ($v | type) != "string" then "\($f) is not a string"
      elif $v == "" then "\($f) is empty"
      elif ($v | test($re) | not) then "\($f) has invalid format (\($v | .[0:60]))"
      else empty end;
  def RE: {
    run_id: "^[0-9]{8}T[0-9]{6}Z-(go|rust|typescript)$",
    slot: "^(b[1-3]\\.(go|rust|typescript)|pilot-v[0-9]+)$",
    language: "^(go|rust|typescript)$",
    model: "^[a-z0-9][a-z0-9-]*/[A-Za-z0-9][A-Za-z0-9._-]*(#[A-Za-z0-9][A-Za-z0-9._-]*)?$",
    fingerprint: "^[0-9a-f]{16}$",
    go: "^go version go[0-9]+\\.[0-9]+(\\.[0-9]+)? [a-z0-9]+/[a-z0-9_]+$",
    rustc: "^rustc [0-9]+\\.[0-9]+\\.[0-9]+( \\([0-9a-f]+ [0-9]{4}-[0-9]{2}-[0-9]{2}\\))?$",
    cargo: "^cargo [0-9]+\\.[0-9]+\\.[0-9]+( \\([0-9a-f]+ [0-9]{4}-[0-9]{2}-[0-9]{2}\\))?$",
    node: "^v[0-9]+\\.[0-9]+\\.[0-9]+$",
    npm: "^[0-9]+\\.[0-9]+\\.[0-9]+$",
    opencode: "^opencode v[0-9]+\\.[0-9]+\\.[0-9]+$",
    os: "^(Darwin|Linux) (arm64|aarch64|x86_64)$" };
  split("\n") | to_entries | map(select(.value | test("\\S")))
  | [ .[] | .key as $ln
      | (.value | try fromjson catch null) as $r
      | if ($r | type) != "object" then "line \($ln + 1) is not a JSON object"
        else
          (if ($r.run_id | type) == "string" and $r.run_id != "" then $r.run_id else "at line \($ln + 1)" end) as $id
          | ( fmt($r; ["run_id"]; RE.run_id), fmt($r; ["slot"]; RE.slot), fmt($r; ["language"]; RE.language),
              fmt($r; ["model"]; RE.model), chk($r; ["valid"]; "boolean"), chk($r; ["rate_limited"]; "boolean"),
              chk($r; ["started"]; "boolean"), chk($r; ["intervention", "needed"]; "boolean"),
              chk($r; ["suite_passed"]; "count"), chk($r; ["suite_total"]; "count"),
              chk($r; ["tokens", "input"]; "number"), chk($r; ["tokens", "output"]; "number"),
              chk($r; ["tokens", "reasoning"]; "number"), chk($r; ["tokens", "cache_read"]; "number"),
              chk($r; ["tokens", "cache_write"]; "number"), chk($r; ["wall_ms"]; "number"),
              chk($r; ["fingerprint"]; "object"), chk($r; ["toolchains"]; "object"),
              ( ["go", "rustc", "cargo", "node", "npm", "opencode", "os"][] as $t | fmt($r; ["toolchains", $t]; RE[$t]) ),
              ( if ($r.fingerprint | type) == "object" then ($r.fingerprint | keys[]) as $k
                  | (if ($k | test("^[a-z]+$") | not) then "fingerprint key has invalid format (\($k))" else fmt($r; ["fingerprint", $k]; RE.fingerprint) end)
                else empty end ),
              ( if ($r.started | type) == "boolean" and $r.started then
                  ( ["cold_build_ms", "startup_ms", "idle_rss_kib", "dist_kib"][] as $k | chk($r; [$k]; "number") )
                else empty end ),
              ( if ($r.language | type) == "string" and ($r.language | IN("go", "rust", "typescript") | not) then "language not one of go, rust, typescript" else empty end ),
              ( if ($r.suite_total | type) == "number" and $r.suite_total < 1 then "suite_total out of range (\($r.suite_total))" else empty end ),
              ( if ($r.suite_passed | type) == "number" and ($r.suite_total | type) == "number" and $r.suite_passed > $r.suite_total
                then "suite_passed out of range (\($r.suite_passed) > suite_total)" else empty end ),
              ( if ($r.slot | type) == "string" and ($r.slot | test("^b[123]\\.")) and ($r.language | type) == "string"
                   and ($r.slot | endswith("." + $r.language) | not) then "slot does not match language (\($r.slot))" else empty end ),
              ( if ($r.run_id | type) == "string" and ($r.language | type) == "string"
                   and ($r.run_id | endswith("Z-" + $r.language) | not) then "run_id does not match language (\($r.run_id))" else empty end )
            ) | "\(.) in run \($id)"
        end ]
  + ( [ .[] | (.value | try fromjson catch null) | objects | .run_id | strings ] | group_by(.) | map(select(length > 1) | "run_id duplicated in run \(.[0])") )
  | first // empty' "$IN")
if [ -n "$SCHEMA_ERR" ]; then
  jq -n --arg r "invalid comparison: $SCHEMA_ERR" '{outcome: "INVALID_COMPARISON", reason: $r}'
  echo "invalid comparison: $SCHEMA_ERR" >&2
  exit 4
fi

OUT=$(jq -cR 'fromjson? | objects' "$IN" | jq -s '
  # ---- constants (pre-registered) ----
  def langs: ["go", "rust", "typescript"];
  def deploy: {typescript: 1.0, rust: 0.7, go: 0.3};
  def W: {tokens: 0.35, time: 0.25, eff: 0.15, deploy: 0.25};
  def median: sort | if length == 0 then null else .[length / 2 | floor] end;  # N=3: the middle value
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
      [ $st[] | select(.state == "valid") | .row ] as $vr
      | ([ $vr[].model ] | unique) as $models
      | ([ $vr[] | .toolchains // {} | keys[] ] | unique) as $tkeys
      | [ $tkeys[] as $k | {key: $k, values: ([ $vr[] | .toolchains[$k] ] | unique)} | select((.values | length) > 1) ] as $tdiff
      | if ($models | length) > 1 then
          {outcome: "INVALID_COMPARISON", reason: "invalid comparison: model differs across counted runs (\($models | map(tostring) | join(", ")))"}
        elif ($tdiff | length) > 0 then
          {outcome: "INVALID_COMPARISON", reason: ("invalid comparison: toolchain differs across counted runs (" + ([ $tdiff[] | "\(.key): \(.values | map(tostring) | join(" vs "))" ] | join("; ")) + ")")}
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
      | def pk(pick): pick | fl;
        def metrics($x; $c; pick):
          { tokens: ($x.runs | map(qtok($c)) | pk(pick)), time: ($x.runs | map(.wall_ms) | pk(pick)),
            build: ($x.up | map(.cold_build_ms) | pk(pick)), start: ($x.up | map(.startup_ms) | pk(pick)),
            rss: ($x.up | map(.idle_rss_kib) | pk(pick)), dist: ($x.up | map(.dist_kib) | pk(pick)) };
        # Normalized best/value among qualifying languages (all inputs present: checked above).
        def norm($m; $k): ([ $m[] | .[$k] ] | min) as $best | [ $m[] | $best / .[$k] ];
        def scores($c; $wd; $worst; $best):
          [ $q[] | . as $x
            | metrics($x; $c; if $x.language == $worst then max elif $x.language == $best then min else median end)
            + {language: $x.language} ] as $m
          | (W.tokens + W.time + W.eff + $wd) as $sum
          | { tokens: norm($m; "tokens"), time: norm($m; "time"), build: norm($m; "build"),
              start: norm($m; "start"), rss: norm($m; "rss"), dist: norm($m; "dist") } as $n
          | [ range(0; $m | length) as $i | $m[$i] as $x
              | {language: $x.language, tokens: $n.tokens[$i], time: $n.time[$i],
                 eff: (($n.build[$i] * $n.start[$i] * $n.rss[$i] * $n.dist[$i]) | pow(.; 0.25)),
                 deploy: deploy[$x.language],
                 metrics_raw: ($x | del(.language)),
                 metrics_normalized: {build: $n.build[$i], start: $n.start[$i], rss: $n.rss[$i], dist: $n.dist[$i]}}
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
        end
    end')
printf '%s\n' "$OUT"
case "$(printf '%s' "$OUT" | jq -r .outcome)" in
  INCOMPLETE) exit 3 ;;
  INVALID_COMPARISON) printf '%s\n' "$OUT" | jq -r .reason >&2; exit 4 ;;
esac
exit 0
