#!/usr/bin/env bash
# Tests for clean-scratch. Everything happens in a temporary folder.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
SCRIPT=${CLEAN_SCRATCH:-$HERE/clean-scratch}
TMP=$(mktemp -d) || exit 1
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
for arg in '' . .. / T-1 T-00011 t-0001 T-0001/ T-0001/.. ../T-0001 'T-*' '*' "$TMP/outside" "$TMP/t/spectral-plane/T-0001" $'T-0001\n/'; do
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
check "refuses a linked base folder" refused T-0001

echo "clean-scratch.test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
