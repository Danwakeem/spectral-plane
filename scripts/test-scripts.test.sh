#!/usr/bin/env bash
# Tests for scripts/test-scripts: the main path, in a throwaway repository.
set -u

SCRIPT=$(cd "$(dirname "$0")" && pwd)/test-scripts
ROOT=${TMPDIR:-/tmp}/spectral-plane/test-scripts
mkdir -p "$ROOT"
TMP=$(mktemp -d "$ROOT/t.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

passed=0 failed=0
check_run() { # check_run LABEL WANT_CODE WANT_TEXT
  if [ "$code" -eq "$2" ] && printf '%s' "$out" | grep -qF -- "$3"; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1: exit $code, output:"
    printf '%s\n' "$out" | sed 's/^/    /'
  fi
}
run() {
  out=$(bash scripts/test-scripts "$@" 2>&1)
  code=$?
}

cd "$TMP" || exit 1
git init -q --template= .
mkdir scripts
cp "$SCRIPT" scripts/test-scripts
printf 'echo a\n' >scripts/a
printf 'echo b\n' >scripts/b
printf 'echo "ran a"\n' >scripts/a.test.sh
printf 'echo "ran b"; exit 1\n' >scripts/b.test.sh
git add -A && git -c user.name=t -c user.email=t@localhost commit -qm base

run HEAD
check_run "nothing changed: no suite runs" 0 "not run: a.test.sh b.test.sh"
echo "# change" >>scripts/a
run HEAD
check_run "a changed: its suite runs" 0 "ran a"
check_run "a changed: b's suite does not run" 0 "not run: b.test.sh"
echo "# change" >>scripts/b
run HEAD
check_run "a failing suite fails the run" 1 "suite failed: scripts/b.test.sh"
git checkout -q -- scripts
run
check_run "without a base every suite runs" 1 "ran a"

echo "test-scripts tests: $passed checks passed, $failed failed"
[ "$failed" -eq 0 ]
