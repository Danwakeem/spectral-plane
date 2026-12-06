#!/usr/bin/env bash
# mutate.sh WORKTREE: plant one defect at a time; the suite must fail each time.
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
    printf 'caught  %-48s %s\n' "$1" "$(tail -n 1 <<<"$out")"; caught=$((caught + 1))
  fi
}
q="'"
plant "no 'set +xv' (bash -x)"               'set +xv #' '#'
plant "no 'set +a' (bash -a)"                 'set +a
' ''
plant "key in curl argv"                      '--config - ' '--config - -H "Authorization: Bearer $key" '
plant "key in jq argv"                        'jq -n --arg title' 'jq -n --arg k "$key" --arg title'
plant "key in curl environment"               'env -i PATH="$PATH"' 'env -i K="$key" PATH="$PATH"'
plant "key exported to every child"           'load_key
' 'load_key; export key
'
plant "locals keep the export attribute"      'local +x key=' 'local key='
plant "no env -i"                             'env -i PATH' 'env PATH'
plant "no -q (user curl config)"              'curl -q ' 'curl '
plant "redact does nothing"                   '${1//"$key"/[redacted]}' '$1'
plant "curl failure message unredacted"       '"$(redact "$1")" >&2' '"$1" >&2'
plant "API error unredacted"                  '$(redact "${error:-no error from the API in the response}")' '${error:-no error from the API in the response}'
plant "raw error body printed"                'die "not published (HTTP $status): ' 'echo "$body" >&2; die "not published (HTTP $status): '
plant "success ID unredacted"                 "link: %s\\n' \"\$(redact \"\$id\")\"" "link: %s\\n' \"\$id\""
plant "success link unredacted"               '"$(redact "$link")"' '"$link"'
plant "refused-link ID unredacted"            '      "$(redact "$id")" >&2' '      "$id" >&2'
plant "key echoed on stdout"                  '  load_key
' '  load_key; echo "$key"
'
plant "key on stderr"                         '  load_key
' '  load_key; echo "$key" >&2
'
plant "follows redirects"                     '--silent --show-error' '--location --silent --show-error'
plant "curl --retry"                          '--silent --show-error' '--retry 2 --silent --show-error'
plant "retry loop"                            '    unknown "request failed: $out"' '    env -i PATH="$PATH" curl -q "$URL" </dev/null >/dev/null 2>&1 || unknown "request failed: $out"'
plant "no --proto"                            "--proto '=https'" ''
plant "other host"                            'URL=https://spectral-api.spectral-plane.workers.dev' 'URL=https://example.com'
plant "link: any origin"                      "LINK=${q}^https://speck\.page/a/" "LINK=${q}^https://[^/]+/a/"
plant "link: unescaped dot"                   'speck\.page/a/[' 'speck.page/a/['
plant "link: no end anchor"                   "[A-Za-z0-9_-]+\$${q}" "[A-Za-z0-9_-]+${q}"
plant "no group/world check"                  '[ -z "$exposed" ] ||' 'true ||'
plant "key format unchecked"                  '[[ $dump =~ ^(3[0-9]|6[1-6]){64}(0a)?$ ]] ||' 'true ||'
plant "key may be in the page"                '[[ $content != *"$key"* ]] ||' 'true ||'
plant "credential files publishable"          '[ ! "$file" -ef "$secret" ] ||' 'true ||'
plant "no UTF-8 check"                        'iconv -f UTF-8 -t UTF-8 <"$file" >/dev/null 2>&1 ||' 'true ||'
plant "HTML through a variable"               '--rawfile html "$file"' '--arg html "$(<"$file")"'
plant "temporary file left"                   "trap 'rm -f \"\$request\"' EXIT" ':'
plant "5xx treated as not published"          '^4[0-9][0-9]$' '^[45][0-9][0-9]$'
plant "unknown outcome not said"              'echo "agent-publish: the outcome is unknown: an artifact may exist. Not retried." >&2' ':'
echo "mutations: $caught caught, $missed missed"
chmod -R u+rwx "$work" && rm -rf "$work"
