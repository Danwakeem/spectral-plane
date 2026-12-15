#!/usr/bin/env bash
# No function in any Bash file under scripts/ may be named like a command
# (LES-010): a lost or misspelt definition would silently run that command
# instead (macOS 'say' once read flag states aloud). The runtime control is the
# stub-only PATH of the suites; this is defence in depth. Bash itself parses each
# file ('--pretty-print', Bash 5.2+), which runs nothing, and commands are only
# looked up. SHADOW_PATH overrides the PATH they are looked up on.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/shadowing-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
LOOKUP="${SHADOW_PATH-$PATH}:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

# Commands this machine may not have, such as macOS ones on the Linux runner.
RISKY=' say open expect print log look osascript afplay shutdown reboot code reset kill mail write wall '

# defined FILE: prints the names of the functions FILE defines; fails if Bash
# cannot parse it. In Bash's own rendering every definition, however it was
# written and wherever it stands, is "[function ]name () " at the end of a line.
# Code held in strings, backquotes or here-documents is data and is not parsed.
defined() {
  local out line
  out=$(env -u BASH_ENV "$BASH" --norc --pretty-print "$1" 2>/dev/null) || return 1
  while IFS= read -r line; do
    [[ $line == *' () ' ]] || continue
    line=${line%' () '}
    line=${line##* }
    printf '%s\n' "${line##*(}" # "$(name" inside a substitution
  done <<<"$out"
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

# commands NAME...: prints each NAME that is a command: on the fixed list, or
# known to 'command -v' in a clean shell (so that this file's own functions do
# not count).
commands() {
  local name
  for name in "$@"; do
    if [[ $RISKY == *" $name "* ]]; then
      printf '%s\n' "$name"
    else
      # shellcheck disable=SC2016 # expanded by the clean shell
      env -i PATH="$LOOKUP" "$BASH" --norc -c 'command -v -- "$1" >/dev/null && printf "%s\n" "$1"' _ "$name"
    fi
  done
}

# shadows DIR: "file: name" for each function there that names a command, and a
# line for each file that cannot be parsed.
shadows() {
  local file names name
  while IFS= read -r file; do
    names=$(defined "$file") || {
      echo "${file#"$1"/}: cannot parse"
      continue
    }
    # shellcheck disable=SC2046 # one name per word
    while IFS= read -r name; do
      [ -z "$name" ] || echo "${file#"$1"/}: $name"
    done < <(commands $(LC_ALL=C sort -u <<<"$names"))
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
for file in agent-publish deploy-guard deploy-rollback.test.sh shadowing.test.sh work-check; do
  if [[ $'\n'"$files"$'\n' == *$'\n'"$HERE/$file"$'\n'* ]]; then ok; else bad "not scanned: $file"; fi
done

# --- fixtures: every definition must be caught ---

# case_file LINE: a directory holding one script with LINE.
case_file() {
  rm -rf "$TMP/case"
  mkdir -p "$TMP/case/sub"
  printf '#!/usr/bin/env bash\n%s\n' "$1" >"$TMP/case/sub/tool"
}
# caught LABEL LINE: a script holding LINE is reported for 'grep'.
caught() {
  case_file "$2"
  if [ "$(shadows "$TMP/case")" = "sub/tool: grep" ]; then ok; else bad "missed $1: $2 -> $(shadows "$TMP/case")"; fi
}
caught "name()" 'grep() { :; }'
caught "indented, spaced" '  grep ( ) { :; }'
caught "brace on the next line" $'grep()\n{ :; }'
caught "subshell body" 'grep() ( : )'
caught "other compound body" 'grep() if true; then :; fi'
caught "function name" 'function grep { :; }'
caught "function name()" 'function grep() { :; }'
caught "if condition" 'if grep() { :; }; then :; fi'
caught "while condition" 'while function grep { :; }; false; do :; done'
caught "until condition" 'until grep() { true; }; do :; done'
caught "elif condition" 'if false; then :; elif grep() { :; }; then :; fi'
caught "name() after other code" 'x=1; grep() { :; }; y=2'
caught "function after other code" 'x=1; function grep { :; }; y=2'
caught "name() after &&" 'true && grep() { :; }'
caught "function after ||" 'false || function grep { :; }'
caught "after !" '! grep() { :; }'
caught "in a group in a pipeline" '{ grep() { :; }; } | cat'
caught "in a subshell" '( grep() { :; } )'
caught "in a case arm" 'case x in y) grep() { :; } ;; esac'
caught "in a loop" 'for i in 1; do function grep { :; }; done'
caught "nested" 'outer_fn() { grep() { :; }; }'
# shellcheck disable=SC2016 # literal script text
caught "in a substitution" 'v=$(grep() { :; }; grep)'
caught "in a process substitution" 'cat <(function grep { :; })'
caught "with a redirection" 'grep() { :; } >/dev/null'

# parsing runs nothing
# shellcheck disable=SC2016 # literal script text
case_file 'touch ran; x=$(touch ran); y=`touch ran`; cat <(touch ran) >ran; trap "touch ran" EXIT; : ${z:-$(touch ran)}'
(cd "$TMP/case" && shadows "$TMP/case" >/dev/null)
if [ -z "$(find "$TMP/case" -name ran)" ]; then ok; else bad "parsing a script ran it"; fi

# a file Bash cannot parse is never passed over
case_file 'grep() {'
if [ "$(shadows "$TMP/case")" = "sub/tool: cannot parse" ]; then ok; else bad "unparsable file: $(shadows "$TMP/case")"; fi

# a builtin is a command too
case_file 'read() { :; }'
if [ "$(LOOKUP=/nonexistent shadows "$TMP/case")" = "sub/tool: read" ]; then ok; else bad "builtin name"; fi

# each name on the fixed list, even where the machine lacks the command
for name in $RISKY; do
  rm -rf "$TMP/case"
  mkdir "$TMP/case"
  printf '%s() { :; }\n' "$name" >"$TMP/case/a.sh"
  if [ "$(LOOKUP=/nonexistent shadows "$TMP/case")" = "a.sh: $name" ]; then ok; else bad "fixed list: $name"; fi
done

# no false alarms; non-shell files are not scanned
rm -rf "$TMP/case"
mkdir "$TMP/case"
# shellcheck disable=SC2016 # literal script text
printf '%s\n' '#!/bin/sh' 'spectral_helper() { :; }' 'files=()' '# grep() { :; }' 'x=$(grep -c . f)' \
  'echo "grep() { :; }; a function of grep"' >"$TMP/case/clean"
printf '#!/usr/bin/env python3\ngrep()\n' >"$TMP/case/other.py"
if [ -z "$(shadows "$TMP/case")" ]; then ok; else bad "false alarm: $(shadows "$TMP/case")"; fi

echo "shadowing.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
