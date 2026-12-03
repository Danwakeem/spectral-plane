#!/usr/bin/env bash
# scripts/fresh against a stubbed 'git ls-remote'.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/fresh-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/bin"
cat >"$TMP/bin/git" <<'STUB'
#!/usr/bin/env bash
[ "$*" = "ls-remote origin refs/heads/main" ] || { echo "unexpected: git $*" >&2; exit 99; }
printf '%b' "${STUB_OUT-}"
exit "${STUB_CODE-0}"
STUB
chmod +x "$TMP/bin/git"

SHA=1111111111111111111111111111111111111111
OTHER=2222222222222222222222222222222222222222

passed=0
failed=0
# check LABEL STUB_OUT STUB_CODE ARG WANT_CODE WANT_OUTPUT_FILE
check() {
  local out code written
  : >"$TMP/output"
  out=$(STUB_OUT=$2 STUB_CODE=$3 GITHUB_OUTPUT="$TMP/output" PATH="$TMP/bin:$PATH" "$BASH" "$HERE/fresh" "$4" 2>&1)
  code=$?
  written=$(cat "$TMP/output")
  if [ "$code" -eq "$5" ] && [ "$written" = "$6" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1: exit $code, wrote '$written'; $out"
  fi
}

check "main is this commit" "$SHA\trefs/heads/main\n" 0 "$SHA" 0 "fresh=true"
check "main has moved" "$OTHER\trefs/heads/main\n" 0 "$SHA" 0 "fresh=false"
check "lookup errors" "" 128 "$SHA" 1 ""
check "lookup errors after output" "$SHA\trefs/heads/main\n" 128 "$SHA" 1 ""
check "no ref returned" "" 0 "$SHA" 1 ""
check "malformed output" "fatal: nope\n" 0 "$SHA" 1 ""
check "another ref" "$SHA\trefs/heads/other\n" 0 "$SHA" 1 ""
check "argument is not a commit id" "$SHA\trefs/heads/main\n" 0 main 1 ""

echo "fresh.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
