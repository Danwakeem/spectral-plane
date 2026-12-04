#!/usr/bin/env bash
# No function in any Bash file under scripts/ may be named like a command
# (LES-010): a lost or misspelt definition would silently run that command
# instead (macOS 'say' once read flag states aloud). Commands are only looked
# up, never run. SHADOW_PATH overrides the PATH they are looked up on.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/shadowing-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
LOOKUP="${SHADOW_PATH-$PATH}:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

# Commands this machine may not have, such as macOS ones on the Linux runner.
RISKY=' say open expect print log look osascript afplay shutdown reboot code reset kill mail write wall '

# defined FILE: prints the names of the functions FILE defines, in either syntax,
# "name ()" and "function name", anywhere a command can start. It reads text, so
# it also sees definitions inside strings and here-documents (stubs included).
defined() {
  local name='[A-Za-z0-9_][A-Za-z0-9_:.+@-]*' start='(^|[;&|({)]|(^|[[:space:]])(then|else|do))[[:space:]]*'
  sed '/^[[:space:]]*#/d' "$1" |
    grep -oE "${start}(function[[:space:]]+${name}|${name}[[:space:]]*\([[:space:]]*\))" |
    sed -E 's/[[:space:]]*\([[:space:]]*\)$//; s/.*[[:space:];&|({)]//' |
    LC_ALL=C sort -u
}

# bash_files DIR: every shell file under DIR, by shebang or .sh suffix.
bash_files() {
  local file first
  while IFS= read -r file; do
    first=''
    IFS= read -r first <"$file"
    case $file:$first in
      *.sh:* | *:'#!'*bash* | *:'#!'*/sh | *:'#!'*'env sh') printf '%s\n' "$file" ;;
    esac
  done < <(find "$1" -type f | LC_ALL=C sort)
}

# shadows DIR: "file: name" for each function there that names a command.
shadows() {
  local file name
  while IFS= read -r file; do
    while IFS= read -r name; do
      if [[ $RISKY == *" $name "* ]] || PATH="$LOOKUP" type -P -- "$name" >/dev/null; then
        echo "${file#"$1"/}: $name"
      fi
    done < <(defined "$file")
  done < <(bash_files "$1")
}

passed=0
failed=0
ok() { passed=$((passed + 1)); }
bad() {
  failed=$((failed + 1))
  echo "FAIL: $*"
}

# --- the repository ---

found=$(shadows "$HERE")
if [ -z "$found" ]; then ok; else bad "functions that shadow commands:"$'\n'"$found"; fi
# the scan reaches extensionless scripts, suites, and this file
files=$(bash_files "$HERE")
for file in agent-flags deploy-guard deploy-rollback.test.sh shadowing.test.sh work-check; do
  if [[ $'\n'"$files"$'\n' == *$'\n'"$HERE/$file"$'\n'* ]]; then ok; else bad "not scanned: $file"; fi
done

# --- fixtures: every definition form must be caught ---

# P keeps this file from defining the fixtures' names itself.
P='()'
F=function
# caught LABEL LINE: a script holding LINE is reported for 'grep'.
caught() {
  rm -rf "$TMP/case"
  mkdir -p "$TMP/case/sub"
  printf '#!/usr/bin/env bash\n%s\n' "$2" >"$TMP/case/sub/tool"
  if [ "$(shadows "$TMP/case")" = "sub/tool: grep" ]; then ok; else bad "missed $1: $2 -> $(shadows "$TMP/case")"; fi
}
caught "name()" "grep$P { :; }"
caught "indented, spaced" "  grep ( ) {"
caught "brace on the next line" "grep$P"$'\n{ :; }'
caught "subshell body" "grep$P ( : )"
caught "function name" "$F grep { :; }"
caught "function name()" "$F grep$P { :; }"
caught "indented function" $'\t'"$F  grep"$'\n{ :; }'
caught "after ;" "x=1; grep$P { :; }"
caught "after ; with function" "x=1; $F grep { :; }"
caught "after &&" "true && grep$P { :; }"
caught "inside a group" "{ grep$P { :; }; }"
caught "after then" "if true; then grep$P { :; }; fi"
caught "after else" "if true; then :; else $F grep { :; }; fi"
caught "nested one-liner" "outer_fn$P { grep$P { :; }; }"

# each name on the fixed list, even where the machine lacks the command
for name in $RISKY; do
  rm -rf "$TMP/case"
  mkdir "$TMP/case"
  printf '%s%s { :; }\n' "$name" "$P" >"$TMP/case/a.sh"
  if [ "$(LOOKUP=/nonexistent shadows "$TMP/case")" = "a.sh: $name" ]; then ok; else bad "fixed list: $name"; fi
done

# no false alarms; non-shell files are not scanned
rm -rf "$TMP/case"
mkdir "$TMP/case"
# shellcheck disable=SC2016 # literal script text
printf '#!/bin/sh\nspectral_helper%s { :; }\nfiles=%s\n# grep%s in a comment\nx=$(grep -c . f)\necho "a function of grep"\n' \
  "$P" "$P" "$P" >"$TMP/case/clean"
printf '#!/usr/bin/env python3\ngrep%s\n' "$P" >"$TMP/case/other.py"
if [ -z "$(shadows "$TMP/case")" ]; then ok; else bad "false alarm: $(shadows "$TMP/case")"; fi

echo "shadowing.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
