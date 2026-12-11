#!/usr/bin/env bash
# Behavioral tests for scripts/ci-local on temporary git repositories. The script
# under test runs with the same bash as this suite.
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
unset GITHUB_EVENT_NAME GITHUB_REF_NAME # set when this suite runs in Actions

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d) || exit 1
trap 'chmod -R u+rwx "$TMP" 2>/dev/null; rm -rf "$TMP"' EXIT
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
expect_out "not run: work-check.test.sh" "clean branch: a suite the branch does not touch is skipped"
expect_out "N/A  3 lint and tests (/bin/bash 3.x)" "clean branch" # opt-in only (FDN-008)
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
for tool in awk bash cat chmod cmp dd git grep mktemp rm sed sort tail tr wc; do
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

# A push is judged by its ref, not by where HEAD happens to be: a branch pushed
# at main's tip has changed nothing, even if main's last commit edited a contract.
new_repo
git checkout --quiet main
echo "extra scope" >>work/tasks/T-0001-a/contract.md
commit scope-on-main
git update-ref refs/remotes/origin/main HEAD
git checkout --quiet -b mirror-of-main
GITHUB_EVENT_NAME=push
GITHUB_REF_NAME=mirror-of-main
export GITHUB_EVENT_NAME GITHUB_REF_NAME
run --no-merge
expect_code 0 "branch push at main's tip"
expect_out "base:       $(git rev-parse HEAD)" "branch push at main's tip: merge-base"
GITHUB_REF_NAME=main
run --no-merge
expect_code 1 "push on main"
expect_out "base:       $(git rev-parse 'HEAD^1')" "push on main: HEAD^1"
unset GITHUB_EVENT_NAME GITHUB_REF_NAME
run --no-merge
expect_code 0 "local branch at main's tip"
run --no-merge --context main
expect_code 1 "--context main"
expect_out "FAIL  5 contract-diff" "--context main"
git checkout --quiet main
run --no-merge --context branch
expect_code 0 "--context branch"
run --no-merge --context bogus
expect_code 2 "unknown context"
run --context main
expect_code 2 "--context without --no-merge"

# --- cleanup of the temporary checkout ---
# readonly_suite [COMMAND]: a suite that leaves read-only and unreadable output,
# records where it ran, then runs COMMAND.
readonly_suite() {
  rm -f "$TMP/where"
  cat >scripts/work-check.test.sh <<EOF
#!/usr/bin/env bash
trap 'exit 1' INT
d=\$(mktemp -d ./out.XXXXXX) || exit 1
mkdir -p "\$d/readonly" "\$d/locked/inner"
: >"\$d/readonly/file"
: >"\$d/locked/inner/file"
chmod a-w "\$d/readonly/file" "\$d/readonly"
chmod 000 "\$d/locked"
pwd >"$TMP/where"
${1-}
EOF
  commit readonly
}
# expect_removed LABEL: the checkout the suite ran in no longer exists on disk.
expect_removed() {
  if [ -s "$TMP/where" ] && [ ! -e "$(cat "$TMP/where")" ]; then ok; else not_ok "$1: checkout left on disk"; fi
  expect_clean "$1"
}

new_repo
readonly_suite
run
expect_code 0 "read-only output"
expect_removed "read-only output"

new_repo
readonly_suite "exit 1"
run
expect_code 1 "read-only output, failing run"
expect_removed "read-only output, failing run"

new_repo
readonly_suite "sleep 20"
before=$(git rev-parse HEAD)
set -m
"$BASH" scripts/ci-local >"$TMP/interrupt.log" 2>&1 &
pid=$!
set +m
i=0
while [ ! -s "$TMP/where" ] && [ "$i" -lt 60 ]; do
  sleep 1
  i=$((i + 1))
done
kill -INT "-$pid"
wait "$pid"
code=$?
out=$(cat "$TMP/interrupt.log")
expect_code 130 "read-only output, interrupted"
expect_removed "read-only output, interrupted"

# If the checkout cannot be removed, a passing run must not report success.
new_repo
readonly_suite
mkdir "$TMP/badrm"
cat >"$TMP/badrm/rm" <<EOF
#!/usr/bin/env bash
# Refuses to remove the directory holding the checkout.
for a in "\$@"; do
  if [ -s "$TMP/where" ] && [ "\$a" -ef "\$(dirname "\$(cat "$TMP/where")")" ]; then
    echo "rm: \$a: refused" >&2
    exit 1
  fi
done
exec $(command -v rm) "\$@"
EOF
chmod +x "$TMP/badrm/rm"
before=$(git rev-parse HEAD)
out=$(PATH=$TMP/badrm:$PATH "$BASH" scripts/ci-local 2>&1)
code=$?
expect_code 1 "cleanup failure"
expect_out "FAIL: cleanup: could not remove" "cleanup failure"
if [ -s "$TMP/where" ]; then
  left=$(dirname "$(cat "$TMP/where")")
  chmod -R u+rwx "$left" 2>/dev/null
  rm -rf "$left"
fi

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

# --- product steps: the deploy guard and the Node checks ---
new_repo
run
expect_out "N/A  6 deploy guard" "no product yet"
expect_out "N/A  7 node (npm ci, check, test)" "no product yet"

# A stubbed npm records calls and fails the one named in NPM_FAIL.
# The stub scripts are written literally.
mkdir "$TMP/npmbin"
# shellcheck disable=SC2016
{
  echo '#!/usr/bin/env bash'
  echo 'echo "$*" >>"$NPM_LOG"'
  echo 'case $* in "${NPM_FAIL-none}"*) exit 1 ;; esac'
} >"$TMP/npmbin/npm"
chmod +x "$TMP/npmbin/npm"
export NPM_LOG="$TMP/npm.log"
saved_path=$PATH
PATH="$TMP/npmbin:$PATH"

new_repo
# shellcheck disable=SC2016
printf '#!/usr/bin/env bash\nexit "${GUARD_CODE:-0}"\n' >scripts/deploy-guard
echo '{}' >package.json
commit product
: >"$NPM_LOG"
run
expect_code 0 "product passes"
expect_out "PASS  6 deploy guard" "product passes"
expect_out "PASS  7 node (npm ci, check, test)" "product passes"
if [ "$(tr '\n' ';' <"$NPM_LOG")" = "ci --ignore-scripts --no-audit --no-fund;run check;test;run test:browser;" ]; then
  ok
else
  not_ok "npm is run as ci --ignore-scripts, check, test, test:browser"
fi
expect_clean "product passes"
export GUARD_CODE=1
fails "guard failure" "6 deploy guard"
unset GUARD_CODE
for call in ci "run check" test "run test:browser"; do
  export NPM_FAIL=$call
  fails "npm $call failure" "7 node (npm ci, check, test)"
  expect_out "ci-local: failed: npm $call" "npm $call failure: the silent command is named"
done
unset NPM_FAIL
git rm --quiet scripts/deploy-guard
commit "drop the guard"
fails "guard script deleted" "6 deploy guard"

# --- the two lanes: the Node checks run beside steps 2 to 6 ---
# The stubs meet on a named pipe, so each lane's finishing order is fixed without
# sleeps. They would hang if the lanes ran one after the other.
mkfifo "$TMP/gate"
new_lanes() { # new_lanes GUARD_BODY SUITE_BODY: a product repo with those stubs
  new_repo
  printf '#!/usr/bin/env bash\n%s\n' "$1" >scripts/deploy-guard
  printf '#!/usr/bin/env bash\n%s\n' "$2" >scripts/work-check.test.sh
  echo '{}' >package.json
  commit lanes
  : >"$NPM_LOG"
}
# npm stub: NPM_WAIT waits at the pipe before that call, NPM_SIGNAL opens it after.
# shellcheck disable=SC2016
{
  echo '#!/usr/bin/env bash'
  echo 'echo "$*" >>"$NPM_LOG"'
  echo '[ -n "${NPM_QUIET-}" ] || echo "npm output: $*"'
  echo '[ "$*" != "${NPM_WAIT-none}" ] || read -r _ <"$GATE"'
  echo '[ "$*" != "${NPM_SIGNAL-none}" ] || echo go >"$GATE"'
  echo 'case $* in "${NPM_FAIL-none}"*) exit 1 ;; esac'
} >"$TMP/npmbin/npm"
export GATE="$TMP/gate"
PATH="$TMP/npmbin:$PATH"
node_step="7 node (npm ci, check, test)"

# The Node lane finishes last (step 6, the last step beside it, releases it).
export NPM_WAIT="run test:browser"
# shellcheck disable=SC2016 # the stubs expand these
new_lanes 'echo go >"$GATE"' 'exit 0'
run
expect_code 0 "node lane last, passing"
expect_out "PASS  $node_step" "node lane last, passing"
expect_out "npm output: run test:browser" "node lane last: its output is printed"
expect_out "node checks took " "node lane last: its time is printed"
expect_clean "node lane last, passing"
export NPM_FAIL="run test:browser"
fails "node lane fails last" "$node_step"
expect_out "npm output: run test:browser" "node lane fails last: its output is printed"
export NPM_QUIET=1
fails "silent node lane fails last" "$node_step"
expect_out "ci-local: failed: npm run test:browser (exit 1)" "silent node lane fails last: named"
unset NPM_FAIL NPM_WAIT NPM_QUIET

# The shell lane finishes last: its suite waits for the Node lane's last call.
export NPM_SIGNAL="run test:browser"
# shellcheck disable=SC2016 # the stubs expand these
new_lanes 'exit 0' 'read -r _ <"$GATE"; exit 1'
fails "shell lane fails last" "2 tests (default bash)"
expect_out "ci-local: suite failed: scripts/work-check.test.sh" "shell lane fails last: the suite is named"
expect_out "PASS  $node_step" "shell lane fails last: node still passes"
export NPM_FAIL="run test:browser"
fails "both lanes fail" "$node_step"
expect_out "FAIL  2 tests (default bash)" "both lanes fail"
unset NPM_FAIL
# shellcheck disable=SC2016 # the stubs expand these
new_lanes 'exit 0' 'read -r _ <"$GATE"; exit 0'
export NPM_FAIL="run test:browser"
fails "node lane fails first" "$node_step"
expect_out "PASS  2 tests (default bash)" "node lane fails first"
unset NPM_FAIL NPM_SIGNAL

# A Node lane killed outright is a failure, not a missing result.
new_lanes 'exit 0' 'exit 0'
# shellcheck disable=SC2016 # the stubs expand these
echo 'kill -KILL "$PPID"' >>"$TMP/npmbin/npm"
fails "node lane killed" "$node_step"

# An interrupt stops the Node lane too, although it has its own process group.
# shellcheck disable=SC2016
{
  echo '#!/usr/bin/env bash'
  echo 'echo $$ >"$NPM_PID"'
  echo 'exec sleep 60'
} >"$TMP/npmbin/npm"
export NPM_PID="$TMP/npm.pid"
for mode in default no-merge; do
  new_lanes 'exit 0' "while [ ! -s \"$TMP/npm.pid\" ]; do sleep 1; done; : >\"$TMP/started\"; exec sleep 20"
  rm -f "$TMP/started" "$TMP/npm.pid"
  before=$(git rev-parse HEAD)
  set -m
  if [ "$mode" = default ]; then
    "$BASH" scripts/ci-local >"$TMP/interrupt.log" 2>&1 &
  else
    "$BASH" scripts/ci-local --no-merge >"$TMP/interrupt.log" 2>&1 &
  fi
  pid=$!
  set +m
  i=0
  while [ ! -f "$TMP/started" ] && [ "$i" -lt 60 ]; do
    sleep 1
    i=$((i + 1))
  done
  kill -INT "-$pid"
  wait "$pid"
  code=$?
  out=$(cat "$TMP/interrupt.log")
  expect_code 130 "interrupt with a Node lane ($mode)"
  if [ -s "$NPM_PID" ] && ! kill -0 "$(cat "$NPM_PID")" 2>/dev/null; then
    ok
  else
    not_ok "interrupt ($mode): the Node lane is still running"
  fi
  expect_clean "interrupt with a Node lane ($mode)"
done
PATH=$saved_path

# --- workflow YAML: every file under .github/workflows must parse ---
new_repo
run
expect_out "N/A  8 workflow YAML" "no workflows"

# The real deploy workflow, under a name that does not start the product steps.
# shellcheck disable=SC2016 # the workflow lines are literal
fixed_line='echo '\''skipped: `main` has moved to another commit'\'' >> "$GITHUB_STEP_SUMMARY"'
new_repo
mkdir -p .github/workflows
cp "$HERE/../.github/workflows/deploy.yml" .github/workflows/copy.yml
commit workflows
run
expect_code 0 "the real deploy workflow parses"
expect_out "PASS  8 workflow YAML" "the real deploy workflow parses"

# Restore the original line 35, which GitHub rejected: a plain scalar with ': '.
content=$(cat .github/workflows/copy.yml)
broken=${content/"run: |"$'\n'"          $fixed_line"/"run: $fixed_line"}
if [ "$broken" != "$content" ]; then ok; else not_ok "fixture: the original line was not restored"; fi
printf '%s\n' "$broken" >.github/workflows/copy.yml
commit "original line 35"
fails "original line 35" "8 workflow YAML"
expect_out "mapping values are not allowed" "original line 35"

# Both extensions, any position among valid files, and later documents.
for bad in 'a.yml|on: [push' 'z.yaml|run: echo "a: b' 'm.yml|a: 1
---
b: c: d'; do
  new_repo
  mkdir -p .github/workflows
  echo 'on: push' >.github/workflows/b-valid.yml
  printf '%s\n' "${bad#*|}" >".github/workflows/${bad%%|*}"
  commit "bad ${bad%%|*}"
  fails "invalid ${bad%%|*}" "8 workflow YAML"
  expect_out "${bad%%|*}" "invalid ${bad%%|*}: names the file"
done

# --- step 11: the review gate ---
gate="11 review gate"
t=work/tasks/T-0002-b
# The shellcheck step is covered above; a stub keeps these runs short.
mkdir "$TMP/stubbin"
printf '#!/usr/bin/env bash\nexit 0\n' >"$TMP/stubbin/shellcheck"
chmod +x "$TMP/stubbin/shellcheck"
saved_path=$PATH
PATH="$TMP/stubbin:$PATH"
# gated_repo: new_repo whose branch holds a task T-0002 reviewed and set to done.
gated_repo() {
  new_repo
  mkdir -p "$t"
  contract | sed 's/^id: .*/id: T-0002/;s/^status: .*/status: in-review/' >"$t/contract.md"
  echo "done" >"$t/result.md"
  commit "T-0002: work"
  reviewed=$(git rev-parse HEAD)
  printf -- '---\nverdict: pass\nmodel: test\nreviewed_head: %s\n---\n' "$reviewed" >"$t/verification.md"
  sed 's/^status: .*/status: done/' "$t/contract.md" >c && mv c "$t/contract.md"
  commit "T-0002: verification"
}

new_repo
run
expect_code 0 "no task changed"
expect_out "N/A  $gate" "no task changed"
expect_out "the branch changes no task directory" "no task changed"

new_repo
echo note >work/tasks/T-0001-a/result.md
commit "task not done"
echo more >>other.txt
commit more
run
expect_code 0 "task not done"
expect_out "T-0001 is 'in-progress', not done; review-gate not applied" "task not done"

gated_repo
run
expect_code 0 "reviewed task"
expect_out "PASS  $gate" "reviewed task"
expect_out "merge: owner (merge_policy is 'owner')" "merge: owner is printed, not a failure"
expect_clean "reviewed task"
run --no-merge
expect_code 0 "reviewed task, local --no-merge"
expect_out "PASS  $gate" "reviewed task, local --no-merge"
expect_clean "reviewed task, local --no-merge"

echo sneaky >>other.txt
commit "after review"
fails "file changed after review" "$gate"
expect_out "other.txt: changed after the reviewed commit" "file changed after review: named"
run --no-merge
expect_code 1 "file changed after review, --no-merge"
expect_out "FAIL  $gate" "file changed after review, --no-merge"
expect_clean "file changed after review, --no-merge"

# A pull_request run judges the PR head, not GitHub's merge commit: main moving
# on after the review is not a change to the PR.
gated_repo
git checkout --quiet main
echo main >>file.txt
commit main-moves
git update-ref refs/remotes/origin/main HEAD
git checkout --quiet --detach main
git merge --quiet --no-ff --no-edit branch
export GITHUB_EVENT_NAME=pull_request
run --no-merge
expect_code 0 "pull_request: main moved after review"
expect_out "PASS  $gate" "pull_request: main moved after review"
expect_clean "pull_request: main moved after review"
git checkout --quiet branch
echo sneaky >>other.txt
commit "after review"
git checkout --quiet --detach main
git merge --quiet --no-ff --no-edit branch
run --no-merge
expect_code 1 "pull_request: changed after review"
expect_out "other.txt: changed after the reviewed commit" "pull_request: changed after review"
# A pull_request run without a merge commit cannot find the head: fail.
git checkout --quiet main
run --no-merge
expect_code 1 "pull_request without a merge commit"
expect_out "FAIL  $gate" "pull_request without a merge commit"
unset GITHUB_EVENT_NAME

# A push run judges the pushed commit, even when it is itself a merge of main.
gated_repo
git checkout --quiet main
echo main >>file.txt
commit main-moves
git update-ref refs/remotes/origin/main HEAD
git checkout --quiet branch
git merge --quiet --no-ff --no-edit main
export GITHUB_EVENT_NAME=push GITHUB_REF_NAME=branch
run --no-merge
expect_code 1 "push: main merged in after review"
expect_out "file.txt: changed after the reviewed commit" "push: main merged in after review"
# After the squash merge there is no PR left, and reviewed_head is gone.
export GITHUB_REF_NAME=main
git checkout --quiet main
git merge --quiet --squash branch >/dev/null
commit squashed
git update-ref refs/remotes/origin/main HEAD
run --no-merge
expect_code 0 "push on main"
expect_out "N/A  $gate" "push on main"
expect_out "no pull request to gate" "push on main: says why"
unset GITHUB_EVENT_NAME GITHUB_REF_NAME

# Every changed task is gated, not just the first.
gated_repo
echo more >>work/tasks/T-0001-a/contract.md
sed 's/^status: .*/status: done/' work/tasks/T-0001-a/contract.md >c && mv c work/tasks/T-0001-a/contract.md
echo "done" >work/tasks/T-0001-a/result.md
commit "another done task, unverified"
run --no-merge
expect_code 1 "two tasks"
expect_out "work/tasks/T-0001-a/verification.md: missing" "two tasks: the first"
expect_out "work/tasks/T-0001-a/contract.md: changed after the reviewed commit" "two tasks: the second"

# Without origin/main the gate fails; it never reports that there is nothing to do.
gated_repo
git update-ref -d refs/remotes/origin/main
run --no-merge
expect_code 1 "gate without origin/main"
expect_out "FAIL  $gate" "gate without origin/main"

# A directory work-check could confuse with another task is refused.
gated_repo
cp -R "$t" work/tasks/T-0002extra
commit "odd name"
run --no-merge
expect_code 1 "odd task directory name"
expect_out "work/tasks/T-0002extra: not named" "odd task directory name"

gated_repo
git mv "$t" kept
ln -s ../../kept "$t"
commit "symlinked task"
run --no-merge
expect_code 1 "symlinked task directory"
expect_out "$t: a task directory must not be a symlink" "symlinked task directory"

# A done task that is renamed or removed is still found.
gated_repo
git mv "$t" work/tasks/T-0002-c
sed 's/^reviewer: .*/reviewer: none/' work/tasks/T-0002-c/contract.md >c && mv c work/tasks/T-0002-c/contract.md
git rm -qf work/tasks/T-0002-c/verification.md
echo sneaky >>other.txt
commit "renamed, review dropped"
run --no-merge
expect_code 1 "renamed task, reviewer none"
expect_out "the reviewer changed in a task whose directory was renamed" "renamed task, reviewer none"

# Added and removed on the branch: the net diff has no trace of it.
gated_repo
git rm -qr "$t"
echo keep >work/tasks/.keep
commit "task removed"
run --no-merge
expect_code 1 "branch-added done task removed"
expect_out "FAIL  $gate" "branch-added done task removed"
expect_out "its record has been removed" "branch-added done task removed"

new_repo
echo keep >work/tasks/.keep
commit "not a task"
run --no-merge
expect_out "the changed paths under work/tasks/ belong to no task" "a file directly under work/tasks"
expect_out "PASS  $gate" "a file directly under work/tasks"

# An unfinished task with a space in its directory name is left alone.
new_repo
mkdir "work/tasks/T-0003-review gate"
contract | sed 's/^id: .*/id: T-0003/;s/^status: .*/status: in-review/' >"work/tasks/T-0003-review gate/contract.md"
echo "done" >"work/tasks/T-0003-review gate/result.md"
commit "space in the name"
run --no-merge
expect_code 0 "space in a task directory name"
expect_out "T-0003 is 'in-review', not done; review-gate not applied" "space in a task directory name"
PATH=$saved_path

echo "ci-local tests (bash $BASH_VERSION): $passed checks passed, $failed failed"
[ "$failed" -eq 0 ]
