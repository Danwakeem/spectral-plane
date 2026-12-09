#!/usr/bin/env bash
# T-0030, acceptance criterion 4: plant each defect of defects.txt in its own
# copy of the guard and run the old and the new deploy-guard suite against it.
#
#   defects.sh SCRATCH [JOBS]
#
# SCRATCH is an empty directory outside the repository; everything is written
# there. The committed HEAD is tested. The old suite comes from OLD_REF (default
# origin/main), so replay this before the task merges. Needs bash 5, git, jq and
# what the suites need. The report is SCRATCH/report.txt.
# REPORT_ONLY=1 classifies the logs of an earlier run in SCRATCH again.
# ONLY='name name' plants only those defects (and the control).
#
# defects.txt holds three lines per defect: name, text in the guard, replacement.
# A defect is VALID if the old suite catches it for the planted reason: it runs
# all its checks, every failure is a violation let through or a message gone,
# and neither the shell nor jq's compiler rejected the guard. (jq can still
# report an error on a fixture's data once a rule no longer rejects it first.)
# The new suite must then fail every case that the old one failed.
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

die() {
  echo "defects: $*" >&2
  exit 2
}

[ $# -ge 1 ] && [ $# -le 2 ] || die "usage: defects.sh SCRATCH [JOBS]"
jobs_max=${2:-7}
[[ $jobs_max =~ ^([1-9]|1[0-6])$ ]] || die "JOBS must be 1 to 16"
here=$(cd "$(dirname "$0")" && pwd -P) || die "cannot find myself"
root=$(git -C "$here" rev-parse --show-toplevel) || die "not in a repository"
S=$(cd "$1" 2>/dev/null && pwd -P) || die "no such directory: $1"
case $S/ in "$root"/*) die "SCRATCH must be outside the repository" ;; esac
report_only=${REPORT_ONLY:-0}
[ "$report_only" = 1 ] || [ -z "$(find "$S" -mindepth 1)" ] || die "SCRATCH is not empty"
rm -rf "$S/report.txt" "$S/index"

# A copy of HEAD, without touching the repository's index.
GIT_INDEX_FILE=$S/index git -C "$root" read-tree HEAD || die "read-tree failed"
GIT_INDEX_FILE=$S/index git -C "$root" checkout-index -a -f --prefix="$S/tree/" || die "checkout failed"
git -C "$root" show "${OLD_REF:-origin/main}:scripts/deploy-guard.test.sh" >"$S/old.test.sh" || die "no old suite"
! grep -q run_queued "$S/old.test.sh" || die "OLD_REF already holds the parallel suite"
mkdir -p "$S/def" || die "cannot write $S"
guard=$(cat "$S/tree/scripts/deploy-guard")

# plant NAME TEXT: a copy of the tree whose guard is TEXT.
plant() {
  [ "$report_only" != 1 ] || return 0
  cp -R "$S/tree" "$S/def/$1" || die "cannot copy the tree"
  cp "$S/old.test.sh" "$S/def/$1/scripts/old.test.sh"
  printf '%s\n' "$2" >"$S/def/$1/scripts/deploy-guard"
}

run_one() { # run_one NAME
  [ "$report_only" != 1 ] || return 0
  local d=$S/def/$1 kind suite
  for kind in old new; do
    suite=$d/scripts/old.test.sh
    [ "$kind" = old ] || suite=$d/scripts/deploy-guard.test.sh
    mkdir "$d.$kind.tmp"
    (
      TMPDIR=$d.$kind.tmp "$BASH" "$suite" >"$d.$kind.log" 2>&1
      echo $? >"$d.$kind.st"
    ) &
  done
  wait
  rm -rf "$d" "$d.old.tmp" "$d.new.tmp"
  echo "ran $1"
}

names=(control)
invalid_plants=()
plant control "$guard"
run_one control &
running=1
while IFS= read -r name && IFS= read -r from && IFS= read -r to; do
  [[ $name =~ ^[a-z0-9-]+$ ]] || die "bad defect name: $name"
  [ -z "${ONLY-}" ] || [[ " $ONLY " == *" $name "* ]] || continue
  # The text must occur exactly once, change the guard and leave valid syntax.
  if [[ $guard != *"$from"* ]]; then
    invalid_plants+=("$name: text not found")
    continue
  fi
  if [[ ${guard#*"$from"} == *"$from"* ]]; then
    invalid_plants+=("$name: text occurs more than once")
    continue
  fi
  planted=${guard/"$from"/"$to"}
  if [ "$planted" = "$guard" ]; then
    invalid_plants+=("$name: the guard is unchanged")
    continue
  fi
  if ! "$BASH" -n <<<"$planted"; then
    invalid_plants+=("$name: syntax error")
    continue
  fi
  names+=("$name")
  plant "$name" "$planted"
  run_one "$name" &
  running=$((running + 1))
  if [ "$running" -ge "$jobs_max" ]; then
    wait -n
    running=$((running - 1))
  fi
done <"$here/defects.txt"
wait

# The labels of the failed cases, one per failure, without the reason.
failed_labels() {
  sed -n 's/^FAIL: //p' "$1" |
    sed -E 's/: (guard passed a violation|output lacks .*|output has .*|should pass|[0-9]+ results, expected 1|the guard did not run to completion.*)$//' |
    LC_ALL=C sort
}
# Whether the log ends with a summary of all 535 checks.
complete() {
  local last
  last=$(tail -n 1 "$1")
  [[ $last =~ ^deploy-guard\.test:\ ([0-9]+)\ passed,\ ([0-9]+)\ failed$ ]] &&
    [ $((BASH_REMATCH[1] + BASH_REMATCH[2])) -eq 535 ]
}

valid=0
missed=0
bad=0
for name in "${names[@]}"; do
  d=$S/def/$name
  old=$(cat "$d.old.st")
  new=$(cat "$d.new.st")
  lost=$(LC_ALL=C comm -23 <(failed_labels "$d.old.log") <(failed_labels "$d.new.log"))
  extra=$(LC_ALL=C comm -13 <(failed_labels "$d.old.log") <(failed_labels "$d.new.log"))
  # Each failure has one reason. Labels may span two lines, so count them. The
  # old suite gives no reason for "job limit 37 is within budget".
  failures=$(grep -c '^FAIL: ' "$d.old.log")
  planted_reasons=$(grep -v '^    ' "$d.old.log" |
    grep -cE ": (guard passed a violation|output lacks '.*)$|^FAIL: job limit 37 is within budget$")
  crash=$(grep -hE 'deploy-guard: line [0-9]+|jq: [0-9]+ compile error|syntax error|unbound variable|command not found' "$d.old.log")
  if ! complete "$d.old.log" || ! complete "$d.new.log"; then
    verdict='INVALID (a suite did not run every check)'
  elif [ "$name" = control ]; then
    if [ "$old" -eq 0 ] && [ "$new" -eq 0 ]; then verdict='CONTROL ok'; else verdict='INVALID (the control fails)'; fi
  elif [ "$old" -eq 0 ] && [ "$new" -eq 0 ]; then
    verdict='MISSED by both (an existing gap)'
  elif [ "$old" -eq 0 ]; then
    verdict='MISSED by the old suite only'
  elif [ "$new" -eq 0 ] || [ -n "$lost" ]; then
    verdict='REGRESSION (the new suite misses a failure)'
  elif [ "$planted_reasons" -ne "$failures" ] || [ -n "$crash" ]; then
    verdict='INVALID (failed for another reason)'
  else
    verdict='VALID'
  fi
  case $verdict in
    VALID) valid=$((valid + 1)) ;;
    MISSED*) missed=$((missed + 1)) ;;
    CONTROL*) ;;
    *) bad=$((bad + 1)) ;;
  esac
  {
    echo "== $name: $verdict; exit old=$old new=$new"
    sed -n 's/^FAIL: /  old: /p' "$d.old.log"
    [ -z "$extra" ] || printf '%s\n' "$extra" | sed 's/^/  also failed by the new suite: /'
    [ -z "$lost" ] || printf '%s\n' "$lost" | sed 's/^/  NOT failed by the new suite: /'
    [ -z "$crash" ] || printf '%s\n' "$crash" | head -n 3 | sed 's/^/  error: /'
  } >>"$S/report.txt"
done
for problem in ${invalid_plants[@]+"${invalid_plants[@]}"}; do
  echo "== NOT PLANTED $problem" >>"$S/report.txt"
  bad=$((bad + 1))
done
echo "defects: $valid valid, $missed missed, $bad invalid or regressed" | tee -a "$S/report.txt"
grep '^== ' "$S/report.txt"
[ "$bad" -eq 0 ]
