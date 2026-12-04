#!/usr/bin/env bash
# scripts/agent-flags against a stubbed curl: no network, and never a real key.
# HOME and SPECTRAL_POSTHOG_KEY_FILE always point into the temporary directory.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/agent-flags-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/bin" "$TMP/tools" "$TMP/home"

# Nothing here, or in the wrapper under test, may reach a command it was not given:
# a lost function definition must fail, not run a system command of the same name.
ORIG_PATH=$PATH
for tool in bash env cat chmod find grep head iconv jq ln mkdir rm sed sort tr wc; do
  ln -s "$(command -v "$tool")" "$TMP/tools/$tool"
done
printf '#!%s\nprintf "%%s\\n" "$*" >>%q\nexit 99\n' "$BASH" "$TMP/said" >"$TMP/bin/say"
chmod +x "$TMP/bin/say"
# shellcheck disable=SC2123 # on purpose: the sandbox
PATH=$TMP/tools
hash -r
command_not_found_handle() {
  printf '%s\n' "$1" >>"$TMP/not-found"
  return 127
}
# The wrapper runs curl with a scrubbed environment, so the stub's directory is
# written into it and its answers come from files there.
{
  printf '#!/usr/bin/env bash\nSTUB_DIR=%q\n' "$TMP"
  cat <<'STUB'
# Records one call; answers from stub-body / stub-status (GET lookups from stub-list).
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
body=$(cat "$STUB_DIR/stub-body")
list=$(cat "$STUB_DIR/stub-list")
code=$(cat "$STUB_DIR/stub-exit")
if [ -n "$code" ]; then
  echo "curl: (7) failed near $body" >&2
  exit "$code"
fi
if [ "$method" = GET ] && [ -n "$list" ]; then
  printf '%s\n200' "$list"
else
  printf '%s\n%s' "$body" "$(cat "$STUB_DIR/stub-status")"
fi
STUB
} >"$TMP/bin/curl"
# jq also runs after the key is loaded, so its environment is recorded too.
{
  printf '#!/usr/bin/env bash\nSTUB_DIR=%q\nREAL_JQ=%q\n' "$TMP" "$(command -v jq)"
  cat <<'STUB'
env >>"$STUB_DIR/jq-env"
exec "$REAL_JQ" "$@"
STUB
} >"$TMP/bin/jq"
chmod +x "$TMP/bin/curl" "$TMP/bin/jq"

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
  rm -f "$TMP/argv" "$TMP/stdin" "$TMP/calls" "$TMP/env" "$TMP/jq-env"
  : >"$TMP/calls"
  printf '%s' "${STUB_BODY-}" >"$TMP/stub-body"
  printf '%s' "${STUB_STATUS-200}" >"$TMP/stub-status"
  printf '%s' "${STUB_LIST-}" >"$TMP/stub-list"
  printf '%s' "${STUB_EXIT-}" >"$TMP/stub-exit"
  # env -u: the STUB_ settings (which may hold the key) stay out of the wrapper.
  out=$(env -u STUB_BODY -u STUB_STATUS -u STUB_LIST -u STUB_EXIT \
    HOME="$TMP/home" SPECTRAL_POSTHOG_KEY_FILE="${KEY_FILE-$TMP/key.json}" \
    PATH="${RUN_PATH-$TMP/bin:$PATH}" "$BASH" ${BASH_FLAGS:+"$BASH_FLAGS"} "$HERE/agent-flags" "$@" 2>&1)
  code=$?
  # Checked after every run: no key in output (a partial one counts), in argv or
  # in any child's environment.
  case $out in
    *"${KEY:0:12}"*) bad "key in output of: $*" ;;
  esac
  local record
  for record in argv env jq-env; do
    if grep -qF -- "${KEY:0:12}" "$TMP/$record" 2>/dev/null; then bad "key in $record of: $*"; fi
  done
}

# assert_run LABEL CODE OUTPUT_SUBSTRING
assert_run() {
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
  assert_run "$label" "$want" "$message"
  calls "$label sends nothing"
}

# --- create is always off ---

OFF='{"groups":[{"properties":[],"rollout_percentage":0}]}'
STUB_BODY='{"id":5,"key":"spectral-example","active":false}' STUB_STATUS=201 run create spectral-example
assert_run "create" 0 "created spectral-example (off)"
calls "create sends active false and 0%" \
  "POST $BASE {\"key\":\"spectral-example\",\"name\":\"created by scripts/agent-flags\",\"active\":false,\"filters\":$OFF}"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "key is not passed on stdin"; fi
if [ "$(head -n 1 "$TMP/argv")" = -q ]; then ok; else bad "curl may read .curlrc: -q is not first"; fi

STUB_BODY='{"id":5,"key":"spectral-example","active":true}' run create spectral-example
assert_run "create that came back on is an error" 1 "did not confirm"

for extra in --active "100" "--active=true"; do
  refused "create takes no option $extra" 2 "Usage" create spectral-example "$extra"
done

# --- the other verbs ---

STUB_LIST=$LIST run list
assert_run "list" 0 $'spectral-example\tinactive'
if [[ $out != *founders-flag* ]]; then ok; else bad "list shows an unprefixed flag"; fi
calls "list" "GET $BASE?limit=200 "

STUB_LIST=$LIST STUB_BODY='{}' run target spectral-example e2e agent:claude
assert_run "target" 0 "on for: e2e agent:claude"
calls "target replaces conditions with exactly those ids" \
  "GET $BASE?search=spectral-example&limit=200 " \
  "PATCH ${BASE}5/ {\"active\":true,\"filters\":{\"groups\":[{\"rollout_percentage\":100,\"properties\":[{\"key\":\"distinct_id\",\"type\":\"person\",\"operator\":\"exact\",\"value\":[\"e2e\",\"agent:claude\"]}]}]}}"

STUB_LIST=$LIST STUB_BODY='{}' run rollout spectral-example 100
assert_run "rollout 100" 0 "on for everyone"
calls "rollout 100" "GET $BASE?search=spectral-example&limit=200 " \
  "PATCH ${BASE}5/ {\"active\":true,\"filters\":{\"groups\":[{\"properties\":[],\"rollout_percentage\":100}]}}"

STUB_LIST=$LIST STUB_BODY='{}' run rollout spectral-example 0
assert_run "rollout 0" 0 "off for everyone"
calls "rollout 0" "GET $BASE?search=spectral-example&limit=200 " "PATCH ${BASE}5/ {\"active\":false,\"filters\":$OFF}"

STUB_LIST=$LIST STUB_BODY='{}' run delete spectral-example
assert_run "delete" 0 "deleted spectral-example"
calls "delete" "GET $BASE?search=spectral-example&limit=200 " "PATCH ${BASE}5/ {\"deleted\":true}"

STUB_LIST=$LIST run delete spectral-missing
assert_run "unknown flag" 1 "not found"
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
assert_run "--project 27169 is accepted" 0 spectral-example
STUB_LIST=$LIST run --project=27169 list
assert_run "--project=27169 is accepted" 0 spectral-example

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
fixture "nested project_id" "project_id is not" "{$K,\"project_id\":[27169],$H}"
fixture "nested host" "host is not" "{$K,$P,\"host\":{\"url\":\"https://us.posthog.com\"}}"
fixture "NUL inside the key" "NUL byte" "{\"personal_api_key\":\"phx_a\\0000b\",$P,$H}"
# every missing, duplicated and renamed member
fixture "missing personal_api_key" "$SHAPE" "{$P,$H}"
fixture "missing project_id" "$SHAPE" "{$K,$H}"
fixture "missing host" "$SHAPE" "{$K,$P}"
fixture "renamed key member" "$SHAPE" "{\"api_key\":\"$KEY\",$P,$H}"
fixture "right project then wrong one" "project_id is not" "{$K,$P,$H,\"project_id\":1}"
fixture "right host then wrong one" "host is not" "{$K,$P,$H,\"host\":\"https://evil.example\"}"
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
for trailing in x '}' ']' ',' '{' '[' '"' '// c'; do
  fixture "trailing garbage '$trailing'" "not valid JSON" "$GOOD$trailing"
done
for trailing in '\0000' '\0000{}' '\0000x' "\\0000$GOOD"; do
  fixture "NUL then '${trailing: -6}'" "NUL byte" "$GOOD$trailing"
done
fixture "NUL first" "NUL byte" "\\0000$GOOD"
for bytes in '\0377' '\0300\0257' '\0355\0240\0200' '\0342\0202'; do
  fixture "invalid UTF-8 $bytes after" "not valid UTF-8" "$GOOD$bytes"
  fixture "invalid UTF-8 $bytes inside the host" "not valid UTF-8" "{$K,$P,\"host\":\"https://us.posthog.com$bytes\"}"
done
fixture "truncated" "not valid JSON" "{$K,$P,$H"
fixture "unquoted" "not valid JSON" "personal_api_key=$KEY"
printf '%s\n\n' "$GOOD" >"$TMP/spaced.json"
chmod 600 "$TMP/spaced.json"
KEY_FILE="$TMP/spaced.json" STUB_LIST=$LIST run list
assert_run "trailing blank lines are fine" 0 spectral-example
printf '{\n  %s,\n  %s,\n  %s\n}\n' "$H" "$P" "$K" >"$TMP/spaced.json"
KEY_FILE="$TMP/spaced.json" STUB_LIST=$LIST run list
assert_run "any member order and layout" 0 spectral-example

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
  assert_run "key file mode $mode is accepted" 0 spectral-example
done
ln -s "$TMP/private600.json" "$TMP/privatelink.json"
KEY_FILE="$TMP/privatelink.json" STUB_LIST=$LIST run list
assert_run "a symlink is judged by its target's mode" 0 spectral-example

# each required tool, absent
for missing in curl env find iconv jq tr wc; do
  rm -rf "$TMP/only"
  mkdir "$TMP/only"
  for tool in bash env cat jq find curl iconv tr wc; do
    [ "$tool" = "$missing" ] && continue
    case $tool in
      curl | jq) target="$TMP/bin/$tool" ;;
      *) target=$(command -v "$tool") ;;
    esac
    ln -s "$target" "$TMP/only/$tool"
  done
  RUN_PATH="$TMP/only" refused "without $missing" 1 "$missing not found" list
done

# --- a tool that fails after producing output is a refusal ---

# jq would have answered with a usable key, tr passes the file through.
for failing in jq iconv tr wc find; do
  rm -rf "$TMP/failing"
  mkdir "$TMP/failing"
  case $failing in
    jq) emit="echo $KEY" message="not valid JSON" ;;
    iconv) emit="$(command -v iconv) \"\$@\"" message="not valid UTF-8" ;;
    tr) emit="$(command -v tr) \"\$@\"" message="cannot check the key file for NUL" ;;
    wc) emit='echo 0' message="cannot check the key file for NUL" ;;
    find) emit=':' message="cannot check the key file's mode" ;;
  esac
  printf '#!/usr/bin/env bash\n%s\nexit 1\n' "$emit" >"$TMP/failing/$failing"
  chmod +x "$TMP/failing/$failing"
  RUN_PATH="$TMP/failing:$TMP/bin:$PATH" refused "$failing fails after output" 1 "$message" list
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
assert_run "create confirmed under another key" 1 "did not confirm"
for status in 199 302 400 500; do
  STUB_STATUS=$status STUB_BODY='{}' run create spectral-example
  assert_run "HTTP $status is a failure" 1 "HTTP $status"
done
for results in '[{"id":"5/../9","key":"spectral-example"}]' '[{"id":5,"key":"spectral-example","deleted":true}]' \
  '[{"id":5,"key":"spectral-example"},{"id":6,"key":"spectral-example"}]' '[{"key":"spectral-example"}]'; do
  STUB_LIST="{\"results\":$results}" run delete spectral-example
  assert_run "lookup $results" 1 "not found"
  calls "lookup $results changes nothing" "GET $BASE?search=spectral-example&limit=200 "
done
STUB_LIST='{"results":[{"id":5,"key":"spectral-gone","deleted":true},{"id":6,"key":"spectral-here","active":true}],"next":"x"}' run list
assert_run "list says when there is more" 0 "more flags exist"
if [[ $out != *spectral-gone* ]]; then ok; else bad "list shows a deleted flag"; fi
STUB_LIST='{"results":[]}' run list
if [ "$code" -eq 0 ] && [ -z "$out" ]; then ok; else bad "empty list: $code '$out'"; fi

# --- the key stays out of curl's environment; transport limits ---

STUB_LIST=$LIST BASH_FLAGS=-a run list
assert_run "bash -a" 0 spectral-example
# whatever the caller exported under the wrapper's own variable names
NAMES='key verdict out body id listing status response token header auth method suffix args value tool exposed nuls'
for name in $NAMES; do export "$name=preset"; done
for flags in '' -a; do
  STUB_LIST=$LIST BASH_FLAGS=$flags run list
  assert_run "exported names, list $flags" 0 spectral-example
  STUB_LIST=$LIST STUB_BODY="{\"echo\":\"$KEY\"}" BASH_FLAGS=$flags run delete spectral-example
  assert_run "exported names, delete with an echoing response $flags" 0 deleted
  STUB_BODY="{\"id\":5,\"key\":\"spectral-example\",\"active\":false,\"echo\":\"$KEY\"}" BASH_FLAGS=$flags run create spectral-example
  assert_run "exported names, create $flags" 0 created
done
for name in $NAMES; do unset "$name"; done

# curl's environment is built from nothing, not inherited
export HTTPS_PROXY=http://proxy.invalid SPECTRAL_MARKER=1 CURL_CA_BUNDLE=/nonexistent
STUB_LIST=$LIST run list
assert_run "scrubbed environment" 0 spectral-example
unset HTTPS_PROXY SPECTRAL_MARKER CURL_CA_BUNDLE
names=$(sed 's/=.*//' "$TMP/env" | grep -vxE 'PWD|SHLVL|_|OLDPWD' | sort | tr '\n' ' ')
if [ "$names" = "LC_ALL PATH " ]; then ok; else bad "curl inherited: $names"; fi

# --- requests are built from constants, never from the file ---

# Other spellings jq may read as 27169 change nothing about the request.
for spelling in 27169.0 2.7169e4 027169 +27169; do
  key_file "$TMP/spelling.json" "$spelling"
  KEY_FILE="$TMP/spelling.json" STUB_LIST=$LIST run list
  if [ "$code" -eq 0 ]; then
    calls "project spelled $spelling" "GET $BASE?limit=200 "
  else
    calls "project spelled $spelling, refused by this jq"
  fi
done
# Even with the file's project and host checks removed, the destination is fixed.
mkdir "$TMP/nochecks"
# shellcheck disable=SC2016 # jq variables in the script, not shell ones
sed -e 's/if \.project_id != \$project then refuse(12)/if false then refuse(12)/' \
  -e 's/elif \.host != \$host then refuse(13)/elif false then refuse(13)/' "$HERE/agent-flags" >"$TMP/nochecks/agent-flags"
if [ "$(grep -c 'if false then refuse' "$TMP/nochecks/agent-flags")" -eq 2 ]; then ok; else bad "the checks were not removed"; fi
key_file "$TMP/elsewhere.json" 1 '"https://evil.example"'
real=$HERE
HERE="$TMP/nochecks"
for args in "list" "delete spectral-example"; do
  # shellcheck disable=SC2086 # word splitting builds the argument list
  KEY_FILE="$TMP/elsewhere.json" STUB_LIST=$LIST STUB_BODY='{}' run $args
  assert_run "without checks: $args" 0 ""
  if [ -s "$TMP/calls" ] && [ "$(grep -cv "^[A-Z]* $BASE" "$TMP/calls")" -eq 0 ] &&
    ! grep -qE 'evil|projects/1/' "$TMP/argv"; then ok; else bad "a request used the file: $(cat "$TMP/calls")"; fi
done
HERE=$real
STUB_LIST=$LIST run list

for pair in "--proto =https" "--max-time 20"; do
  if [[ " $(tr '\n' ' ' <"$TMP/argv")" == *" $pair "* ]]; then ok; else bad "curl lacks $pair"; fi
done
STUB_BODY='{"id":5,"key":"spectral-example","active":false}' run create spectral-example
if grep -qx 'Content-Type: application/json' "$TMP/argv"; then ok; else bad "no JSON content type"; fi


# --- the key never appears (run() checks every output and argv) ---

STUB_STATUS=401 STUB_BODY="{\"detail\":\"bad key $KEY\"}" run list
assert_run "HTTP error echoing the key" 1 "HTTP 401: {\"detail\":\"bad key [redacted]\"}"
long=$(printf '%0485d' 0) # puts 15 characters of the key before the 500 cut
STUB_STATUS=500 STUB_BODY="$long$KEY" run create spectral-example
assert_run "key straddling the truncation" 1 "HTTP 500"
STUB_EXIT=7 STUB_BODY="$KEY" run list
assert_run "curl failure echoing the key" 1 "[redacted]"
STUB_LIST="{\"results\":[{\"id\":1,\"key\":\"spectral-x\",\"active\":true,\"filters\":{\"groups\":[\"$KEY\"]}}]}" run list
assert_run "success output echoing the key" 0 "[redacted]"
STUB_LIST="not json $KEY" run list
assert_run "unparseable list" 1 "unexpected response"

KEY_FILE="$TMP/absent.json" refused "no key file" 1 "no key file" list
KEY_FILE='' refused "no override and nothing in HOME" 1 "no key file" list

STUB_LIST=$LIST BASH_FLAGS=-x run list
assert_run "bash -x" 0 spectral-example

run --help
assert_run "--help" 0 "create KEY"

# --- function names must not be commands ---

# A function named like a command silently becomes that command if its definition
# is lost (macOS 'say' once read flag states aloud). The fixed list covers
# commands this machine may not have, such as on the Linux runner.
RISKY=' say open expect print log look osascript afplay shutdown reboot code reset kill mail write wall '
# shadows FILE...: prints each function defined there that names a command.
shadows() {
  local file name
  for file in "$@"; do
    while IFS= read -r name; do
      if [[ $RISKY == *" $name "* ]] || PATH="$ORIG_PATH:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" type -P "$name" >/dev/null; then
        echo "$file: $name"
      fi
    done < <(sed -n 's/^[[:space:]]*\([A-Za-z_][A-Za-z0-9_-]*\)[[:space:]]*().*/\1/p' "$file")
  done
}
found=$(shadows "$HERE/agent-flags" "$HERE/agent-flags.test.sh" "$HERE/smoke")
if [ -z "$found" ]; then ok; else bad "functions that shadow commands: $found"; fi
printf 'say() { :; }\n  grep() {\n  }\nfine_name() { :; }\n' >"$TMP/shadowing.sh"
if [ "$(shadows "$TMP/shadowing.sh")" = "$TMP/shadowing.sh: say
$TMP/shadowing.sh: grep" ]; then ok; else bad "the shadow check misses names: $(shadows "$TMP/shadowing.sh")"; fi

# --- nothing escaped the sandbox ---

if [ ! -e "$TMP/said" ]; then ok; else bad "'say' was called: $(head -n 3 "$TMP/said")"; fi
if [ ! -e "$TMP/not-found" ]; then ok; else bad "unavailable commands were called: $(sort "$TMP/not-found" | head -n 5)"; fi

echo "agent-flags.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
