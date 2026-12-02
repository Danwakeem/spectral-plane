#!/usr/bin/env bash
# Offline behavioral tests for gh-agent-token, agent-gh and agent-git. They run
# with a scratch HOME, a throwaway key and stand-ins for curl and gh; the real
# App credentials are never read.
# shellcheck disable=SC2016 # literal $ in stand-in scripts is intended
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/agent-identity.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
trap 'exit 1' HUP INT TERM

passed=0
failed=0
out='' err='' code=0

ok() { passed=$((passed + 1)); }
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n%s\n' "$out" "$err" | sed 's/^/    /'
}
check() { # check LABEL COMMAND...
  local label=$1
  shift
  if "$@"; then ok; else not_ok "$label"; fi
}
has() { case $1 in *"$2"*) return 0 ;; *) return 1 ;; esac; }
lacks() { ! has "$1" "$2"; }

export HOME=$TMP/home
export STUB=$TMP/stub
export GIT_CONFIG_NOSYSTEM=1
unset XDG_CONFIG_HOME
CONF=$HOME/.config/spectral-plane
CACHE=$CONF/github-token-cache.json
FAKE='FAKE-installation-token-1'

# --- stand-ins: they record what they receive and answer like GitHub ---
mkdir -p "$TMP/bin" "$CONF" "$STUB"
cat >"$TMP/bin/curl" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$STUB/curl.args"
cat >"$STUB/curl.stdin"
url=${!#}
case $url in
  */installation) printf '{"id":77}\n%s' "${STUB_INSTALL_STATUS:-200}" ;;
  */access_tokens)
    printf '{"token":"%s","expires_at":"%s","repositories":[%s]}\n201' "$STUB_TOKEN" \
      "$(jq -rn 'now + 3600 | floor | todate')" \
      "${STUB_REPOS:-{\"full_name\":\"Danwakeem/spectral-plane\"\}}"
    ;;
  *) printf '{}\n404' ;;
esac
EOF
cat >"$TMP/bin/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"$STUB/gh.args"
printf '%s' "${GH_TOKEN-}" >"$STUB/gh.token"
printf '%s|%s|%s|%s' "${GITHUB_TOKEN-unset}" "${GH_HOST-}" "${GIT_SSH_COMMAND-}" "$(git config --get credential.helper)" >"$STUB/gh.env"
case $* in
  'api users/'*) echo 4242 ;;
esac
exit "${STUB_GH_EXIT:-0}"
EOF
chmod +x "$TMP/bin/curl" "$TMP/bin/gh"
export PATH="$TMP/bin:$PATH"
export STUB_TOKEN=$FAKE

openssl genrsa -out "$CONF/github-app.pem" 2048 2>/dev/null || { echo "cannot generate a test key"; exit 1; }
openssl rsa -in "$CONF/github-app.pem" -pubout -out "$TMP/public.pem" 2>/dev/null
echo '{"app_id":123456,"slug":"test-agents"}' >"$CONF/github-app.json"

run() { # run SCRIPT ARGS...: sets $out, $err and $code
  local script=$1
  shift
  "$BASH" "$HERE/$script" "$@" >"$TMP/out" 2>"$TMP/err" </dev/null
  code=$?
  out=$(cat "$TMP/out")
  err=$(cat "$TMP/err")
}
reset() { rm -f "$CACHE" "$STUB"/*; }
calls() { if [ -f "$STUB/curl.args" ]; then grep -c . "$STUB/curl.args"; else echo 0; fi; }
mode() { find "$1" -prune -perm 600 | grep -q .; }
decode() { # base64url to bytes
  local s
  s=$(printf '%s' "$1" | tr -- '-_' '+/')
  while [ $((${#s} % 4)) -ne 0 ]; do s="$s="; done
  printf '%s' "$s" | openssl base64 -d -A
}

# --- minting: output, JWT, request shape, cache ---
reset
before=$(date +%s)
run gh-agent-token
after=$(date +%s)
check "mint succeeds" [ "$code" -eq 0 ]
check "stdout is exactly the token" [ "$out" = "$FAKE" ]
check "nothing on stderr" [ -z "$err" ]
check "cache is 0600" mode "$CACHE"
check "no temporary files left" [ -z "$(find "$CONF" -name '.token-cache.*')" ]
args=$(cat "$STUB/curl.args")
check "asks for this repository's installation" has "$args" "https://api.github.com/repos/Danwakeem/spectral-plane/installation"
check "token request is restricted to this repository" has "$args" '{"repositories":["spectral-plane"]} https://api.github.com/app/installations/77/access_tokens'
check "curl ignores ~/.curlrc" has "$args" "-q "

jwt=$(sed -n 's/^header = "Authorization: Bearer \(.*\)"$/\1/p' "$STUB/curl.stdin")
check "the JWT is sent on curl's stdin" [ -n "$jwt" ]
check "the JWT is not in curl's arguments" lacks "$args" "${jwt%%.*}"
IFS=. read -r h p s extra <<<"$jwt"
check "the JWT has three parts" [ -n "$h" ] && check "no fourth part" [ -n "$s" ] && check "no extra" [ -z "$extra" ]
check "JWT is unpadded base64url" lacks "$jwt" "="
check "JWT has no + or /" [ "$jwt" = "$(printf '%s' "$jwt" | tr -d '+/')" ]
check "JWT header" [ "$(decode "$h" | jq -cS .)" = '{"alg":"RS256","typ":"JWT"}' ]
claims=$(decode "$p")
check "iss is the app id" [ "$(jq -r .iss <<<"$claims")" = 123456 ]
iat=$(jq .iat <<<"$claims")
exp=$(jq .exp <<<"$claims")
check "iat is 60 s in the past" [ "$iat" -ge $((before - 61)) ] && check "iat upper bound" [ "$iat" -le $((after - 60)) ]
check "exp is in the future, at most 9 minutes" [ "$exp" -gt "$after" ] && check "exp bound" [ "$exp" -le $((after + 540)) ]
decode "$s" >"$TMP/signature"
check "signature verifies with the public key" \
  openssl dgst -sha256 -verify "$TMP/public.pem" -signature "$TMP/signature" <(printf '%s.%s' "$h" "$p") >/dev/null

# --- cache expiry ---
cached() { # cached SECONDS-LEFT [APP-ID]
  jq -n --argjson left "$1" --argjson id "${2:-123456}" \
    '{app_id: $id, token: "FAKE-cached", expires_at: (now + $left | floor | todate)}' >"$CACHE"
}
reuses() { # reuses LABEL SECONDS-LEFT WANT-TOKEN WANT-CURL-CALLS [APP-ID]
  reset
  cached "$2" "${5:-}"
  run gh-agent-token
  check "$1: token" [ "$out" = "$3" ]
  check "$1: requests" [ "$(calls)" -eq "$4" ]
}
reuses "fresh cache is reused" 3600 FAKE-cached 0
reuses "more than 5 minutes left is reused" 360 FAKE-cached 0
reuses "less than 5 minutes left is renewed" 240 "$FAKE" 2
reuses "expired is renewed" -10 "$FAKE" 2
reuses "another app's cache is not used" 3600 "$FAKE" 2 999
reset
echo 'garbage' >"$CACHE"
run gh-agent-token
check "corrupt cache is replaced" [ "$out" = "$FAKE" ]
# A non-UTC zone with daylight saving must not shift the expiry.
reset
cached 240
TZ=America/New_York run gh-agent-token
check "expiry does not depend on TZ" [ "$out" = "$FAKE" ]

# --- failures: closed, and no token or JWT in the messages ---
refused() { # refused LABEL MESSAGE
  check "$1: fails" [ "$code" -ne 0 ]
  check "$1: no output" [ -z "$out" ]
  check "$1: says why" has "$err" "$2"
  check "$1: no token in the message" lacks "$err" FAKE
  check "$1: no JWT in the message" lacks "$err" "$h"
  check "$1: nothing cached" [ ! -e "$CACHE" ]
}
reset
STUB_REPOS='{"full_name":"Danwakeem/spectral-plane"},{"full_name":"Danwakeem/other"}' run gh-agent-token
refused "token covering a second repository" "not restricted"
reset
STUB_REPOS=' ' run gh-agent-token
refused "token with no repository list" "not restricted"
reset
STUB_INSTALL_STATUS=401 run gh-agent-token
refused "GitHub rejects the JWT" "HTTP 401"
reset
cp "$CONF/github-app.pem" "$TMP/key.bak"
echo 'not a key' >"$CONF/github-app.pem"
run gh-agent-token
refused "unusable key" "could not sign"
cp "$TMP/key.bak" "$CONF/github-app.pem"

# Missing credentials, even with a still-valid cached token: nothing runs.
for file in github-app.pem github-app.json; do
  reset
  cached 3600
  mv "$CONF/$file" "$TMP/moved"
  for script in gh-agent-token agent-gh agent-git; do
    run "$script" version
    [ "$script" != gh-agent-token ] || run "$script"
    check "$script without $file fails" [ "$code" -ne 0 ]
    check "$script without $file prints nothing on stdout" [ -z "$out" ]
    check "$script without $file names it" has "$err" "$file"
  done
  check "gh never ran without $file" [ ! -e "$STUB/gh.args" ]
  mv "$TMP/moved" "$CONF/$file"
done

# --- agent-gh ---
reset
GITHUB_TOKEN=FAKE-founder GH_HOST=example.com run agent-gh pr view 5 --json 'a b'
check "agent-gh passes arguments through" [ "$(cat "$STUB/gh.args")" = "pr view 5 --json a b" ]
check "agent-gh gives gh the bot token" [ "$(cat "$STUB/gh.token")" = "$FAKE" ]
check "agent-gh pins host, drops other tokens, blocks SSH and stored credentials" \
  [ "$(cat "$STUB/gh.env")" = "unset|github.com|false|" ]
check "agent-gh prints no token itself" lacks "$out$err" FAKE
STUB_GH_EXIT=4 run agent-gh pr checks
check "agent-gh keeps gh's exit code" [ "$code" -eq 4 ]

# --- agent-git ---
reset
# The founder's setup: own identity, signing, a credential helper and an SSH remote.
cat >"$HOME/.gitconfig" <<'EOF'
[user]
	name = Founder
	email = founder@example.com
[commit]
	gpgsign = true
[credential]
	helper = "!f() { echo username=founder; echo password=FAKE-founder; }; f"
[credential "https://github.com"]
	helper = "!f() { echo username=founder; echo password=FAKE-founder; }; f"
EOF
git init --quiet "$TMP/repo"
cd "$TMP/repo" || exit 1
git remote add origin git@github.com:Danwakeem/spectral-plane.git
echo x >file
git add file

run agent-git commit -m 'T-0000: test'
check "agent-git commits" [ "$code" -eq 0 ]
check "agent-git prints no token on commit" lacks "$out$err" FAKE
bot='test-agents[bot] <4242+test-agents[bot]@users.noreply.github.com>'
check "author and committer are the bot" \
  [ "$(git log -1 --format='%an <%ae>|%cn <%ce>')" = "$bot|$bot" ]
check "bot user id is looked up with an escaped login" has "$(cat "$STUB/gh.args")" "api users/test-agents%5Bbot%5D --jq .id"
check "bot user id is cached in the App json" [ "$(jq -c . "$CONF/github-app.json")" = '{"app_id":123456,"slug":"test-agents","bot_user_id":4242}' ]
check "App json stays 0600" mode "$CONF/github-app.json"
rm -f "$STUB/gh.args"
run agent-git status --short
check "bot user id is looked up only once" [ ! -e "$STUB/gh.args" ]

for remote in git@github.com:Danwakeem/spectral-plane.git ssh://git@github.com/Danwakeem/spectral-plane.git; do
  git remote set-url origin "$remote"
  run agent-git remote get-url --push origin
  check "push URL for $remote is HTTPS" [ "$out" = https://github.com/Danwakeem/spectral-plane.git ]
done
check "the configured remote is unchanged" [ "$(git config remote.origin.url)" = ssh://git@github.com/Danwakeem/spectral-plane.git ]

# What git would send to GitHub: the bot token only, never the founder's helpers.
filled=$(printf 'protocol=https\nhost=github.com\n\n' | "$BASH" "$HERE/agent-git" credential fill 2>&1)
check "credentials for github.com are the bot token" has "$filled" "password=$FAKE"
check "no founder credential" lacks "$filled" founder
filled=$(printf 'protocol=https\nhost=example.com\n\n' | "$BASH" "$HERE/agent-git" credential fill 2>&1)
check "no token for another host" lacks "$filled" "$FAKE"
check "no founder credential for another host" lacks "$filled" FAKE-founder

# A real push, traced: the token stays out of the arguments and the output.
git init --quiet --bare "$TMP/bare.git"
GIT_TRACE=1 run agent-git push "$TMP/bare.git" HEAD:refs/heads/t
check "push works" [ "$code" -eq 0 ]
check "no token in traced arguments or output" lacks "$out$err" "$FAKE"

printf '#!/bin/sh\necho used >"%s/ssh.used"\n' "$STUB" >"$TMP/bin/ssh"
chmod +x "$TMP/bin/ssh"
GIT_SSH=$TMP/bin/ssh run agent-git ls-remote git@example.invalid:o/r.git
check "an SSH remote fails" [ "$code" -ne 0 ]
check "ssh is never run" [ ! -e "$STUB/ssh.used" ]

for entry in 'machine github.com login founder password x' 'default login founder password x'; do
  echo "$entry" >"$HOME/.netrc"
  run agent-git status
  check "netrc entry '${entry%% login*}' is refused" has "$err" ".netrc"
  check "netrc entry '${entry%% login*}' stops git" [ "$code" -ne 0 ]
done
echo 'machine example.com login a password b' >"$HOME/.netrc"
run agent-git status
check "an unrelated netrc is fine" [ "$code" -eq 0 ]

# Tracing the wrappers must not reveal the token.
for script in gh-agent-token agent-gh agent-git; do
  reset
  args=version
  [ "$script" != gh-agent-token ] || args=''
  # shellcheck disable=SC2086 # empty means no argument
  "$BASH" -x "$HERE/$script" $args >/dev/null 2>"$TMP/err" </dev/null
  err=$(cat "$TMP/err")
  check "bash -x $script shows no token" lacks "$err" "$FAKE"
done

echo "agent-identity tests (bash $BASH_VERSION): $passed checks passed, $failed failed"
[ "$failed" -eq 0 ]
