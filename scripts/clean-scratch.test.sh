#!/usr/bin/env bash
# Tests for clean-scratch. Everything happens in a temporary folder.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT=${CLEAN_SCRATCH:-$HERE/clean-scratch}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/clean-scratch.XXXXXX") && TMP=$(cd -P "$TMP" && pwd -P) || exit 1
trap 'find "$TMP" -type d -exec chmod u+rwx {} \; ; rm -rf "$TMP"' EXIT
pass=0 fail=0
check() { # LABEL COMMAND...
  local label=$1
  shift
  if "$@"; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL: $label"; fi
}
mode() { find "$1" -prune -perm "$2" | grep -q .; }
gone() { [ ! -e "$1" ] && [ ! -L "$1" ]; }
run() { TMPDIR="$TMP/t" "$BASH" "$SCRIPT" "$@" >"$TMP/out" 2>&1; }
refused() { ! run "$@" && [ -f "$TMP/t/spectral-plane/T-0001/keep" ]; }

# A fresh tree: the target, a sibling task, and an outside folder it links to.
fresh() {
  find "$TMP" -type d -exec chmod u+rwx {} \;
  rm -rf "$TMP/t" "$TMP/outside"
  mkdir -p "$TMP/t/spectral-plane/T-0001/a/b" "$TMP/t/spectral-plane/T-0002" "$TMP/outside/dir"
  touch "$TMP/t/spectral-plane/T-0001/keep" "$TMP/t/spectral-plane/T-0001/a/b/file" \
    "$TMP/t/spectral-plane/T-0002/file" "$TMP/outside/dir/file"
  chmod 400 "$TMP/outside/dir/file"
  chmod 500 "$TMP/outside/dir"
}

fresh
ln -s "$TMP/outside/dir" "$TMP/t/spectral-plane/T-0001/link"
ln "$TMP/outside/dir/file" "$TMP/t/spectral-plane/T-0001/hard"
chmod 000 "$TMP/t/spectral-plane/T-0001/a/b"
chmod 000 "$TMP/t/spectral-plane/T-0001/a"
check "removes a tree with locked folders" run T-0001
check "the target is gone" gone "$TMP/t/spectral-plane/T-0001"
check "a sibling task is kept" test -f "$TMP/t/spectral-plane/T-0002/file"
check "a linked folder is kept, with its mode" mode "$TMP/outside/dir" 500
check "a hard-linked file keeps its mode" mode "$TMP/outside/dir/file" 400
check "a missing target is fine" run T-0001

fresh
chmod 000 "$TMP/t/spectral-plane/T-0001"
check "removes a locked task folder" run T-0001
check "the locked task folder is gone" gone "$TMP/t/spectral-plane/T-0001"

fresh
chmod 000 "$TMP/t/spectral-plane"
locked_base() { ! run T-0001; }
check "a locked base folder is an error, not 'nothing there'" locked_base
chmod 600 "$TMP/t/spectral-plane"
check "a base folder that cannot be searched is an error too" locked_base
chmod 700 "$TMP/t/spectral-plane"
check "the task under a locked base folder is kept" test -f "$TMP/t/spectral-plane/T-0001/keep"

fresh
odd=$TMP/t/spectral-plane/T-0001
touch "$odd/-rf" "$odd/a b" "$odd/"$'new\nline' "$odd/.hidden" "$odd/*"
check "removes odd file names" run T-0001
check "odd file names are gone" gone "$odd"
check "a sibling survives odd file names" test -f "$TMP/t/spectral-plane/T-0002/file"

# $(...) strips a final newline: "t\n" must not become "t".
fresh
mkdir -p "$TMP/t"$'\n'"/spectral-plane/T-0001"
newline() { ! TMPDIR="$TMP/t"$'\n' "$BASH" "$SCRIPT" T-0001 >/dev/null 2>&1; }
check "refuses a TMPDIR ending in a newline" newline
ln -s "$TMP/t"$'\n' "$TMP/to-newline"
linked_newline() { ! TMPDIR="$TMP/to-newline" "$BASH" "$SCRIPT" T-0001 >/dev/null 2>&1; }
check "refuses a TMPDIR that resolves to one" linked_newline
check "the folder without the newline is kept" test -f "$TMP/t/spectral-plane/T-0001/keep"
relative() { ! (cd "$TMP" && TMPDIR=t "$BASH" "$SCRIPT" T-0001 >/dev/null 2>&1); }
check "refuses a relative TMPDIR" relative

touch "$TMP/t/spectral-plane/T-0004"
chmod 400 "$TMP/t/spectral-plane/T-0004"
check "refuses a file" refused T-0004
check "the file keeps its mode" mode "$TMP/t/spectral-plane/T-0004" 400
check "the file is kept" test -f "$TMP/t/spectral-plane/T-0004"

fresh
mkdir "$TMP/t/spectral-plane/T-0001-review"
touch "$TMP/t/spectral-plane/T-0001-review/file"
check "removes a T-NNNN-review folder" run T-0001-review
check "the review folder is gone" gone "$TMP/t/spectral-plane/T-0001-review"
check "the task's own folder is kept beside it" test -f "$TMP/t/spectral-plane/T-0001/keep"

fresh
for arg in T-0001-reviews T-0001-review/ T-0001--review T-0001-Review '' . .. / T-1 T-00011 t-0001 T-0001/ T-0001/.. ../T-0001 'T-*' '*' "$TMP/outside" "$TMP/t/spectral-plane/T-0001" $'T-0001\n/'; do
  check "refuses the argument '$arg'" refused "$arg"
done
check "refuses no argument" refused
check "refuses two arguments" refused T-0001 T-0002
no_tmpdir() { ! env -u TMPDIR "$BASH" "$SCRIPT" T-0001 >/dev/null 2>&1; }
check "refuses an unset TMPDIR" no_tmpdir
empty_tmpdir() { ! TMPDIR='' "$BASH" "$SCRIPT" T-0001 >/dev/null 2>&1; }
check "refuses an empty TMPDIR" empty_tmpdir

ln -s "$TMP/outside/dir" "$TMP/t/spectral-plane/T-0003"
check "refuses a linked target" refused T-0003
check "the linked target's folder is kept" mode "$TMP/outside/dir" 500
mv "$TMP/t/spectral-plane" "$TMP/t/real"
ln -s real "$TMP/t/spectral-plane"
chmod 500 "$TMP/t/real/T-0001"
check "refuses a linked base folder" refused T-0001
check "the task behind a linked base folder keeps its mode" mode "$TMP/t/real/T-0001" 500

echo "clean-scratch.test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
