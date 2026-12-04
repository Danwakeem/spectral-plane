#!/usr/bin/env bash
# scripts/agent-flags against a stubbed curl: no network, and never a real key.
# HOME and SPECTRAL_POSTHOG_KEY_FILE always point into the temporary directory.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/agent-flags-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/bin" "$TMP/home"
cat >"$TMP/bin/curl" <<'STUB'
#!/usr/bin/env bash
# Records one call; answers from STUB_BODY / STUB_STATUS (GET lookups from STUB_LIST).
printf '%s\n' "$@" >>"$STUB_DIR/argv"
cat >>"$STUB_DIR/stdin"
method='' data='' url=''
while [ $# -gt 0 ]; do
  case $1 in
    -X) method=$2; shift ;;
    --data) data=$2; shift ;;
    https://* | http://*) url=$1 ;;
  esac
  shift
done
printf '%s %s %s\n' "$method" "$url" "$data" >>"$STUB_DIR/calls"
if [ -n "${STUB_EXIT-}" ]; then
  echo "curl: (7) failed near ${STUB_BODY-}" >&2
  exit "$STUB_EXIT"
fi
if [ "$method" = GET ] && [ -n "${STUB_LIST-}" ]; then
  printf '%s\n200' "$STUB_LIST"
else
  printf '%s\n%s' "${STUB_BODY-}" "${STUB_STATUS-200}"
fi
STUB
chmod +x "$TMP/bin/curl"

KEY=phx_TESTONLY_abcdefghijklmnop
# key_file PATH [PROJECT_JSON [HOST_JSON]]: a 0600 fixture in the real file's shape.
key_file() {
  printf '{"personal_api_key":"%s","project_id":%s,"host":%s}\n' \
    "$KEY" "${2-27169}" "${3-\"https://us.posthog.com\"}" >"$1"
  chmod 600 "$1"
}
key_file "$TMP/key.json"
BASE=https://us.posthog.com/api/projects/27169/feature_flags/
LIST='{"results":[{"id":7,"key":"spectral-example-two","active":true,"filters":{}},{"id":5,"key":"spectral-example","active":false,"filters":{"groups":[]}},{"id":9,"key":"founders-flag","active":true,"filters":{}}],"next":null}'

passed=0
failed=0
ok() { passed=$((passed + 1)); }
bad() {
  failed=$((failed + 1))
  echo "FAIL: $*"
}

out='' code=0
# run ARGS...: with a fresh call log. Callers set STUB_* and KEY_FILE.
run() {
  rm -f "$TMP/argv" "$TMP/stdin" "$TMP/calls"
  : >"$TMP/calls"
  out=$(HOME="$TMP/home" SPECTRAL_POSTHOG_KEY_FILE="${KEY_FILE-$TMP/key.json}" STUB_DIR="$TMP" \
    STUB_BODY="${STUB_BODY-}" STUB_STATUS="${STUB_STATUS-200}" STUB_LIST="${STUB_LIST-}" STUB_EXIT="${STUB_EXIT-}" \
    PATH="$TMP/bin:$PATH" "$BASH" ${BASH_FLAGS:+"$BASH_FLAGS"} "$HERE/agent-flags" "$@" 2>&1)
  code=$?
  # Checked after every run: no key in output (a partial one counts) or in argv.
  case $out in
    *"${KEY:0:12}"*) bad "key in output of: $*" ;;
  esac
  if grep -qF -- "${KEY:0:12}" "$TMP/argv" 2>/dev/null; then bad "key in curl argv of: $*"; fi
}

# expect LABEL CODE OUTPUT_SUBSTRING
expect() {
  if [ "$code" -eq "$2" ] && [[ $out == *"$3"* ]]; then ok; else bad "$1: exit $code: $out"; fi
}
# calls LABEL LINE...: exactly these requests, in order ("METHOD URL JSON").
calls() {
  local label=$1 want
  shift
  want=$([ $# -eq 0 ] || printf '%s\n' "$@")
  if [ "$(cat "$TMP/calls")" = "$want" ]; then ok; else bad "$label: requests: $(cat "$TMP/calls")"; fi
}
# refused LABEL CODE MESSAGE ARGS...: fails and sends nothing.
refused() {
  local label=$1 want=$2 message=$3
  shift 3
  run "$@"
  expect "$label" "$want" "$message"
  calls "$label sends nothing"
}

# --- create is always off ---

OFF='{"groups":[{"properties":[],"rollout_percentage":0}]}'
STUB_BODY='{"id":5,"key":"spectral-example","active":false}' STUB_STATUS=201 run create spectral-example
expect "create" 0 "created spectral-example (off)"
calls "create sends active false and 0%" \
  "POST $BASE {\"key\":\"spectral-example\",\"name\":\"created by scripts/agent-flags\",\"active\":false,\"filters\":$OFF}"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "key is not passed on stdin"; fi
if [ "$(head -n 1 "$TMP/argv")" = -q ]; then ok; else bad "curl may read .curlrc: -q is not first"; fi

STUB_BODY='{"id":5,"key":"spectral-example","active":true}' run create spectral-example
expect "create that came back on is an error" 1 "did not confirm"

for extra in --active "100" "--active=true"; do
  refused "create takes no option $extra" 2 "Usage" create spectral-example "$extra"
done

# --- the other verbs ---

STUB_LIST=$LIST run list
expect "list" 0 $'spectral-example\tinactive'
if [[ $out != *founders-flag* ]]; then ok; else bad "list shows an unprefixed flag"; fi
calls "list" "GET $BASE?limit=200 "

STUB_LIST=$LIST STUB_BODY='{}' run target spectral-example e2e agent:claude
expect "target" 0 "on for: e2e agent:claude"
calls "target replaces conditions with exactly those ids" \
  "GET $BASE?search=spectral-example&limit=200 " \
  "PATCH ${BASE}5/ {\"active\":true,\"filters\":{\"groups\":[{\"rollout_percentage\":100,\"properties\":[{\"key\":\"distinct_id\",\"type\":\"person\",\"operator\":\"exact\",\"value\":[\"e2e\",\"agent:claude\"]}]}]}}"

STUB_LIST=$LIST STUB_BODY='{}' run rollout spectral-example 100
expect "rollout 100" 0 "on for everyone"
calls "rollout 100" "GET $BASE?search=spectral-example&limit=200 " \
  "PATCH ${BASE}5/ {\"active\":true,\"filters\":{\"groups\":[{\"properties\":[],\"rollout_percentage\":100}]}}"

STUB_LIST=$LIST STUB_BODY='{}' run rollout spectral-example 0
expect "rollout 0" 0 "off for everyone"
calls "rollout 0" "GET $BASE?search=spectral-example&limit=200 " "PATCH ${BASE}5/ {\"active\":false,\"filters\":$OFF}"

STUB_LIST=$LIST STUB_BODY='{}' run delete spectral-example
expect "delete" 0 "deleted spectral-example"
calls "delete" "GET $BASE?search=spectral-example&limit=200 " "PATCH ${BASE}5/ {\"deleted\":true}"

STUB_LIST=$LIST run delete spectral-missing
expect "unknown flag" 1 "not found"
calls "unknown flag changes nothing" "GET $BASE?search=spectral-missing&limit=200 "

# --- refusals: nothing is sent ---

for verb in enable update get purge "" ; do
  refused "verb '$verb'" 1 "verbs are list" "$verb"
done
refused "no verb" 2 "Usage"

for name in founders-flag spectral spectral- Spectral-x xspectral-a 'spectral-a/../9' 'spectral-a&x=1' 'spectral-A'; do
  refused "create $name" 1 "must be 'spectral-'" create "$name"
done
refused "target unprefixed" 1 "must be 'spectral-'" target founders-flag e2e
refused "rollout unprefixed" 1 "must be 'spectral-'" rollout founders-flag 100
refused "delete unprefixed" 1 "must be 'spectral-'" delete founders-flag

for id in guest someone@example.com 'agent:' 'agent:a"b'; do
  refused "target id $id" 1 "distinct ids are" target spectral-example "$id"
done
refused "partial rollout" 1 "rollout is 100" rollout spectral-example 50

refused "--project other" 1 "only PostHog project 27169" --project 1 list
refused "--project=other" 1 "only PostHog project 27169" --project=271690 list
refused "--project empty" 1 "only PostHog project 27169" --project "" list
STUB_LIST=$LIST run --project 27169 list
expect "--project 27169 is accepted" 0 spectral-example

for project in 1 '"99"' '"27169"' null; do
  key_file "$TMP/other.json" "$project"
  KEY_FILE="$TMP/other.json" refused "key file project $project" 1 "project_id is not 27169" list
done
for host in '"https://eu.posthog.com"' '"https://us.i.posthog.com"' '"http://us.posthog.com"' '"https://us.posthog.com.evil.example"' null; do
  key_file "$TMP/host.json" 27169 "$host"
  KEY_FILE="$TMP/host.json" refused "key file host $host" 1 "host is not https://us.posthog.com" list
done
printf '{"personal_api_key":"%s","host":"https://us.posthog.com"}' "$KEY" >"$TMP/noproject.json"
chmod 600 "$TMP/noproject.json"
KEY_FILE="$TMP/noproject.json" refused "key file without project_id" 1 "project_id is not" list
printf '{"personal_api_key":"%s","project_id":27169}' "$KEY" >"$TMP/nohost.json"
chmod 600 "$TMP/nohost.json"
KEY_FILE="$TMP/nohost.json" refused "key file without host" 1 "host is not" list

for mode in 640 604 644 660 666; do
  key_file "$TMP/mode.json"
  chmod "$mode" "$TMP/mode.json"
  KEY_FILE="$TMP/mode.json" refused "key file mode $mode" 1 "group- or world-readable" list
done
ln -s "$TMP/mode.json" "$TMP/link.json"
KEY_FILE="$TMP/link.json" refused "symlink to a readable key file" 1 "group- or world-readable" list
for mode in 600 400; do
  key_file "$TMP/private$mode.json"
  chmod "$mode" "$TMP/private$mode.json"
  KEY_FILE="$TMP/private$mode.json" STUB_LIST=$LIST run list
  expect "key file mode $mode is accepted" 0 spectral-example
done

# --- the key never appears (run() checks every output and argv) ---

STUB_STATUS=401 STUB_BODY="{\"detail\":\"bad key $KEY\"}" run list
expect "HTTP error echoing the key" 1 "HTTP 401: {\"detail\":\"bad key [redacted]\"}"
long=$(printf '%0485d' 0) # puts 15 characters of the key before the 500 cut
STUB_STATUS=500 STUB_BODY="$long$KEY" run create spectral-example
expect "key straddling the truncation" 1 "HTTP 500"
STUB_EXIT=7 STUB_BODY="$KEY" run list
expect "curl failure echoing the key" 1 "[redacted]"
STUB_LIST="{\"results\":[{\"id\":1,\"key\":\"spectral-x\",\"active\":true,\"filters\":{\"groups\":[\"$KEY\"]}}]}" run list
expect "success output echoing the key" 0 "[redacted]"
STUB_LIST="not json $KEY" run list
expect "unparseable list" 1 "unexpected response"

printf '{"personal_api_key":"%s"' "$KEY" >"$TMP/broken.json"
chmod 600 "$TMP/broken.json"
KEY_FILE="$TMP/broken.json" refused "broken key file" 1 "not JSON" list
printf '{"api":"%s"}' "$KEY" >"$TMP/field.json"
chmod 600 "$TMP/field.json"
KEY_FILE="$TMP/field.json" refused "key under another name" 1 "personal_api_key" list
printf '{"personal_api_key":"%s\\"\\nurl = x"}' "$KEY" >"$TMP/inject.json"
chmod 600 "$TMP/inject.json"
KEY_FILE="$TMP/inject.json" refused "key that could inject curl options" 1 "does not hold" list
KEY_FILE="$TMP/absent.json" refused "no key file" 1 "no key file" list
KEY_FILE='' refused "no override and nothing in HOME" 1 "no key file" list

STUB_LIST=$LIST BASH_FLAGS=-x run list
expect "bash -x" 0 spectral-example

run --help
expect "--help" 0 "create KEY"

echo "agent-flags.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
