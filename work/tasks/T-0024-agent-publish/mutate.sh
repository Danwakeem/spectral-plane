#!/usr/bin/env bash
# mutate.sh WORKTREE: plant one defect at a time; the suite must fail each time.
# Needs TMPDIR set.
set -u
src=$1/scripts
work=$(mktemp -d "$TMPDIR/mutate.XXXXXX")
cp "$src/agent-publish.test.sh" "$work/"
caught=0 missed=0
plant() { # plant LABEL OLD NEW
  local text old=$2 new=$3
  text=$(<"$src/agent-publish")
  if [[ $text != *"$old"* ]]; then echo "NOT APPLIED  $1"; missed=$((missed + 1)); return; fi
  printf '%s\n' "${text/"$old"/"$new"}" >"$work/agent-publish"
  local out
  if out=$(bash "$work/agent-publish.test.sh" 2>&1); then
    echo "MISSED  $1"; missed=$((missed + 1))
  else
    printf 'caught  %-44s %s\n' "$1" "$(tail -n 1 <<<"$out")"; caught=$((caught + 1))
  fi
}
q="'"
at_load='  load_key
'
# the key: argv, environment, tracing, output
plant "no 'set +xv' (bash -x)"              'set +xv #' '#'
plant "no 'set +a' (bash -a)"               'set +a
' ''
plant "key in curl argv"                    '--config - ' '--config - -H "Authorization: Bearer $key" '
plant "key in jq argv"                      'jq -n --arg title' 'jq -n --arg k "$key" --arg title'
plant "key in curl environment"             'env -i PATH="$PATH"' 'env -i K="$key" PATH="$PATH"'
plant "key exported to every child"         "$at_load" '  load_key; export key
'
plant "locals keep the export attribute"    'local +x key=' 'local key='
plant "key on stdout"                       "$at_load" '  load_key; echo "$key"
'
plant "key on stderr"                       "$at_load" '  load_key; echo "$key" >&2
'
plant "last 12 characters of the key"       "$at_load" '  load_key; echo "${key: -12}" >&2
'
# response text
plant "curl failure shows the response"     'unknown "request failed (curl exit $rc, HTTP $status)"' 'unknown "request failed: $out"'
plant "curl's messages kept"                '"$URL" 2>/dev/null)' '"$URL" 2>&1)'
plant "unusable answer shows the body"      'unknown "the API answered HTTP $status (redirects are not followed)"' 'unknown "HTTP $status $body"'
plant "refusal shows the body"              '|| die "not published (HTTP $status)"' '|| die "not published (HTTP $status) $body"'
plant "unreadable status shown"             '[[ $status =~ ^[0-9]{3}$ ]] || status=unreadable' ':'
plant "message never withheld"              '! mentions_key "$message" ||' 'true ||'
plant "code pattern dropped"                '[[ ! $code =~ ^[a-z_]+$ ]] || ' ''
plant "code may be the key"                 ' || mentions_key "$code"' ''
plant "no lowercasing"                      'lower=${1,,}' 'lower=$1'
plant "no base64 check"                     '[[ $1 != *"${encoded%%=*}"* ]] || return 0' ':'
plant "only the whole key matched"          '*"${key:i:16}"*' '*"$key"*'
plant "17 characters needed"                'i <= ${#key} - 16; i++)); do
    [[ $lower != *"${key:i:16}"*' 'i <= ${#key} - 17; i++)); do
    [[ $lower != *"${key:i:17}"*'
plant "link may hold part of the key"       ' || mentions_key "$link"' ''
plant "error shape: extra members"          'keys == ["error"] and' 'has("error") and'
plant "error shape: several documents"      'length == 1 and (.[0]' 'length >= 1 and (.[0]'
plant "success: several documents"          'select(length == 1) | ' ''
# the request: host, options, retries
plant "URL from the environment"            'URL=https://spectral-api.spectral-plane.workers.dev/v1/artifacts' 'URL=${URL:-https://spectral-api.spectral-plane.workers.dev/v1/artifacts}'
plant "other host"                          'URL=https://spectral-api.spectral-plane.workers.dev' 'URL=https://example.com'
plant "--proxy"                             '--silent --max-time' '--proxy evil.example:80 --silent --max-time'
plant "--verbose"                           '--silent --max-time' '--verbose --max-time'
plant "--trace"                             '--silent --max-time' '--trace /dev/null --silent --max-time'
plant "follows redirects"                   '--silent --max-time' '--location --silent --max-time'
plant "curl --retry"                        '--silent --max-time' '--retry 2 --silent --max-time'
plant "retry loop"                          '  rc=$?
' '  rc=$?
  [ "$rc" -eq 0 ] || env -i PATH="$PATH" curl -q "$URL" </dev/null >/dev/null 2>&1
'
plant "no --proto"                          "--proto '=https'" ''
plant "no env -i"                           'env -i PATH' 'env PATH'
plant "no -q (user curl config)"            'curl -q ' 'curl '
# formats
plant "LINK from the environment"           "LINK=${q}" 'LINK=${LINK:-}'"${q}"
plant "link: any origin"                    "LINK=${q}^https://speck\.page/a/" "LINK=${q}^https://[^/]+/a/"
plant "link: unescaped dot"                 'speck\.page/a/[' 'speck.page/a/['
plant "link: any length"                    "z]{26}\$${q}" "z]+\$${q}"
plant "link: no end anchor"                 "z]{26}\$${q}" "z]{26}${q}"
plant "ID: any text"                        '[[ $id =~ $ID_FORMAT ]] ||' '[ -n "$id" ] ||'
# the key file
plant "KEY_FILE from the environment"       'KEY_FILE=$KEY_DIR/publish-key' 'KEY_FILE=${KEY_FILE:-$KEY_DIR/publish-key}'
plant "no group/world check"                '[ -z "$exposed" ] ||' 'true ||'
plant "key format unchecked"                '[[ $dump =~ ^(3[0-9]|6[1-6]){64}(0a)?$ ]] ||' 'true ||'
# FILE
plant "key may be in the page"              '[[ $content != *"$key"* ]] ||' 'true ||'
plant "credential files publishable"        '! cmp -s "$work/page" "$secret" ||' 'true ||'
plant "dotfiles not checked"                ' "$KEY_DIR"/.[!.]*' ''
plant "two-dot names not checked"           ' "$KEY_DIR"/..?*' ''
plant "no 'set +f'"                         'set +f #' '#'
plant "inherited failglob honoured"         'shopt -u failglob ' 'shopt -u '
plant "inherited nocasematch honoured"      ' nocasematch #' ' #'
plant "FILE read again after the copy"      '--rawfile html "$work/page"' '--rawfile html "$file"'
plant "no unchanged-bytes check"            'die "refused: FILE would not arrive unchanged (is it valid UTF-8?)"' ':'
plant "/dev and /proc allowed"              '/dev/* | /proc/*) die' '/nonexistent) die'
plant "HTML through a variable"             '--rawfile html "$work/page"' '--arg html "$(<"$work/page")"'
# outcomes and cleanup
plant "temporary files left"                "trap 'rm -rf \"\$work\"' EXIT" ':'
plant "5xx treated as not published"        '^4[0-9][0-9]$' '^[45][0-9][0-9]$'
plant "unknown outcome not said"            'echo "agent-publish: the outcome is unknown: an artifact may exist. Not retried." >&2' ':'
echo "mutations: $caught caught, $missed missed"
chmod -R u+rwx "$work" && rm -rf "$work"
