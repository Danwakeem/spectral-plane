#!/usr/bin/env bash
# scripts/deploy-rollback with a stubbed wrangler (stands in for 'npx wrangler').
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/rollback-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/bin" "$TMP/state"
# State: one file per config holding the deployed version id.
cat >"$TMP/bin/npx" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$STUB_DIR/calls"
[ "$1 $2" = "--no-install wrangler" ] || exit 99
shift 2
config=''
args=("$@")
for i in "${!args[@]}"; do [ "${args[i]}" != --config ] || config=${args[i + 1]}; done
case "$1 ${2-}" in
  "deployments status")
    [ -f "$STUB_DIR/$config" ] || exit 1
    printf '{"id":"d","versions":[{"version_id":"%s","percentage":100}]}\n' "$(cat "$STUB_DIR/$config")"
    ;;
  rollback\ *)
    [ "$config" != "${STUB_FAIL-}" ] || exit 1
    [ "$config" = "${STUB_NOOP-}" ] || echo "$2" >"$STUB_DIR/$config"
    ;;
  *) exit 99 ;;
esac
STUB
chmod +x "$TMP/bin/npx"
export STUB_DIR="$TMP/state"

passed=0
failed=0
out=''
code=0
assert_that() { # assert_that LABEL TEST-COMMAND...
  local label=$1
  shift
  if "$@"; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $label (exit $code)"
    printf '%s\n' "$out" | sed 's/^/    /'
  fi
}
deployed() { echo "$2" >"$STUB_DIR/$1"; }
version() { cat "$STUB_DIR/$1"; }
rollbacks() { grep -c ' rollback ' "$STUB_DIR/calls"; }
reset_stubs() { rm -f "$STUB_DIR"/*; : >"$STUB_DIR/calls"; }
run() {
  out=$(PATH="$TMP/bin:$PATH" "$BASH" "$HERE/deploy-rollback" "$@" 2>&1)
  code=$?
}

reset_stubs
deployed api.json v1
export GITHUB_OUTPUT="$TMP/output"
: >"$GITHUB_OUTPUT"
run record api=api.json
assert_that "record succeeds" [ "$code" -eq 0 ]
assert_that "record writes the version" [ "$(cat "$GITHUB_OUTPUT")" = api_version=v1 ]
reset_stubs
: >"$GITHUB_OUTPUT"
run record api=api.json
assert_that "record fails without a deployment" [ "$code" -ne 0 ]
assert_that "record writes nothing on failure" [ ! -s "$GITHUB_OUTPUT" ]

# 1. api deployed and the smoke failed: back to the recorded version.
reset_stubs
deployed api.json v2
API_VERSION=v1 run rollback api=api.json
assert_that "rollback succeeds" [ "$code" -eq 0 ]
assert_that "api is on its recorded version" [ "$(version api.json)" = v1 ]
assert_that "one rollback of v1 for api" grep -q ' rollback v1 --config api.json --yes' "$STUB_DIR/calls"

# 2. Nothing deployed: no rollback attempted.
reset_stubs
deployed api.json v1
API_VERSION=v1 run rollback api=api.json
assert_that "unchanged succeeds" [ "$code" -eq 0 ]
assert_that "no rollback attempted" [ "$(rollbacks)" -eq 0 ]

# 3. Rollback failure is reported.
reset_stubs
deployed api.json v2
STUB_FAIL=api.json API_VERSION=v1 run rollback api=api.json
assert_that "failed rollback exits non-zero" [ "$code" -ne 0 ]
reset_stubs
deployed api.json v2
STUB_NOOP=api.json API_VERSION=v1 run rollback api=api.json
assert_that "rollback that changes nothing exits non-zero" [ "$code" -ne 0 ]
reset_stubs
deployed api.json v2
API_VERSION='' run rollback api=api.json
assert_that "no recorded version exits non-zero" [ "$code" -ne 0 ]

# Two Workers (Task B): one failure does not stop the other.
reset_stubs
deployed api.json v2
deployed view.json w2
STUB_FAIL=api.json API_VERSION=v1 VIEW_VERSION=w1 run rollback api=api.json view=view.json
assert_that "partial failure exits non-zero" [ "$code" -ne 0 ]
assert_that "the other Worker is still rolled back" [ "$(version view.json)" = w1 ]

echo "deploy-rollback.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
