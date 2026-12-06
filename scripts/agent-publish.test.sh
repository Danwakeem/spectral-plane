#!/usr/bin/env bash
# scripts/agent-publish against a stubbed curl: no network, and never a real key.
# HOME always points into the temporary directory.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/agent-publish-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin" "$TMP/tools" "$TMP/tmp"

# Nothing here, or in the wrapper under test, may reach a command it was not given
# (LES-010): a lost function definition must fail, not run a system command.
for tool in bash env cat chmod cmp find grep head iconv jq ln mkdir mktemp od rm sed sort tr; do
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
echo call >>"$STUB_DIR/calls"
printf '%s\n' "$@" >>"$STUB_DIR/argv"
env >>"$STUB_DIR/env"
cat >>"$STUB_DIR/stdin"
while [ $# -gt 0 ]; do
  case $1 in
    --data-binary) cat "${2#@}" >"$STUB_DIR/sent" ;;
  esac
  shift
done
body=$(cat "$STUB_DIR/stub-body")
code=$(cat "$STUB_DIR/stub-exit")
if [ -n "$code" ]; then
  echo "curl: ($code) failed near $body" >&2
  printf '\n000'
  exit "$code"
fi
printf '%s\n%s' "$body" "$(cat "$STUB_DIR/stub-status")"
STUB
} >"$TMP/bin/curl"
# jq also runs after the key is loaded, so its argv and environment are recorded too.
for tool in jq od tr rm mktemp; do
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
GOOD="{\"artifactId\":\"$ID\",\"version\":1,\"viewUrl\":\"$LINK\"}"
API=https://spectral-api.spectral-plane.workers.dev/v1/artifacts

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
  rm -f "$TMP"/{argv,env,stdin,sent,calls,child-argv,child-env}
  : >"$TMP/calls"
  printf '%s' "${STUB_BODY-$GOOD}" >"$TMP/stub-body"
  printf '%s' "${STUB_STATUS-201}" >"$TMP/stub-status"
  printf '%s' "${STUB_EXIT-}" >"$TMP/stub-exit"
  # env -u: the STUB_ settings (which may hold the key) stay out of the wrapper.
  out=$(env -u STUB_BODY -u STUB_STATUS -u STUB_EXIT HOME="$HOME_DIR" TMPDIR="$TMP/tmp" \
    PATH="${RUN_PATH-$TMP/bin:$PATH}" "$BASH" ${BASH_FLAGS:+"$BASH_FLAGS"} "$HERE/agent-publish" "$@" 2>"$TMP/stderr")
  code=$?
  stdout=$out
  out="$stdout$(cat "$TMP/stderr")"
  # Checked after every run: no key (a part of it counts) in stdout, stderr, argv,
  # any child's environment or a file left behind; never more than one request.
  case $out in
    *"${KEY:0:16}"*) bad "key in output of: $*" ;;
  esac
  local record
  for record in argv env child-argv child-env; do
    if grep -qF -- "${KEY:0:16}" "$TMP/$record" 2>/dev/null; then bad "key in $record of: $*"; fi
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
# sent_once LABEL / sent_nothing LABEL
sent_once() { if [ "$(grep -c call "$TMP/calls")" -eq 1 ]; then ok; else bad "$1: not exactly one request"; fi; }
sent_nothing() { if [ ! -s "$TMP/calls" ]; then ok; else bad "$1: sent a request"; fi; }
unknown_outcome() {
  assert_run "$1" 3 "outcome is unknown: an artifact may exist. Not retried."
  sent_once "$1"
  if [ -z "$stdout" ]; then ok; else bad "$1: stdout: $stdout"; fi
}

# --- a publish ---

publish
assert_run "publish" 0 "artifact: $ID"$'\n'"link: $LINK"
sent_once "publish"
if [ "$(cat "$TMP/stdin")" = "header = \"Authorization: Bearer $KEY\"" ]; then ok; else bad "key is not passed on stdin"; fi
if [ "$(head -n 1 "$TMP/argv")" = -q ]; then ok; else bad "curl may read .curlrc: -q is not first"; fi
args=" $(tr '\n' ' ' <"$TMP/argv")"
for pair in "--config -" "--proto =https" "--max-time 60" "-X POST" "-H Content-Type: application/json" "-A spectral-agent-publish"; do
  if [[ $args == *" $pair "* ]]; then ok; else bad "curl lacks $pair"; fi
done
# the one URL is the constant host; nothing that follows, retries or loosens TLS
if [ "$(grep -c '://' "$TMP/argv")" -eq 1 ] && grep -qxF "$API" "$TMP/argv"; then ok; else bad "URLs: $(grep '://' "$TMP/argv")"; fi
if grep -qE '^(-[A-Za-z]*[Lk][A-Za-z]*|--location.*|--retry.*|--insecure|--next)$' "$TMP/argv"; then
  bad "curl follows, retries or skips checks"
else ok; fi
if grep -qx -- --rawfile "$TMP/child-argv"; then ok; else bad "child argv is not recorded"; fi
if grep -q '^HOME=' "$TMP/child-env"; then ok; else bad "child environment is not recorded"; fi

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

UPPER=A1F9C3D7E5B60824${KEY:16}
for content in '' '\n' "${KEY:1}" "${KEY:1}\\n" "${KEY}0" "$UPPER" "g${KEY:1}" "$KEY\\n\\n" "$KEY\\r\\n" "$KEY " \
  " $KEY" "\\n$KEY" "${KEY:0:32}\\n${KEY:32}" "$KEY\\0000" "${KEY:0:32}\\0000${KEY:32}" "$KEY\\n$KEY\\n" \
  "$KEY\\nurl = https://evil.example" "\"$KEY\"" "Bearer $KEY" "\\0357\\0273\\0277$KEY"; do
  key_file "$content"
  refused "key file '${content:0:12}…${content: -12}'" "exactly 64 lowercase hex"
done

for mode in 640 604 644 660 666; do
  key_file "$KEY" "$mode"
  refused "key file mode $mode" "group- or world-readable"
done
key_file "$KEY" 644
mv_target=$TMP/exposed-key
cat "$KEY_FILE" >"$mv_target"
chmod 644 "$mv_target"
rm -f "$KEY_FILE"
ln -s "$mv_target" "$KEY_FILE"
refused "symlink to a readable key file" "group- or world-readable"
chmod 600 "$mv_target"
publish
assert_run "a symlink is judged by its target's mode" 0 "$LINK"
key_file "$KEY" 400
publish
assert_run "key file mode 400" 0 "$LINK"
key_file

# --- never publish a credential ---

printf 'fake private key\n' >"$SECRETS/github-app.pem"
chmod 600 "$SECRETS/github-app.pem"
ln -s "$KEY_FILE" "$TMP/innocent.html"
ln "$SECRETS/github-app.pem" "$TMP/hardlink.html"
for target in "$KEY_FILE" "$TMP/innocent.html" "$SECRETS/github-app.pem" "$TMP/hardlink.html" \
  "$SECRETS/../spectral-plane/publish-key"; do
  run --title t "$target"
  assert_run "FILE $target" 1 "one of the credential files"
  sent_nothing "FILE $target"
done
printf '<p>%s</p>\n' "$KEY" >"$HARD"
run --title t "$HARD"
assert_run "FILE contains the key" 1 "contains the publish key"
sent_nothing "FILE contains the key"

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
for target in "$TMP/absent.html" "$TMP" /dev/null ""; do
  run --title t "$target"
  assert_run "FILE '$target'" 1 "not a readable file"
  sent_nothing "FILE '$target'"
done
for bytes in '\0377' '\0300\0257' '\0355\0240\0200' '\0342\0202'; do
  printf '<p>%b</p>' "$bytes" >"$HARD"
  run --title t "$HARD"
  assert_run "invalid UTF-8 $bytes" 1 "not valid UTF-8"
  sent_nothing "invalid UTF-8 $bytes"
done
for missing in curl env find iconv jq mktemp od rm tr; do
  rm -rf "$TMP/only"
  mkdir "$TMP/only"
  for tool in bash env cat find iconv curl jq mktemp od rm tr; do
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

for status in 400 401 404 413; do
  STUB_STATUS=$status STUB_BODY='{"error":{"code":"some_code","message":"some message"}}' publish
  assert_run "HTTP $status" 1 "not published (HTTP $status): some_code: some message"
  sent_once "HTTP $status"
  if [ -z "$stdout" ]; then ok; else bad "HTTP $status: stdout: $stdout"; fi
done
for body in '<html>error code: 1010</html>' '{}' '{"error":"x"}' '{"error":{"code":1,"message":"m"}}' ''; do
  STUB_STATUS=403 STUB_BODY=$body publish
  assert_run "4xx body '$body'" 1 "not published (HTTP 403): no error from the API"
done

# --- unknown outcomes: said so, and never retried ---

for status in 301 302 303 307 308; do
  STUB_STATUS=$status STUB_BODY='' publish
  unknown_outcome "redirect $status"
  assert_run "redirect $status is named" 3 "HTTP $status (redirects are not followed)"
done
for status in 000 100 200 202 500 502 503 520; do
  STUB_STATUS=$status publish
  unknown_outcome "HTTP $status"
done
for exit_code in 7 28 35 52 56; do
  STUB_EXIT=$exit_code STUB_BODY='' publish
  unknown_outcome "curl exit $exit_code"
  assert_run "curl exit $exit_code is shown" 3 "curl: ($exit_code)"
done
# a truncated or wrong answer to a successful status
for body in '' 'not json' "${GOOD:0:40}" '{}' '[]' "{\"artifactId\":\"$ID\"}" "{\"viewUrl\":\"$LINK\"}" \
  "{\"artifactId\":7,\"viewUrl\":\"$LINK\"}" "{\"artifactId\":\"a b\",\"viewUrl\":\"$LINK\"}" \
  "{\"artifactId\":\"$ID\",\"viewUrl\":null}"; do
  STUB_BODY=$body publish
  unknown_outcome "201 body '${body:0:40}'"
done

# --- a link on another origin is never printed ---

for link in https://evil.example/a/zzz http://speck.page/a/zzz https://speck.page.evil.example/a/zzz \
  https://speck.page@evil.example/a/zzz https://speck.page:8443/a/zzz https://speckxpage/a/zzz \
  https://spectral-view.spectral-plane.workers.dev/a/zzz https://speck.page/a/ https://speck.page/x/zzz \
  https://speck.page/a/../x 'https://speck.page/a/zzz?to=https://evil.example' ' https://speck.page/a/zzz' \
  'https://speck.page/a/zzz\nhttps://evil.example' 'xhttps://speck.page/a/zzz'; do
  STUB_BODY="{\"artifactId\":\"$ID\",\"viewUrl\":\"$link\"}" publish
  assert_run "link $link" 3 "artifact $ID was published, but its link is not on https://speck.page/a/"
  sent_once "link $link"
  if [ -z "$stdout" ] && [[ $out != *evil* && $out != *zzz* ]]; then ok; else bad "link $link was printed: $out"; fi
done

# --- the key never appears (run() checks output, argv and environments) ---

ECHO="{\"error\":{\"code\":\"$KEY\",\"message\":\"bad key $KEY, $KEY\"}}"
STUB_STATUS=401 STUB_BODY=$ECHO publish
assert_run "API error echoing the key" 1 "[redacted]: bad key [redacted], [redacted]"
# written with JSON escapes, it is the same key once jq has read it
escaped=''
for ((i = 0; i < ${#KEY}; i++)); do printf -v escaped '%s\\u%04x' "$escaped" "'${KEY:i:1}"; done
STUB_STATUS=400 STUB_BODY="{\"error\":{\"code\":\"c\",\"message\":\"$escaped\"}}" publish
assert_run "escaped echo" 1 "c: [redacted]"
STUB_EXIT=7 STUB_BODY="Authorization: Bearer $KEY" publish
assert_run "curl failure echoing the key" 3 "Bearer [redacted]"
STUB_STATUS="$KEY" publish
assert_run "status line echoing the key" 3 "[redacted]"
STUB_STATUS=500 STUB_BODY=$ECHO publish
unknown_outcome "500 echoing the key"
STUB_BODY="{\"artifactId\":\"$KEY\",\"viewUrl\":\"https://speck.page/a/$KEY\"}" publish
assert_run "success echoing the key" 0 "artifact: [redacted]"$'\n'"link: https://speck.page/a/[redacted]"
STUB_BODY="{\"artifactId\":\"$KEY\",\"viewUrl\":\"https://evil.example/\"}" publish
assert_run "refused link with the key as ID" 3 "artifact [redacted] was published"

for flags in -x -v -a; do
  BASH_FLAGS=$flags publish
  assert_run "bash $flags" 0 "$LINK"
  BASH_FLAGS=$flags STUB_STATUS=401 STUB_BODY=$ECHO publish
  assert_run "bash $flags, echoing error" 1 "[redacted]"
done
export SHELLOPTS
set -x
{ publish; set +x; } 2>/dev/null
export -n SHELLOPTS
assert_run "inherited SHELLOPTS=xtrace" 0 "$LINK"
# whatever the caller exported under the wrapper's own variable names
NAMES='key content out status body id link error exposed dump request title file secret tool'
for name in $NAMES; do export "$name=preset"; done
for flags in '' -a; do
  BASH_FLAGS=$flags publish
  assert_run "exported names $flags" 0 "$LINK"
  BASH_FLAGS=$flags STUB_STATUS=401 STUB_BODY=$ECHO publish
  assert_run "exported names, echoing error $flags" 1 "[redacted]"
done
for name in $NAMES; do unset "$name"; done
out=''

# curl's environment is built from nothing, not inherited
export HTTPS_PROXY=http://proxy.invalid ALL_PROXY=http://proxy.invalid SPECTRAL_MARKER=1 CURL_CA_BUNDLE=/nonexistent CURL_HOME=$TMP
publish
assert_run "scrubbed environment" 0 "$LINK"
unset HTTPS_PROXY ALL_PROXY SPECTRAL_MARKER CURL_CA_BUNDLE CURL_HOME
names=$(sed 's/=.*//' "$TMP/env" | grep -vxE 'PWD|SHLVL|_|OLDPWD' | sort | tr '\n' ' ')
if [ "$names" = "LC_ALL PATH " ]; then ok; else bad "curl inherited: $names"; fi

# --- nothing escaped the sandbox ---

if [ ! -e "$TMP/not-found" ]; then ok; else bad "unavailable commands were called: $(sort "$TMP/not-found" | head -n 5)"; fi

echo "agent-publish.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
