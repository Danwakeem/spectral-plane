#!/usr/bin/env bash
# scripts/agent-publish against a stubbed curl: no network, and never a real key.
# HOME always points into the temporary directory.
set -u
# a cloud session sets this; the tests choose it themselves
unset SPECTRAL_AGENT_PROXY

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/agent-publish-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin" "$TMP/tools" "$TMP/tmp"

# Nothing here, or in the wrapper under test, may reach a command it was not given
# (LES-010): a lost function definition must fail, not run a system command.
for tool in bash env cat chmod cmp cp find grep head jq ln mkdir mktemp od rm sed sort tr; do
  ln -s "$(command -v "$tool")" "$TMP/tools/$tool"
done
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
read_file() { "$STUB_DIR/tools/cat" "$@"; } # not the recording wrapper
echo call >>"$STUB_DIR/calls"
printf '%s\n' "$@" >>"$STUB_DIR/argv"
env >>"$STUB_DIR/env"
read_file >>"$STUB_DIR/stdin"
while [ $# -gt 0 ]; do
  case $1 in
    --data-binary)
      read_file "${2#@}" >"$STUB_DIR/sent"
      # the directory holding the request, and again if its mode is exactly 700
      dir=${2#@}
      printf '%s\n' "${dir%/*}" >"$STUB_DIR/request-dir"
      find "${dir%/*}" -prune -type d -perm 700 >"$STUB_DIR/private-dir"
      ;;
  esac
  shift
done
body=$(read_file "$STUB_DIR/stub-body")
status=$(read_file "$STUB_DIR/stub-status")
code=$(read_file "$STUB_DIR/stub-exit")
# curl may complain on stderr, even when it succeeds, and a failing curl has
# already written what arrived. Neither may reach the output or spoil a response.
echo "curl: (${code:-0}) something near $body" >&2
printf '%s\n%s' "$body" "$status"
exit "${code:-0}"
STUB
} >"$TMP/bin/curl"
# Other tools run after the key is loaded, so their argv and environment are recorded.
for tool in jq od tr rm mktemp cat cmp; do
  {
    printf '#!/usr/bin/env bash\nSTUB_DIR=%q\nREAL=%q\n' "$TMP" "$(command -v "$tool")"
    cat <<'STUB'
printf '%s\n' "$@" >>"$STUB_DIR/child-argv"
"$STUB_DIR/tools/env" >>"$STUB_DIR/child-env"
exec "$REAL" "$@"
STUB
  } >"$TMP/bin/$tool"
done
chmod +x "$TMP"/bin/*

# A fake key: 64 lowercase hex characters.
KEY=a1f9c3d7e5b60824193a4b5c6d7e8f90deadbeefcafef00d1122334455667788
HOME_DIR=$TMP/home
SECRETS=$HOME_DIR/.config/spectral-plane
KEY_FILE=$SECRETS/publish-key
mkdir -p "$SECRETS"
# key_file [CONTENT [MODE]]: CONTENT is a printf %b string.
key_file() {
  rm -f "$KEY_FILE"
  printf '%b' "${1-$KEY\\n}" >"$KEY_FILE"
  chmod "${2-600}" "$KEY_FILE"
}
key_file

PAGE=$TMP/page.html
printf '<!doctype html><title>t</title><p>hello</p>\n' >"$PAGE"
ID=019370ab-1234-7abc-8def-0123456789ab
LINK=https://speck.page/a/0123456789abcdefghjkmnpqrs
ZZZ=zzzzzzzzzzzzzzzzzzzzzzzzzz
GOOD="{\"artifactId\":\"$ID\",\"version\":1,\"viewUrl\":\"$LINK\"}"
API=https://spectral-api.spectral-plane.workers.dev/v1/artifacts

# any 12 characters of the key, in any case, and the start of its base64 form
for ((i = 0; i <= ${#KEY} - 12; i++)); do printf '%s\n' "${KEY:i:12}"; done >"$TMP/fragments"
BASE64=$(printf '%s' "$KEY" | jq -Rj @base64)
printf '%s\n' "${BASE64:0:16}" >>"$TMP/fragments"

passed=0
failed=0
ok() { passed=$((passed + 1)); }
bad() {
  failed=$((failed + 1))
  echo "FAIL: $*"
}

out='' code=0 stdout=''
# run ARGS...: with a fresh call log. Callers set STUB_*, BASH_FLAGS and RUN_PATH.
run() {
  rm -f "$TMP"/{argv,env,stdin,sent,calls,child-argv,child-env,request-dir,private-dir}
  : >"$TMP/calls"
  printf '%s' "${STUB_BODY-$GOOD}" >"$TMP/stub-body"
  printf '%s' "${STUB_STATUS-201}" >"$TMP/stub-status"
  printf '%s' "${STUB_EXIT-}" >"$TMP/stub-exit"
  # env -u: the STUB_ settings (which may hold the key) stay out of the wrapper.
  out=$(env -u STUB_BODY -u STUB_STATUS -u STUB_EXIT HOME="$HOME_DIR" TMPDIR="$TMP/tmp" ${RUN_BASHOPTS:+"BASHOPTS=$RUN_BASHOPTS"} \
    ${RUN_SHELLOPTS:+"SHELLOPTS=$RUN_SHELLOPTS"} \
    PATH="${RUN_PATH-$TMP/bin:$PATH}" "$BASH" ${BASH_FLAGS:+"$BASH_FLAGS"} "$HERE/agent-publish" "$@" 2>"$TMP/stderr")
  code=$?
  stdout=$out
  out="$stdout$(cat "$TMP/stderr")"
  # Checked after every run: no part of the key in stdout, stderr, argv, any
  # child's environment or a file left behind; never more than one request.
  if grep -qiF -f "$TMP/fragments" <<<"$out"; then bad "key in output of: $*"; fi
  local record
  for record in argv env child-argv child-env; do
    if grep -qiF -f "$TMP/fragments" "$TMP/$record" 2>/dev/null; then bad "key in $record of: $*"; fi
  done
  if [ -n "$(find "$TMP/tmp" -mindepth 1)" ]; then bad "temporary files left by: $*"; fi
  if [ "$(grep -c call "$TMP/calls")" -gt 1 ]; then bad "more than one request: $*"; fi
}

# publish: the ordinary invocation.
publish() { run --title "A title" "$PAGE"; }
# assert_run LABEL CODE OUTPUT_SUBSTRING
assert_run() {
  if [ "$code" -eq "$2" ] && [[ $out == *"$3"* ]]; then ok; else bad "$1: exit $code: $out"; fi
}
# says LABEL CODE TEXT: exactly this output, so no other response text came with it.
says() {
  if [ "$code" -eq "$2" ] && [ "$out" = "$3" ]; then ok; else bad "$1: exit $code: $out"; fi
}
# sent_once LABEL / sent_nothing LABEL
sent_once() { if [ "$(grep -c call "$TMP/calls")" -eq 1 ]; then ok; else bad "$1: not exactly one request"; fi; }
sent_nothing() { if [ ! -s "$TMP/calls" ]; then ok; else bad "$1: sent a request"; fi; }
UNKNOWN="agent-publish: the outcome is unknown: an artifact may exist. Not retried."
unknown_outcome() {
  assert_run "$1" 3 "$UNKNOWN"
  sent_once "$1"
  if [ -z "$stdout" ]; then ok; else bad "$1: stdout: $stdout"; fi
}

# --- a publish ---

publish
says "publish" 0 "artifact: $ID"$'\n'"link: $LINK"
sent_once "publish"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "key is not passed on stdin"; fi
# curl's whole argument list, so that nothing can be added, removed or changed
EXPECTED=$(printf '%s\n' -q --config - --silent --max-time 60 --proto =https -X POST \
  -H 'Content-Type: application/json' -A spectral-agent-publish --data-binary @REQUEST -w '\n%{http_code}' "$API")
whole_argv() {
  if [ "$(sed "s|^@$TMP/tmp/agent-publish\.[A-Za-z0-9]*/request\$|@REQUEST|" "$TMP/argv")" = "$EXPECTED" ]; then
    ok
  else
    bad "$1: curl arguments: $(tr '\n' ' ' <"$TMP/argv")"
  fi
}
whole_argv "publish"
if grep -qx -- --rawfile "$TMP/child-argv"; then ok; else bad "child argv is not recorded"; fi
if grep -q '^HOME=' "$TMP/child-env"; then ok; else bad "child environment is not recorded"; fi

# The page and request sit in a private directory of the run's own, under TMPDIR,
# even with an open umask: never a fixed folder that others share.
mask=$(umask)
umask 000
publish
first=$(cat "$TMP/request-dir")
publish
umask "$mask"
second=$(cat "$TMP/request-dir")
if [[ $second == "$TMP/tmp/"?* ]] && [ "$(cat "$TMP/private-dir")" = "$second" ]; then ok; else bad "request directory is not private: $second"; fi
if [ "$first" != "$second" ]; then ok; else bad "runs share a request directory: $first"; fi

# HTML with quotes, newlines, backslashes, non-ASCII, a BOM, CR, NUL and no final
# newline is sent byte for byte, and so is the title.
HARD=$TMP/hard.html
# shellcheck disable=SC2016 # literal bytes, not expansions
printf '\357\273\277<p title="a">'\''q'\'' \\ \\n \\u0041 é 漢 😀 </p>\r\n\t\0@- ${x} $(y) `z`\n\n<!-- end -->' >"$HARD"
TITLE=$'"quoted" \\ é 😀\nsecond line'
run --title "$TITLE" "$HARD"
assert_run "hard HTML" 0 "$LINK"
if jq -j .html <"$TMP/sent" | cmp -s - "$HARD"; then ok; else bad "HTML was changed"; fi
if [ "$(jq -r .title <"$TMP/sent")" = "$TITLE" ] && [ "$(jq -c keys <"$TMP/sent")" = '["html","title"]' ]; then ok; else bad "request: $(head -c 300 "$TMP/sent")"; fi
printf '<p>no newline</p>' >"$HARD"
run --title t "$HARD"
if jq -j .html <"$TMP/sent" | cmp -s - "$HARD"; then ok; else bad "a newline was added"; fi
# a large page does not go through argv (Linux limits one argument to 128 KiB)
printf '%01000000d' 0 >"$HARD"
run --title t "$HARD"
assert_run "1 MB page" 0 "$LINK"
if jq -j .html <"$TMP/sent" | cmp -s - "$HARD"; then ok; else bad "large HTML was changed"; fi
# valid UTF-8 wherever a multi-byte character falls (macOS iconv failed near 1024)
for at in 1020 1021 1022 1023 1024 4095 65535; do
  printf "%0${at}d漢😀é" 0 >"$HARD"
  run --title t "$HARD"
  assert_run "multi-byte character at $at" 0 "$LINK"
  if jq -j .html <"$TMP/sent" | cmp -s - "$HARD"; then ok; else bad "changed at $at"; fi
done
# invalid UTF-8, which jq would replace: refused by comparing what would be sent
for bytes in '\0377' '\0200' '\0300\0257' '\0301\0277' '\0340\0200\0200' '\0355\0240\0200' '\0360\0200\0200\0200' \
  '\0364\0220\0200\0200' '\0365\0200\0200\0200' '\0342\0202' '\0370\0210\0200\0200\0200'; do
  printf '<p>%b</p>' "$bytes" >"$HARD"
  run --title t "$HARD"
  assert_run "invalid UTF-8 $bytes" 1 "would not arrive unchanged"
  sent_nothing "invalid UTF-8 $bytes"
done
# the API judges what is valid, not this script
: >"$HARD"
STUB_STATUS=400 STUB_BODY='{"error":{"code":"invalid_request","message":"title must be 1 to 200 characters"}}' run --title "" "$HARD"
assert_run "empty title and file are the API's to refuse" 1 "invalid_request: title must be"
sent_once "empty title and file"

# --- the key file ---

# refused LABEL MESSAGE: nothing is sent.
refused() {
  publish
  assert_run "$1" 1 "$2"
  sent_nothing "$1"
}
rm -f "$KEY_FILE"
refused "no key file" "no key file"
mkdir "$KEY_FILE"
refused "key file is a directory" "no key file"
rm -rf "$KEY_FILE"

key_file "$KEY"
publish
assert_run "no trailing newline" 0 "$LINK"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "header without newline"; fi

UPPER=${KEY^^}
for content in '' '\n' "${KEY:0:31}" "${KEY:0:31}\\n" "${KEY}${KEY}0" "g${KEY:1:30}-" "$KEY\\n\\n" "$KEY\\r\\n" "$KEY " \
  " $KEY" "\\n$KEY" "${KEY:0:32}\\n${KEY:32}" "$KEY\\0000" "${KEY:0:32}\\0000${KEY:32}" "$KEY\\n$KEY\\n" \
  "$KEY\\nurl = https://evil.example" "\"$KEY\"" "Bearer $KEY" "\\0357\\0273\\0277$KEY" "${KEY:0:40}_${KEY:41}" "${KEY:0:40}é"; do
  key_file "$content"
  refused "key file '${content:0:12}…${content: -12}'" "32 to 128 letters and digits"
done
# 32 to 128 letters and digits in any case are a key: today's 64 lowercase hex, the same in capitals,
# a mixed-case key of the new form, the shortest and the longest, and the placeholder of 64 zeros
MIXED=Qm7ZkT2vXr9LpB4cNw8Yd3HjFs6GaE5uVt1RbKxD
printf '%s\n' "$MIXED" >>"$TMP/fragments"
for ((i = 0; i <= ${#MIXED} - 12; i++)); do printf '%s\n' "${MIXED:i:12}"; done >>"$TMP/fragments"
LONGEST=$(printf 'aB3%.0s' {1..42})AB
for content in "$UPPER" "$MIXED" "${MIXED:0:32}" "${LONGEST:0:128}" "$MIXED\\n" "$(printf '0%.0s' {1..64})"; do
  key_file "$content"
  publish
  assert_run "key of ${#content} characters" 0 "$LINK"
  if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $(printf '%b' "$content" | tr -d '\n')\"" ]; then ok; else bad "key of ${#content} characters is not passed on stdin"; fi
done
key_file "${LONGEST}x"
refused "key of 129 characters" "32 to 128 letters and digits"

for mode in 640 604 644 660 666; do
  key_file "$KEY" "$mode"
  refused "key file mode $mode" "group- or world-readable"
done
exposed_key=$TMP/exposed-key
printf '%s\n' "$KEY" >"$exposed_key"
chmod 644 "$exposed_key"
rm -f "$KEY_FILE"
ln -s "$exposed_key" "$KEY_FILE"
refused "symlink to a readable key file" "group- or world-readable"
chmod 600 "$exposed_key"
publish
assert_run "a symlink is judged by its target's mode" 0 "$LINK"
key_file "$KEY" 400
publish
assert_run "key file mode 400" 0 "$LINK"
key_file

# --- never publish a credential ---

printf 'fake private key\n' >"$SECRETS/github-app.pem"
printf 'fake founder key\n' >"$SECRETS/publish-key-founder"
printf 'fake hidden secret\n' >"$SECRETS/.hidden-token"
printf 'fake two-dot secret\n' >"$SECRETS/..token"
ln -s "$KEY_FILE" "$TMP/innocent.html"
ln "$SECRETS/github-app.pem" "$TMP/hardlink.html"
cp "$SECRETS/github-app.pem" "$TMP/copied.html"
# credential LABEL FILE
credential() {
  run --title t "$2"
  assert_run "$1" 1 "one of the credential files"
  sent_nothing "$1"
}
for target in "$KEY_FILE" "$TMP/innocent.html" "$SECRETS/github-app.pem" "$TMP/hardlink.html" "$TMP/copied.html" \
  "$SECRETS/publish-key-founder" "$SECRETS/.hidden-token" "$SECRETS/..token"; do
  credential "FILE ${target##*/}" "$target"
done
BASH_FLAGS=-f credential "globbing turned off" "$SECRETS/github-app.pem"
# with failglob, a pattern that matches nothing would skip the whole check
rm "$SECRETS/..token"
RUN_BASHOPTS=failglob credential "inherited failglob" "$SECRETS/github-app.pem"
RUN_BASHOPTS=nocasematch STUB_BODY="{\"artifactId\":\"$ID\",\"viewUrl\":\"HTTPS://SPECK.PAGE/a/$ZZZ\"}" publish
assert_run "inherited nocasematch" 3 "is not shown"
printf '<p>%s</p>\n' "$KEY" >"$HARD"
run --title t "$HARD"
assert_run "FILE contains the key" 1 "contains the publish key"
sent_nothing "FILE contains the key"

# FILE is read once: replaced by a credential after the copy, the copy is sent.
cp "$PAGE" "$HARD"
mkdir "$TMP/swap"
printf '#!/usr/bin/env bash\n%q "$@"\n%q %q %q\n' "$(command -v cat)" "$(command -v cp)" "$KEY_FILE" "$HARD" >"$TMP/swap/cat"
chmod +x "$TMP/swap/cat"
RUN_PATH="$TMP/swap:$TMP/bin:$PATH" run --title t "$HARD"
assert_run "FILE swapped after the copy" 0 "$LINK"
if jq -j .html <"$TMP/sent" | cmp -s - "$PAGE"; then ok; else bad "the swapped file was sent"; fi
if cmp -s "$HARD" "$KEY_FILE"; then ok; else bad "the swap did not happen"; fi

# --- arguments and files ---

for args in "" "--title" "--title t" "$PAGE" "$PAGE --title t" "--title t $PAGE extra" "--titel t $PAGE" "--title=t $PAGE"; do
  # shellcheck disable=SC2086 # word splitting builds the argument list
  run $args
  assert_run "usage: $args" 2 "Usage"
  sent_nothing "usage: $args"
done
run --help
assert_run "--help" 0 "--title TITLE FILE"
sent_nothing "--help"
for target in "$TMP/absent.html" "$TMP" ""; do
  run --title t "$target"
  assert_run "FILE '$target'" 1 "not a readable regular file"
  sent_nothing "FILE '$target'"
done
for target in /dev/null /dev/stdin /dev/fd/0 /proc/self/environ /proc/self/fd/0; do
  run --title t "$target" <"$PAGE"
  assert_run "FILE $target" 1 "not under /dev or /proc"
  sent_nothing "FILE $target"
done
for missing in cat cmp curl env find jq mktemp od rm tr; do
  rm -rf "$TMP/only"
  mkdir "$TMP/only"
  for tool in bash env cat cmp find curl jq mktemp od rm tr; do
    [ "$tool" = "$missing" ] && continue
    case $tool in
      curl | jq) target="$TMP/bin/$tool" ;;
      *) target=$(command -v "$tool") ;;
    esac
    ln -s "$target" "$TMP/only/$tool"
  done
  RUN_PATH="$TMP/only" refused "without $missing" "$missing not found"
done

# --- the API refuses: nothing was published ---

# api_error CODE MESSAGE: the documented error shape.
api_error() { printf '{"error":{"code":"%s","message":"%s"}}' "$1" "$2"; }
for status in 400 401 404 413; do
  STUB_STATUS=$status STUB_BODY=$(api_error some_code "some message") publish
  says "HTTP $status" 1 "agent-publish: not published (HTTP $status): some_code: some message"
  sent_once "HTTP $status"
done
# anything but one whole document in that shape is not quoted
for body in '<html>error code: 1010</html>' '' '{}' '{"error":"text"}' '{"error":{"code":1,"message":"m"}}' \
  '{"error":{"code":"c"}}' '{"error":{"code":"c","message":"m","detail":"d"}}' '{"error":{"code":"c","message":"m"},"x":1}' \
  '[{"error":{"code":"c","message":"m"}}]' '{"error":{"code":"c","message":"m"}}{}' \
  '{"error":{"code":"c","message":"m"}} trailing' "{\"error\":{\"code\":\"c\",\"message\":\"${KEY:0:40}"; do
  STUB_STATUS=403 STUB_BODY=$body publish
  says "4xx body '${body:0:30}'" 1 "agent-publish: not published (HTTP 403)"
done

# --- unknown outcomes: a fixed message, and never retried ---

for status in 301 302 303 307 308 100 200 202 500 502 503 520 000; do
  STUB_STATUS=$status STUB_BODY=$(api_error c "bad key ${KEY:0:63}") publish
  unknown_outcome "HTTP $status"
  says "HTTP $status shows no body" 3 "agent-publish: the API answered HTTP $status (redirects are not followed)"$'\n'"$UNKNOWN"
done
# a response cut off inside an echoed key, in the body and in curl's message
for exit_code in 7 18 28 35 52 56; do
  for status in 000 201 401 500; do
    STUB_EXIT=$exit_code STUB_STATUS=$status STUB_BODY="{\"error\":{\"message\":\"bad key ${KEY:0:63}" publish
    unknown_outcome "curl exit $exit_code, HTTP $status"
    says "curl exit $exit_code, HTTP $status shows no body" 3 \
      "agent-publish: request failed (curl exit $exit_code, HTTP $status)"$'\n'"$UNKNOWN"
  done
done
# an inherited errexit must not end the run before it says the outcome is unknown
STUB_EXIT=18 STUB_STATUS=401 BASH_FLAGS=-e publish
says "bash -e, curl fails" 3 "agent-publish: request failed (curl exit 18, HTTP 401)"$'\n'"$UNKNOWN"
STUB_EXIT=52 STUB_STATUS=000 RUN_SHELLOPTS=errexit publish
says "inherited SHELLOPTS=errexit, curl fails" 3 "agent-publish: request failed (curl exit 52, HTTP 000)"$'\n'"$UNKNOWN"
STUB_STATUS="${KEY:0:63}" publish
says "an unreadable status is not shown" 3 "agent-publish: the API answered HTTP unreadable (redirects are not followed)"$'\n'"$UNKNOWN"
# a truncated or wrong answer to a successful status
for body in '' 'not json' "${GOOD:0:40}" '{}' '[]' "{\"viewUrl\":\"$LINK\"}" "{\"artifactId\":7,\"viewUrl\":\"$LINK\"}" \
  "{\"artifactId\":\"${ID:0:35}\",\"viewUrl\":\"$LINK\"}" "{\"artifactId\":\"${ID}0\",\"viewUrl\":\"$LINK\"}" \
  "{\"artifactId\":\"x-1\",\"viewUrl\":\"$LINK\"}" "{\"artifactId\":\"$ID\\nmore\",\"viewUrl\":\"$LINK\"}" \
  "{\"artifactId\":\"$KEY\",\"viewUrl\":\"$LINK\"}" "$GOOD{}"; do
  STUB_BODY=$body publish
  unknown_outcome "201 body '${body:0:50}'"
done

# --- a link that is not exactly the viewer's is never printed ---

for link in "https://evil.example/a/$ZZZ" "http://speck.page/a/$ZZZ" "https://speck.page.evil.example/a/$ZZZ" \
  "https://speck.page@evil.example/a/$ZZZ" "https://speck.page:8443/a/$ZZZ" "https://speckxpage/a/$ZZZ" \
  "https://spectral-view.spectral-plane.workers.dev/a/$ZZZ" https://speck.page/a/ "https://speck.page/x/$ZZZ" \
  "https://speck.page/a/${ZZZ:1}" "https://speck.page/a/${ZZZ}z" "https://speck.page/a/${ZZZ:1}I" \
  "https://speck.page/a/${ZZZ:1}l" "https://speck.page/a/$ZZZ?to=https://evil.example" " https://speck.page/a/$ZZZ" \
  "https://speck.page/a/$ZZZ\\nhttps://evil.example" "xhttps://speck.page/a/$ZZZ" "https://speck.page/a/${KEY:0:26}" \
  "https://speck.page/a/${KEY:38:26}" ''; do
  STUB_BODY="{\"artifactId\":\"$ID\",\"viewUrl\":\"$link\"}" publish
  says "link ${link:0:60}" 3 \
    "agent-publish: artifact $ID was published, but its link is not a usable https://speck.page/a/ link and is not shown"
  sent_once "link ${link:0:60}"
done

# --- error text that resembles the key is withheld ---

WITHHELD="(message withheld: it resembles the key)"
# withheld LABEL MESSAGE
withheld() {
  STUB_STATUS=401 STUB_BODY=$(api_error unauthorized "$2") publish
  says "$1" 1 "agent-publish: not published (HTTP 401): unauthorized: $WITHHELD"
}
withheld "the whole key" "bad key $KEY, again $KEY"
withheld "uppercase" "bad key $UPPER"
withheld "mixed case" "bad key ${UPPER:0:32}${KEY:32}"
# a key of the new form, mixed case, echoed in each case
key_file "$MIXED"
UPPER_MIXED=${MIXED^^}
withheld "a mixed-case key, echoed in capitals" "bad key $UPPER_MIXED"
withheld "a mixed-case key, echoed in lower case" "bad key ${MIXED,,}"
withheld "16 of a mixed-case key, in capitals" "part ${UPPER_MIXED:10:16}"
withheld "base64 of a mixed-case key" "Basic $(printf '%s' "$MIXED" | jq -Rj @base64)"
key_file
withheld "16 characters from the start" "starts ${KEY:0:16}..."
withheld "16 from the middle" "middle ${KEY:23:16}"
withheld "16 from the end" "ends ${KEY:48}"
withheld "16 uppercased, letters among them" "part ${UPPER:32:16}" # DEADBEEFCAFEF00D
withheld "base64" "Basic $BASE64"
withheld "base64 without padding" "${BASE64%%=*}"
# written with JSON escapes, or split by a NUL, it is the same key once read
escaped=''
for ((i = 0; i < ${#KEY}; i++)); do printf -v escaped '%s\\u%04x' "$escaped" "'${KEY:i:1}"; done
withheld "JSON escapes" "$escaped"
withheld "split by an escaped NUL" "${KEY:0:10}\\u0000${KEY:10}"
for bad_code in "$KEY" "${KEY:0:30}" Bad-Code 'two words' '' 'code1'; do
  STUB_STATUS=401 STUB_BODY=$(api_error "$bad_code" "plain message") publish
  says "code '${bad_code:0:20}'" 1 "agent-publish: not published (HTTP 401): (code withheld): plain message"
done
# a key made only of letters would pass the code's pattern
LETTERS=abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd
key_file "$LETTERS"
STUB_STATUS=401 STUB_BODY=$(api_error "$LETTERS" "plain message") publish
says "a code that is the key" 1 "agent-publish: not published (HTTP 401): (code withheld): plain message"
key_file
ECHO=$(api_error "$KEY" "bad key $KEY")

# --- tracing and inherited shell settings ---

for flags in -x -v -a; do
  BASH_FLAGS=$flags publish
  assert_run "bash $flags" 0 "$LINK"
  BASH_FLAGS=$flags STUB_STATUS=401 STUB_BODY=$ECHO publish
  assert_run "bash $flags, echoing error" 1 "withheld"
done
export SHELLOPTS
set -x
{ publish; set +x; } 2>/dev/null
export -n SHELLOPTS
assert_run "inherited SHELLOPTS=xtrace" 0 "$LINK"
# whatever the caller exported under the wrapper's own variable names
NAMES='key content out rc status body code message id link exposed dump lower lkey encoded work title file secret tool'
for name in $NAMES; do export "$name=preset"; done
for flags in '' -a; do
  BASH_FLAGS=$flags publish
  assert_run "exported names $flags" 0 "$LINK"
  BASH_FLAGS=$flags STUB_STATUS=401 STUB_BODY=$ECHO publish
  assert_run "exported names, echoing error $flags" 1 "withheld"
done
for name in $NAMES; do unset "$name"; done
out=''

# --- a hostile environment changes nothing ---

# every constant of the script, and the usual curl, TLS and proxy variables
printf 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff\n' >"$TMP/other-key"
chmod 600 "$TMP/other-key"
printf 'trace-ascii = "%s/curl-trace"\nlocation\n' "$TMP" >"$TMP/.curlrc"
HOSTILE=(URL=https://evil.example/v1/artifacts 'LINK=^.*$' 'ID_FORMAT=^.*$' "KEY_DIR=$TMP" "KEY_FILE=$TMP/other-key"
  http_proxy=http://proxy.invalid https_proxy=http://proxy.invalid HTTP_PROXY=http://proxy.invalid
  HTTPS_PROXY=http://proxy.invalid all_proxy=http://proxy.invalid ALL_PROXY=http://proxy.invalid NO_PROXY=x no_proxy=x
  "CURL_HOME=$TMP" "XDG_CONFIG_HOME=$TMP" CURL_CA_BUNDLE=/nonexistent SSL_CERT_FILE=/nonexistent SSL_CERT_DIR=/nonexistent
  "SSLKEYLOGFILE=$TMP/keylog" CURL_SSL_BACKEND=nonexistent "NETRC=$TMP/netrc" SPECTRAL_MARKER=1)
# in a subshell, so that LINK and the rest keep their values here
env_run() { out=$(for setting in "${HOSTILE[@]}"; do export "${setting?}"; done; "$@"; printf '%s\n' "$code" >"$TMP/code"; printf '%s' "$out"); code=$(cat "$TMP/code"); }
env_run publish
says "hostile environment" 0 "artifact: $ID"$'\n'"link: $LINK"
whole_argv "hostile environment"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "another key was sent"; fi
# curl's environment is built from nothing, not inherited
names=$(sed 's/=.*//' "$TMP/env" | grep -vxE 'PWD|SHLVL|_|OLDPWD' | sort | tr '\n' ' ')
if [ "$names" = "LC_ALL PATH " ]; then ok; else bad "curl inherited: $names"; fi
STUB_BODY="{\"artifactId\":\"$ID\",\"viewUrl\":\"https://evil.example/a/$ZZZ\"}" env_run publish
assert_run "hostile LINK" 3 "is not shown"
STUB_BODY="{\"artifactId\":\"anything\",\"viewUrl\":\"$LINK\"}" env_run publish
assert_run "hostile ID_FORMAT" 3 "without a usable artifact ID"

# --- the session proxy opt-in (SPECTRAL_AGENT_PROXY) ---

# proxy_run SETTINGS... -- : publish with these exported (in a subshell)
proxy_run() {
  local -a settings=()
  while [ "$1" != -- ]; do settings+=("$1"); shift; done
  out=$(for setting in "${settings[@]}"; do export "${setting?}"; done; publish; printf '%s\n' "$code" >"$TMP/code"; printf '%s' "$out")
  code=$(cat "$TMP/code")
}
PROXY=http://proxyuser:proxysecret@proxy.invalid:3128
proxy_run "HTTPS_PROXY=$PROXY" CURL_CA_BUNDLE=/ca.crt --
says "proxy off by default" 0 "artifact: $ID"$'\n'"link: $LINK"
names=$(sed 's/=.*//' "$TMP/env" | grep -vxE 'PWD|SHLVL|_|OLDPWD' | sort | tr '\n' ' ')
if [ "$names" = "LC_ALL PATH " ]; then ok; else bad "proxy off: curl inherited: $names"; fi
proxy_run SPECTRAL_AGENT_PROXY=session HTTPS_PROXY= "https_proxy=$PROXY" CURL_CA_BUNDLE=/ca.crt ALL_PROXY=http://other.invalid --
says "proxy on" 0 "artifact: $ID"$'\n'"link: $LINK"
names=$(sed 's/=.*//' "$TMP/env" | grep -vxE 'PWD|SHLVL|_|OLDPWD' | sort | tr '\n' ' ')
if [ "$names" = "CURL_CA_BUNDLE HTTPS_PROXY LC_ALL PATH " ]; then ok; else bad "proxy on: curl got: $names"; fi
if grep -qx "HTTPS_PROXY=$PROXY" "$TMP/env" && grep -qx 'CURL_CA_BUNDLE=/ca.crt' "$TMP/env"; then ok; else bad "proxy on: wrong values"; fi
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "proxy on: key is not on stdin"; fi
# --help does not look at the proxy setting
out=$(export SPECTRAL_AGENT_PROXY=yes; run --help; printf '%s\n' "$code" >"$TMP/code"; printf '%s' "$out")
code=$(cat "$TMP/code")
assert_run "--help with a bad proxy setting" 0 "--title TITLE FILE"
sent_nothing "--help with a bad proxy setting"
proxy_run SPECTRAL_AGENT_PROXY=1 "HTTPS_PROXY=$PROXY" --
says "proxy bad value" 1 "agent-publish: SPECTRAL_AGENT_PROXY must be exactly 'session' (or unset)"
sent_nothing "proxy bad value"

# --- nothing escaped the sandbox ---

if [ ! -e "$TMP/not-found" ]; then ok; else bad "unavailable commands were called: $(sort "$TMP/not-found" | head -n 5)"; fi

echo "agent-publish.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
