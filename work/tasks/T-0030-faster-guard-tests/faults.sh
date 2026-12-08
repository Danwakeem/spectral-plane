#!/usr/bin/env bash
# T-0030, acceptance criterion 5: damage the parallel suite or its results, one
# way per copy of HEAD, and check that the whole suite then fails and says why.
#
#   faults.sh SCRATCH [JOBS]
#
# SCRATCH is an empty directory outside the repository. The report is on stdout;
# each fault's log is SCRATCH/NAME.log. ONLY='name name' runs a selection.
# The $-expressions below are code to insert, so they must not expand here.
# shellcheck disable=SC2016
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

die() {
  echo "faults: $*" >&2
  exit 2
}

[ $# -ge 1 ] && [ $# -le 2 ] || die "usage: faults.sh SCRATCH [JOBS]"
jobs_max=${2:-5}
[[ $jobs_max =~ ^([1-9]|1[0-6])$ ]] || die "JOBS must be 1 to 16"
here=$(cd "$(dirname "$0")" && pwd -P) || die "cannot find myself"
root=$(git -C "$here" rev-parse --show-toplevel) || die "not in a repository"
S=$(cd "$1" 2>/dev/null && pwd -P) || die "no such directory: $1"
case $S/ in "$root"/*) die "SCRATCH must be outside the repository" ;; esac
[ -z "$(find "$S" -mindepth 1)" ] || die "SCRATCH is not empty"

GIT_INDEX_FILE=$S/index git -C "$root" read-tree HEAD || die "read-tree failed"
GIT_INDEX_FILE=$S/index git -C "$root" checkout-index -a --prefix="$S/tree/" || die "checkout failed"

# sub FILE FROM TO: literal replacement; the text must be there.
sub() {
  local content
  content=$(cat "$1")
  [[ $content == *"$2"* ]] || die "$name: no match for: $2"
  printf '%s\n' "${content/"$2"/"$3"}" >"$1"
}
in_suite() { sub "$suite" "$1" "$2"; }

# Code for the parent, run after the workers finish and before it reads results.
# at LABEL sets t, the case's number, and r and f, its report and output files.
after_workers() {
  in_suite '  trap - HUP INT TERM' '  trap - HUP INT TERM
  at() { local k; t=; for k in "${!labels[@]}"; do [ "${labels[k]}" != "$1" ] || t=$k; done; [ -n "$t" ] || exit 99; r=$TMP/reports/$((t % workers)); f=$TMP/out/$t; }
  '"$1"
}

# wrap_guard CODE: a stand-in guard that runs CODE; 'real' runs the real one.
wrap_guard() {
  mv "$d/scripts/deploy-guard" "$d/scripts/deploy-guard.real"
  {
    echo '#!/usr/bin/env bash'
    echo 'real() { "$BASH" "$(dirname "$0")/deploy-guard.real" "$@"; }'
    echo "$1"
    # The suite reads the origin from this line.
    echo 'exit; : the next line is data'
    echo 'PRODUCTION_ORIGIN=https://speck.page'
  } >"$d/scripts/deploy-guard"
}

# The guard prints the expected message for one violation, yet exits 0.
V='another config with a second document'
accepts_violation() {
  wrap_guard 'if grep -q spectral-y experiments/wrangler.json 2>/dev/null; then
  echo "experiments/wrangler.json: must be plain JSON, exactly one object"; exit 0
fi
real "$@"'
}
# status_is TEXT: that case's record gets another status.
status_is() {
  accepts_violation
  after_workers "at \"$V\"; awk -v t=\"\$t\" -v s='$1' '\$1 == t { \$2 = s } { print }' \"\$r\" >\"\$r.t\" && mv \"\$r.t\" \"\$r\""
}
# record_is AWK_ACTION: that case's record is rewritten.
record_is() {
  accepts_violation
  after_workers "at \"$V\"; awk -v t=\"\$t\" '\$1 == t { $1 } { print }' \"\$r\" >\"\$r.t\" && mv \"\$r.t\" \"\$r\""
}

# The guard also reports a time budget at 37 minutes: only the check for a
# forbidden message sees it.
B='job limit 37 is within budget'
budget_misfires() {
  sub "$d/scripts/deploy-guard" '[ $((total + MARGIN_MINUTES)) -le "$job" ] ||' '[ $((total + MARGIN_MINUTES)) -le "$job" ] && [ "$job" != 37 ] ||'
}
# output_is CODE: that case's captured output is damaged.
output_is() {
  budget_misfires
  after_workers "at \"$B\"; size=\$(wc -c <\"\$f\"); $1"
}
cut_to() { output_is "dd if=\"\$f\" of=\"\$f.t\" bs=1 count=\$(($1)) 2>/dev/null && mv \"\$f.t\" \"\$f\""; }

DIFFERS="its result differs from what the worker recorded, or is another case's"
BYTES='report has bytes that no record has'
loop='  for ((i = $1; i < ${#labels[@]}; i += workers)); do'

# exchange GAP [T U]: two cases GAP apart swap their expected messages, so each
# now fails unless it is given the other's result. The files out/$T and out/$U
# hold their own results (default: $t and $u).
exchange() {
  printf '%s' 'at "ungated setup-node"; u=$((t + '"$1"'))
  [ "${kinds[u]}" = rejects ] && [[ $(<"$TMP/out/'"${2:-\$t}"'") != *"${wanted[u]}"* && $(<"$TMP/out/'"${3:-\$u}"'") != *"${wanted[t]}"* ]] || exit 99
  x=${wanted[t]}; wanted[t]=${wanted[u]}; wanted[u]=$x'
}
# Both results, whole and genuine, change places.
SWAP='mv "$TMP/out/$t" "$TMP/out/x"; mv "$TMP/out/$u" "$TMP/out/$t"; mv "$TMP/out/x" "$TMP/out/$u"
  for k in $(printf "%s\n" $((t % workers)) $((u % workers)) | sort -u); do
    awk -v t="$t" -v u="$u" '\''$1 == t { $1 = u; print; next } $1 == u { $1 = t } { print }'\'' "$TMP/reports/$k" >"$TMP/reports/$k.t" && mv "$TMP/reports/$k.t" "$TMP/reports/$k"
  done'

# Each sets what it breaks; 'want' lines must all appear in the log.
inject() {
  code=1
  case $name in
    control) code=0 want='535 passed, 0 failed' ;;
    odd-bytes) # NULs, a non-UTF-8 byte, a CR and blank lines are no damage.
      wrap_guard 'real "$@"; st=$?; printf "\0\0end \303\251 \377 \r\n\n\n"; exit "$st"'
      code=0 want='535 passed, 0 failed' ;;

    violation-accepted) accepts_violation; want="FAIL: $V: guard passed a violation" ;;
    status-oversized) status_is 99999999999999999999999999; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    status-256) status_is 256; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    status-negative) status_is -1; want="FAIL: $V: 0 results"$'\n'"$BYTES" ;;
    status-empty) status_is ''; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    status-non-numeric) status_is nope; want="FAIL: $V: 0 results"$'\n'"$BYTES" ;;
    status-zero-padded) status_is 01; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    status-changed) status_is 1; want="FAIL: $V: $DIFFERS" ;;

    record-missing) record_is 'next'; want="FAIL: $V: 0 results" ;;
    record-three-fields) record_is 'print $1, $2, $3; next'; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    record-extra-field) record_is '$0 = $0 " 7"'; want="FAIL: $V: 0 results"$'\n''wrote a malformed record' ;;
    record-bad-checksum) record_is '$3 = "x"'; want="FAIL: $V: 0 results"$'\n'"$BYTES" ;;
    record-duplicated) record_is 'print'; want="FAIL: $V: 2 results" ;;
    record-unfinished)
      after_workers 'printf "%s" "$(cat "$TMP/reports/2")" >"$TMP/reports/2"'
      want='FAIL: worker 2 left an unfinished record'$'\n'': 0 results, expected 1' ;;
    record-stray-text) after_workers 'echo junk >>"$TMP/reports/0"'; want="FAIL: worker 0's $BYTES" ;;
    record-nul-inside) # in a good result: read would drop the NUL and accept it
      after_workers 'at "another config with a second document"
  while read -r a rest; do if [ "$a" = "$t" ]; then printf "%s\0 %s\n" "$a" "$rest"; else echo "$a $rest"; fi; done <"$r" >"$r.t" && mv "$r.t" "$r"'
      want="FAIL: $V: 0 results"$'\n'"$BYTES" ;;
    record-nul-tail) after_workers 'printf "\0" >>"$TMP/reports/0"'; want="FAIL: worker 0's $BYTES" ;;

    expectations-exchanged) # what the swaps below start from
      after_workers "$(exchange workers)"; want="FAIL: ungated setup-node: output lacks" ;;
    swapped-one-worker) after_workers "$(exchange workers)"$'\n'"$SWAP"; want="FAIL: ungated setup-node: $DIFFERS" ;;
    swapped-two-workers) after_workers "$(exchange 1)"$'\n'"$SWAP"; want="FAIL: ungated setup-node: $DIFFERS" ;;
    misfiled-by-worker) # it runs the right fixtures and files them crosswise
      in_suite '    printf '\''%s'\'' "$output" >"$TMP/out/$i"' '    local dest=$i
    [ "${labels[i]}" != "ungated setup-node" ] || dest=$((i + workers))
    [ "$i" -lt "$workers" ] || [ "${labels[i - workers]}" != "ungated setup-node" ] || dest=$((i - workers))
    printf '\''%s'\'' "$output" >"$TMP/out/$dest"'
      in_suite 'echo "$i $status ' 'echo "$dest $status '
      after_workers "$(exchange workers '$u' '$t')"; want="FAIL: ungated setup-node: $DIFFERS" ;;
    record-blank-line) after_workers 'echo >>"$TMP/reports/0"'; want='FAIL: worker 0 wrote a malformed record' ;;
    record-unknown-case) after_workers 'echo "9999 0 1 1" >>"$TMP/reports/0"'; want='FAIL: a result for case 9999, which does not exist' ;;

    forbidden-message) budget_misfires; want="FAIL: $B: output has 'time budget'" ;;
    output-first-line-only) # the reviewer's case, damaged by the worker itself
      budget_misfires
      in_suite '    printf '\''%s'\'' "$output" >"$TMP/out/$i"' '    printf '\''%s'\'' "$output" >"$TMP/out/$i"
    [ "${labels[i]}" != "'"$B"'" ] || printf '\''%s'\'' "${output%%$'\''\n'\''*}" >"$TMP/out/$i"'
      want="FAIL: $B: $DIFFERS" ;;
    output-empty) cut_to 0; want="FAIL: $B: $DIFFERS" ;;
    output-half) cut_to 'size / 2'; want="FAIL: $B: $DIFFERS" ;;
    output-last-byte) cut_to 'size - 1'; want="FAIL: $B: $DIFFERS" ;;
    output-same-length) output_is 'new=$(sed "s/time budget/time bxdget/" "$f"); printf "%s" "$new" >"$f"; [ "$(wc -c <"$f")" -eq "$size" ] || exit 99'; want="FAIL: $B: $DIFFERS" ;;
    # Added to a good result, bytes that $(...) drops.
    output-nul-added) after_workers 'at "job limit 37 is within budget"; printf "\0" >>"$f"'; want="FAIL: $B: $DIFFERS" ;;
    output-newline-added) after_workers 'at "job limit 37 is within budget"; echo >>"$f"'; want="FAIL: $B: $DIFFERS" ;;
    output-missing) output_is 'rm "$f"'; want="FAIL: $B: its output is missing" ;;
    output-of-pass-missing) after_workers 'at "unmodified copy"; rm "$f"'; want='FAIL: unmodified copy: its output is missing' ;;

    wrong-message)
      in_suite 'rejects "job limit 37 differs from the required header" "differ from the required header"' 'rejects "job limit 37 differs from the required header" "NOT WHAT THE GUARD SAYS"'
      want="output lacks 'NOT WHAT THE GUARD SAYS'" ;;
    passing-case-fails)
      in_suite 'passes "unmodified copy"' 'echo junk >workers/api/wrangler.toml; passes "unmodified copy"'
      want='FAIL: unmodified copy: should pass' ;;
    worker-sigkill) in_suite "$loop" "$loop"$'\n''    [ "$1" -ne 3 ] || [ "$i" -lt 100 ] || kill -KILL "$BASHPID"'; want='FAIL: worker 3 stopped early (exit 137)'$'\n'': 0 results, expected 1' ;;
    worker-sigterm) in_suite "$loop" "$loop"$'\n''    [ "$1" -ne 3 ] || [ "$i" -lt 100 ] || kill -TERM "$BASHPID"'; want='FAIL: worker 3 stopped early (exit 143)'$'\n'': 0 results, expected 1' ;;
    worker-exit0) in_suite "$loop" "$loop"$'\n''    [ "$1" -ne 2 ] || [ "$i" -lt 500 ] || exit 0'; want=': 0 results, expected 1' ;;
    worker-exit1) in_suite "$loop" "$loop"$'\n''    [ "$1" -ne 2 ] || [ "$i" -lt 500 ] || exit 1'; want='FAIL: worker 2 stopped early (exit 1)'$'\n'': 0 results, expected 1' ;;
    workers-all-return) in_suite "$loop" '  return 0'$'\n'"$loop"; want='FAIL: unmodified copy: 0 results, expected 1' ;;
    fixture-gone)
      in_suite '  trap '\''kill' '  rm -rf "${entries[41]#*:}"'$'\n''  trap '\''kill'
      want='the guard did not run to completion (exit 125)' ;;
    guard-signal)
      wrap_guard 'if grep -q spectral-y experiments/wrangler.json 2>/dev/null; then
  echo "experiments/wrangler.json: must be plain JSON, exactly one object"; kill -KILL $$
fi
real "$@"'
      want="FAIL: $V: the guard did not run to completion (exit 137)" ;;
    emptied-loop) in_suite 'for second in "$(cat' 'for second in; do :; done; for unused in; do # "$(cat'; want='checks ran, expected 535' ;;
    skipped-case) in_suite 'rejects "job limit 37 is within budget"' ': "job limit 37 is within budget"'; want='534 checks ran, expected 535' ;;
    extra-case) in_suite 'passes "unmodified copy"' 'passes "unmodified copy"; queue passes "extra"'; want='536 checks ran, expected 535' ;;
    nothing-queued) in_suite '  kinds+=("$1")' '  cd "$TMP/queued" && return'$'\n''  kinds+=("$1")'; want='2 checks ran, expected 535' ;;
    fixture-edit-misses) in_suite 'passes "unmodified copy"' 'replace "$DEPLOY" "no such text" y; passes "unmodified copy"'; want="FAIL: fixture: 'no such text' not found" ;;
    *) die "unknown fault: $name" ;;
  esac
}

all='control odd-bytes violation-accepted status-oversized status-256 status-negative status-empty
status-non-numeric status-zero-padded status-changed record-missing record-three-fields record-extra-field
record-bad-checksum record-duplicated record-unfinished record-stray-text record-blank-line record-unknown-case
record-nul-inside record-nul-tail expectations-exchanged swapped-one-worker swapped-two-workers misfiled-by-worker
output-nul-added output-newline-added
forbidden-message output-first-line-only output-empty output-half output-last-byte output-same-length
output-missing output-of-pass-missing wrong-message passing-case-fails worker-sigkill worker-sigterm
worker-exit0 worker-exit1 workers-all-return fixture-gone guard-signal emptied-loop skipped-case extra-case
nothing-queued fixture-edit-misses'

run_one() {
  local d=$S/$name suite=$S/$name/scripts/deploy-guard.test.sh code want status line problem=''
  cp -R "$S/tree" "$d" || die "cannot copy the tree"
  mkdir "$d.tmp" || die "cannot create $d.tmp"
  inject
  TMPDIR=$d.tmp "$BASH" "$suite" >"$d.log" 2>&1
  status=$?
  [ "$status" -eq "$code" ] || problem="exit $status, expected $code"
  while IFS= read -r line; do
    grep -qF -- "$line" "$d.log" || problem="$problem; missing: $line"
  done <<<"$want"
  [ -z "$(find "$d.tmp" -mindepth 1 -maxdepth 1)" ] || problem="$problem; left temporary files"
  rm -rf "$d" "$d.tmp"
  {
    if [ -z "$problem" ]; then echo "ok    $name (exit $status)"; else echo "WRONG $name: $problem"; fi
    grep -m 3 -E '^FAIL|^deploy-guard\.test: [0-9]+ passed' "$d.log" | cut -c1-160 | sed 's/^/        /'
  } >"$d.sum"
}

selected=()
for name in ${ONLY:-$all}; do selected+=("$name"); done
running=0
for name in "${selected[@]}"; do
  run_one &
  running=$((running + 1))
  if [ "$running" -ge "$jobs_max" ]; then
    wait -n
    running=$((running - 1))
  fi
done
wait

total=0
wrong=0
for name in "${selected[@]}"; do
  total=$((total + 1))
  if [ -f "$S/$name.sum" ]; then
    cat "$S/$name.sum"
    ! grep -q '^WRONG' "$S/$name.sum" || wrong=$((wrong + 1))
  else
    echo "WRONG $name: did not run"
    wrong=$((wrong + 1))
  fi
done
echo "faults: $((total - wrong)) of $total behaved as expected"
[ "$wrong" -eq 0 ]
