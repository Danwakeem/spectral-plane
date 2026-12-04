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
env >>"$STUB_DIR/env"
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
  rm -f "$TMP/argv" "$TMP/stdin" "$TMP/calls" "$TMP/env"
  : >"$TMP/calls"
  out=$(HOME="$TMP/home" SPECTRAL_POSTHOG_KEY_FILE="${KEY_FILE-$TMP/key.json}" STUB_DIR="$TMP" \
    STUB_BODY="${STUB_BODY-}" STUB_STATUS="${STUB_STATUS-200}" STUB_LIST="${STUB_LIST-}" STUB_EXIT="${STUB_EXIT-}" \
    PATH="${RUN_PATH-$TMP/bin:$PATH}" "$BASH" ${BASH_FLAGS:+"$BASH_FLAGS"} "$HERE/agent-flags" "$@" 2>&1)
  code=$?
  # Checked after every run: no key in output (a partial one counts) or in argv.
  case $out in
    *"${KEY:0:12}"*) bad "key in output of: $*" ;;
  esac
  if grep -qF -- "${KEY:0:12}" "$TMP/argv" 2>/dev/null; then bad "key in curl argv of: $*"; fi
  # (the stub's own STUB_ variables carry the key on purpose)
  if grep -v '^STUB_' "$TMP/env" 2>/dev/null | grep -qF -- "${KEY:0:12}"; then bad "key in curl environment of: $*"; fi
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

for id in guest someone@example.com 'agent:' 'agent:a"b' xe2e e2ex 'not agent:x' 'agent:a b'; do
  refused "target id $id" 1 "distinct ids are" target spectral-example "$id"
done
refused "partial rollout" 1 "rollout is 100" rollout spectral-example 50

refused "--project other" 1 "only PostHog project 27169" --project 1 list
refused "--project=other" 1 "only PostHog project 27169" --project=271690 list
refused "--project empty" 1 "only PostHog project 27169" --project "" list
STUB_LIST=$LIST run --project 27169 list
expect "--project 27169 is accepted" 0 spectral-example
STUB_LIST=$LIST run --project=27169 list
expect "--project=27169 is accepted" 0 spectral-example

# fixture LABEL MESSAGE CONTENT: a 0600 key file with CONTENT must be refused.
# CONTENT is a printf %b string.
fixture() {
  printf '%b' "$3" >"$TMP/fixture.json"
  chmod 600 "$TMP/fixture.json"
  KEY_FILE="$TMP/fixture.json" refused "key file: $1" 1 "$2" list
}
K="\"personal_api_key\":\"$KEY\""
P='"project_id":27169'
H='"host":"https://us.posthog.com"'
GOOD="{$K,$P,$H}"

for project in 1 271690 '"99"' '"27169"' null true '{}'; do
  fixture "project_id $project" "project_id is not 27169" "{$K,\"project_id\":$project,$H}"
done
for host in '"https://eu.posthog.com"' '"https://us.i.posthog.com"' '"http://us.posthog.com"' \
  '"https://us.posthog.com.evil.example"' '"https://us.posthog.com/"' null false '[]' '{}'; do
  fixture "host $host" "host is not https://us.posthog.com" "{$K,$P,\"host\":$host}"
done
for value in null 1 true '[]' '{}' '""' '"phx_"' '"sk_abc"' '"xphx_abc"' '"phx_a b"' '"phx_a\\n"' \
  '"phx_a\\nurl = x"' '"phx_a\\"x"' '"phx_a.b"'; do
  fixture "personal_api_key $value" "does not hold" "{\"personal_api_key\":$value,$P,$H}"
done

SHAPE="must be one JSON object"
fixture "nested project_id" "$SHAPE" "{$K,\"project_id\":[27169],$H}"
fixture "nested host" "$SHAPE" "{$K,$P,\"host\":{\"url\":\"https://us.posthog.com\"}}"
fixture "NUL inside the key" "not valid JSON" "{\"personal_api_key\":\"phx_a\\0000b\",$P,$H}"
# every missing, duplicated and renamed member
fixture "missing personal_api_key" "$SHAPE" "{$P,$H}"
fixture "missing project_id" "$SHAPE" "{$K,$H}"
fixture "missing host" "$SHAPE" "{$K,$P}"
fixture "renamed key member" "$SHAPE" "{\"api_key\":\"$KEY\",$P,$H}"
for member in "$K" "$P" "$H"; do
  fixture "duplicate of $(printf '%s' "$member" | cut -d: -f1)" "$SHAPE" "{$K,$P,$H,$member}"
done
fixture "wrong project then right one" "$SHAPE" "{$K,\"project_id\":1,$P,$H}"
fixture "wrong host then right one" "$SHAPE" "{$K,\"host\":\"https://evil.example\",$P,$H}"
fixture "duplicate replacing a member" "$SHAPE" "{$K,$P,$P}"
fixture "extra member" "$SHAPE" "{$K,$P,$H,\"extra\":1}"
for document in '' ' \n' '{}' '[]' null 1 '"x"' "[$GOOD]" "[\"$KEY\",27169,\"https://us.posthog.com\"]" "{\"a\":$GOOD}"; do
  fixture "document '${document:0:20}'" "$SHAPE" "$document"
done
# a second document, in every position: it must never lend its metadata to a key
BAD_PROJECT="{$K,\"project_id\":1,$H}"
BAD_HOST="{$K,$P,\"host\":\"https://evil.example\"}"
META="{$P,$H}"
for first in "$BAD_PROJECT" "$BAD_HOST" "{$K}"; do
  for second in "$META" "$GOOD"; do
    for gap in '' '\n' ' '; do
      fixture "documents ${first: -30} + ${second:0:20} gap '$gap'" "$SHAPE" "$first$gap$second"
      fixture "documents reversed, gap '$gap'" "$SHAPE" "$second$gap$first"
    done
  done
done
for trailing in "$GOOD" '{}' '[]' null 1 '"x"' true; do
  fixture "trailing $trailing" "$SHAPE" "$GOOD\n$trailing"
done
# not JSON at all after, or instead of, a good object
for trailing in x '}' ']' ',' '{' '[' '"' '// c' '\0000{}'; do
  fixture "trailing garbage '$trailing'" "the key file" "$GOOD$trailing"
done
fixture "truncated" "not valid JSON" "{$K,$P,$H"
fixture "unquoted" "not valid JSON" "personal_api_key=$KEY"
printf '%s\n\n' "$GOOD" >"$TMP/spaced.json"
chmod 600 "$TMP/spaced.json"
KEY_FILE="$TMP/spaced.json" STUB_LIST=$LIST run list
expect "trailing blank lines are fine" 0 spectral-example
printf '{\n  %s,\n  %s,\n  %s\n}\n' "$H" "$P" "$K" >"$TMP/spaced.json"
KEY_FILE="$TMP/spaced.json" STUB_LIST=$LIST run list
expect "any member order and layout" 0 spectral-example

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
ln -s "$TMP/private600.json" "$TMP/privatelink.json"
KEY_FILE="$TMP/privatelink.json" STUB_LIST=$LIST run list
expect "a symlink is judged by its target's mode" 0 spectral-example

# a mode that cannot be inspected is a refusal
mkdir "$TMP/nofind"
printf '#!/usr/bin/env bash\nexit 1\n' >"$TMP/nofind/find"
chmod +x "$TMP/nofind/find"
RUN_PATH="$TMP/nofind:$TMP/bin:$PATH" refused "find fails" 1 "cannot check" list

# each required tool, absent
for missing in jq curl find; do
  rm -rf "$TMP/only"
  mkdir "$TMP/only"
  for tool in bash env cat jq find curl; do
    [ "$tool" = "$missing" ] && continue
    if [ "$tool" = curl ]; then target="$TMP/bin/curl"; else target=$(command -v "$tool"); fi
    ln -s "$target" "$TMP/only/$tool"
  done
  RUN_PATH="$TMP/only" refused "without $missing" 1 "$missing not found" list
done

# --- arity: refused before anything is read or sent ---

for args in "list extra" "create" "delete" "create spectral-a spectral-b" "delete spectral-a spectral-b" \
  "target" "target spectral-a" "rollout" "rollout spectral-a" "rollout spectral-a 100 0" "--project" \
  "--project 27169"; do
  # shellcheck disable=SC2086 # word splitting builds the argument list
  KEY_FILE="$TMP/absent.json" refused "arity: $args" 2 "Usage" $args
done

# --- unexpected answers from PostHog ---

STUB_BODY='{"id":5,"key":"spectral-other","active":false}' run create spectral-example
expect "create confirmed under another key" 1 "did not confirm"
for status in 199 302 400 500; do
  STUB_STATUS=$status STUB_BODY='{}' run create spectral-example
  expect "HTTP $status is a failure" 1 "HTTP $status"
done
for results in '[{"id":"5/../9","key":"spectral-example"}]' '[{"id":5,"key":"spectral-example","deleted":true}]' \
  '[{"id":5,"key":"spectral-example"},{"id":6,"key":"spectral-example"}]' '[{"key":"spectral-example"}]'; do
  STUB_LIST="{\"results\":$results}" run delete spectral-example
  expect "lookup $results" 1 "not found"
  calls "lookup $results changes nothing" "GET $BASE?search=spectral-example&limit=200 "
done
STUB_LIST='{"results":[{"id":5,"key":"spectral-gone","deleted":true},{"id":6,"key":"spectral-here","active":true}],"next":"x"}' run list
expect "list says when there is more" 0 "more flags exist"
if [[ $out != *spectral-gone* ]]; then ok; else bad "list shows a deleted flag"; fi
STUB_LIST='{"results":[]}' run list
if [ "$code" -eq 0 ] && [ -z "$out" ]; then ok; else bad "empty list: $code '$out'"; fi

# --- the key stays out of curl's environment; transport limits ---

STUB_LIST=$LIST BASH_FLAGS=-a run list
expect "bash -a" 0 spectral-example
export key=preset
STUB_LIST=$LIST run list
expect "an exported 'key' variable" 0 spectral-example
unset key
for pair in "--proto =https" "--max-time 20"; do
  if [[ " $(tr '\n' ' ' <"$TMP/argv")" == *" $pair "* ]]; then ok; else bad "curl lacks $pair"; fi
done
STUB_BODY='{"id":5,"key":"spectral-example","active":false}' run create spectral-example
if grep -qx 'Content-Type: application/json' "$TMP/argv"; then ok; else bad "no JSON content type"; fi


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

KEY_FILE="$TMP/absent.json" refused "no key file" 1 "no key file" list
KEY_FILE='' refused "no override and nothing in HOME" 1 "no key file" list

STUB_LIST=$LIST BASH_FLAGS=-x run list
expect "bash -x" 0 spectral-example

run --help
expect "--help" 0 "create KEY"

echo "agent-flags.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
