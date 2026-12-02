#!/usr/bin/env bash
# Behavioral tests for scripts/ci-local on temporary git repositories. The script
# under test runs with the same bash as this suite.
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
unset GITHUB_EVENT_NAME # set when this suite itself runs in Actions

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d) || exit 1
trap 'rm -rf "$TMP"' EXIT
trap 'exit 1' HUP INT TERM
mkdir "$TMP/work"
export TMPDIR="$TMP/work" # so leftover temporary directories are visible

passed=0
failed=0
out=''
code=0

ok() { passed=$((passed + 1)); }
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}
expect_code() { if [ "$code" -eq "$1" ]; then ok; else not_ok "$2: exit $code, want $1"; fi; }
expect_out() {
  case $out in
    *"$1"*) ok ;;
    *) not_ok "$2: output lacks '$1'" ;;
  esac
}
# expect_clean LABEL: no temporary worktree or directory left, checkout untouched.
expect_clean() {
  if [ "$(git worktree list | wc -l | tr -d ' ')" = 1 ] && [ -z "$(ls -A "$TMPDIR")" ] &&
    [ "$(git rev-parse HEAD)" = "$before" ]; then
    ok
  else
    not_ok "$1: leftover worktree or temporary directory, or HEAD moved"
  fi
}

run() {
  before=$(git rev-parse HEAD)
  out=$("$BASH" scripts/ci-local "$@" 2>&1)
  code=$?
}

commit() { git add -A && git commit --quiet -m "$1"; }

contract() {
  cat <<'EOF'
---
id: T-0001
title: Fixture
status: in-progress
objective: INIT-001
assignee: worker
reviewer: reviewer
aps: [AP-017]
---

## Objective
## Rationale
## Relevant decisions
## Scope
## Non-goals
## Acceptance criteria
## Dependencies
## Budget / stopping condition
EOF
}

# new_repo: a repository with a passing 'main' (also origin/main), on 'branch'.
n=0
new_repo() {
  n=$((n + 1))
  mkdir -p "$TMP/repo$n/scripts" "$TMP/repo$n/work/tasks/T-0001-a"
  cd "$TMP/repo$n" || exit 1
  git init --quiet
  git config user.name test
  git config user.email test@example.invalid
  git config commit.gpgsign false
  git symbolic-ref HEAD refs/heads/main
  cp "$HERE/ci-local" "$HERE/work-check" scripts/
  printf '#!/usr/bin/env bash\nexit 0\n' >scripts/work-check.test.sh
  contract >work/tasks/T-0001-a/contract.md
  echo base >file.txt
  commit base
  git update-ref refs/remotes/origin/main HEAD
  git checkout --quiet -b branch
  echo change >other.txt
  commit change
}

# fails LABEL STEP: the run exits 1, names STEP in a FAIL line and cleans up.
fails() {
  run
  expect_code 1 "$1"
  expect_out "FAIL  $2" "$1"
  expect_out "ci-local: FAIL" "$1"
  expect_out "PASS  " "$1: other steps still reported"
  expect_clean "$1"
}

# --- passing runs ---
new_repo
run
expect_code 0 "clean branch"
expect_out "PASS  1 lint (default bash)" "clean branch"
expect_out "PASS  2 tests (default bash)" "clean branch"
case $(/bin/bash --version) in
  *"version 3."*) expect_out "PASS  3 lint and tests (/bin/bash 3.x)" "clean branch" ;;
  *) expect_out "N/A  3 lint and tests (/bin/bash 3.x)" "clean branch" ;;
esac
expect_out "PASS  4 shellcheck" "clean branch"
expect_out "PASS  5 contract-diff" "clean branch"
expect_out "base:       $(git rev-parse origin/main)" "header base"
expect_out "head:       $(git rev-parse HEAD)" "header head"
case $out in
  *"merge:      none"*) not_ok "header: no merge commit" ;;
  *) ok ;;
esac
expect_clean "clean branch"

git checkout --quiet main
run
expect_code 0 "HEAD equal to base"
expect_out "base:       $(git rev-parse main)" "HEAD equal to base"
expect_out "merge:      none" "HEAD equal to base"
expect_clean "HEAD equal to base"

git checkout --quiet branch
echo dirty >>other.txt
run
expect_out "WARNING: uncommitted changes are NOT tested" "dirty tree"

# --- each failure type ---
new_repo
sed 's/^status: .*/status: bogus/' work/tasks/T-0001-a/contract.md >c && mv c work/tasks/T-0001-a/contract.md
commit lint
fails "lint violation" "1 lint (default bash)"

new_repo
printf '#!/usr/bin/env bash\nexit 1\n' >scripts/work-check.test.sh
commit test
fails "failing test" "2 tests (default bash)"

new_repo
rm scripts/work-check.test.sh
commit notests
fails "no test suites" "2 tests (default bash)"

new_repo
# shellcheck disable=SC2016 # the fixture needs a literal $1
printf '#!/usr/bin/env bash\necho $1\n' >scripts/finding
commit finding
fails "shellcheck finding" "4 shellcheck"

new_repo
echo "extra scope" >>work/tasks/T-0001-a/contract.md
commit scope
fails "contract edit" "5 contract-diff"

# The checks see the merged tree: a violation that exists only on the base fails.
new_repo
git checkout --quiet main
# shellcheck disable=SC2016
printf '#!/usr/bin/env bash\necho $1\n' >scripts/finding
commit finding-on-main
git update-ref refs/remotes/origin/main HEAD
git checkout --quiet branch
fails "violation only on base" "4 shellcheck"

new_repo
echo branch >file.txt
commit branch-side
git checkout --quiet main
echo main >file.txt
commit main-side
git checkout --quiet branch
run --base main
expect_code 1 "merge conflict"
expect_out "Conflicting files:
  file.txt" "merge conflict"
expect_clean "merge conflict"

# A PATH holding the needed tools but no shellcheck.
mkdir "$TMP/bin"
for tool in awk bash cat cmp dd git mktemp rm sed sort tail tr wc; do
  ln -s "$(command -v "$tool")" "$TMP/bin/$tool"
done
new_repo
before=$(git rev-parse HEAD)
out=$(PATH=$TMP/bin "$BASH" scripts/ci-local 2>&1)
code=$?
expect_code 1 "shellcheck missing"
expect_out "FAIL  4 shellcheck" "shellcheck missing"
expect_out "install: brew install shellcheck" "shellcheck missing"
expect_out "PASS  1 lint" "shellcheck missing"
expect_clean "shellcheck missing"

# --- --no-merge: which base the contract guard uses ---
# A push run on a branch sees an edit made before the last commit, even after
# origin/main has moved on.
new_repo
fork=$(git rev-parse main)
echo "extra scope" >>work/tasks/T-0001-a/contract.md
commit scope
echo more >>other.txt
commit later
git checkout --quiet main
echo main >>file.txt
commit main-moves
git update-ref refs/remotes/origin/main HEAD
git checkout --quiet branch
GITHUB_EVENT_NAME=push
export GITHUB_EVENT_NAME
run --no-merge
expect_code 1 "push run contract edit"
expect_out "base:       $fork" "push run base is the merge-base"
expect_out "FAIL  5 contract-diff" "push run contract edit"

# A pull_request run uses HEAD^1 of the merge commit.
new_repo
git checkout --quiet --detach main
git merge --quiet --no-ff --no-edit branch
GITHUB_EVENT_NAME=pull_request
git update-ref refs/remotes/origin/main HEAD # would change a merge-base answer
run --no-merge
expect_code 0 "pull_request run"
expect_out "base:       $(git rev-parse main)" "pull_request base is HEAD^1"
expect_out "head:       $(git rev-parse branch)" "pull_request head"
expect_out "merge:      $(git rev-parse HEAD)" "pull_request merge"
unset GITHUB_EVENT_NAME

# On main itself the base is HEAD^1.
new_repo
git checkout --quiet main
echo "extra scope" >>work/tasks/T-0001-a/contract.md
commit scope-on-main
git update-ref refs/remotes/origin/main HEAD
run --no-merge
expect_code 1 "on main"
expect_out "base:       $(git rev-parse 'HEAD^1')" "on main base is HEAD^1"
expect_out "FAIL  5 contract-diff" "on main"

# Without origin/main the guard fails; it never silently picks another base.
new_repo
git update-ref -d refs/remotes/origin/main
run --no-merge
expect_code 1 "no origin/main"
expect_out "FAIL  5 contract-diff" "no origin/main"
expect_out "fetch-depth: 0" "no origin/main hint"

# --- usage ---
run --base no-such-ref
expect_code 2 "unknown base"
expect_out "not a commit: 'no-such-ref'" "unknown base"
run --base
expect_code 2 "--base without value"
run --bogus
expect_code 2 "unknown argument"

# --- interrupt during a step ---
new_repo
cat >scripts/work-check.test.sh <<EOF
#!/usr/bin/env bash
# Exits normally on SIGINT, as real suites with an INT trap do.
trap 'exit 1' INT
: >"$TMP/started"
sleep 20
EOF
commit slow
before=$(git rev-parse HEAD)
set -m # own process group, so SIGINT reaches it like Ctrl-C
"$BASH" scripts/ci-local >"$TMP/interrupt.log" 2>&1 &
pid=$!
set +m
i=0
while [ ! -f "$TMP/started" ] && [ "$i" -lt 60 ]; do
  sleep 1
  i=$((i + 1))
done
if [ "$(git worktree list | wc -l | tr -d ' ')" = 2 ]; then ok; else not_ok "interrupt: worktree exists mid-step"; fi
kill -INT "-$pid"
wait "$pid"
code=$?
out=$(cat "$TMP/interrupt.log")
expect_code 130 "interrupt"
expect_out "ci-local: interrupted" "interrupt"
expect_clean "interrupt"

echo "ci-local tests (bash $BASH_VERSION): $passed checks passed, $failed failed"
[ "$failed" -eq 0 ]
