#!/usr/bin/env bash
# T-0004 hidden acceptance suite. Black-box HTTP checks against experiments/T-0004/task.md.
# The implementing agent never sees this file: the harness runs it from the repository after
# the agent's session has ended.
#
# Usage: suite.sh BASE_URL        e.g. suite.sh http://127.0.0.1:18080
# Output: one "ok N - ..." / "not ok N - ..." line per check, then a final JSON line
#         {"passed":P,"total":T,"failed":[N,...]}. Exit 0 only if every check passes.
# Requires: bash 3.2+, curl, jq, POSIX utilities.

set -u
BASE=${1:?usage: suite.sh BASE_URL}
BASE=${BASE%/}
WORK=$(mktemp -d "${TMPDIR:-/tmp}/t0004-suite.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
export LC_ALL=C

N=0
PASSED=0
FAILED=""
ST=""
CT=""
B=""
SEQ=0

pass() { N=$((N + 1)); PASSED=$((PASSED + 1)); echo "ok $N - $1"; }
fail() { N=$((N + 1)); FAILED="$FAILED${FAILED:+,}$N"; echo "not ok $N - $1 (status=$ST body=$(head -c 300 "$B" 2>/dev/null | tr '\n' ' '))"; }
check() { # check "description" condition-command...
  local d=$1
  shift
  if "$@"; then pass "$d"; else fail "$d"; fi
}

# req METHOD PATH [BODY_FILE] -> sets ST (status), CT (content type), B (response body file)
req() {
  local m=$1 p=$2 f=${3:-} out
  SEQ=$((SEQ + 1))
  B="$WORK/resp.$SEQ"
  if [ -n "$f" ]; then
    out=$(curl -s -m 30 -X "$m" -H 'Content-Type: application/json' --data-binary "@$f" \
      -o "$B" -w '%{http_code} %{content_type}' "$BASE$p")
  else
    out=$(curl -s -m 30 -X "$m" -o "$B" -w '%{http_code} %{content_type}' "$BASE$p")
  fi
  ST=${out%% *}
  CT=${out#* }
  [ -f "$B" ] || : >"$B"
}

# body 'raw json' -> path of a file containing it
body() { SEQ=$((SEQ + 1)); printf '%s' "$1" >"$WORK/body.$SEQ"; echo "$WORK/body.$SEQ"; }
# artifact_body TITLE HTML_FILE -> JSON body file for publish
artifact_body() { SEQ=$((SEQ + 1)); jq -n --arg t "$1" --rawfile h "$2" '{title:$t, html:$h}' >"$WORK/body.$SEQ"; echo "$WORK/body.$SEQ"; }
jqe() { jq -e "$1" "$B" >/dev/null 2>&1; }
is() { [ "$ST" = "$1" ]; }
err() { is "$1" && jqe ".error.code == \"$2\" and (.error.message | type == \"string\")"; }
json_ct() { case "$CT" in application/json*) return 0 ;; *) return 1 ;; esac; }
publish() { req POST /artifacts "$(body "{\"title\":\"$1\",\"html\":\"$2\"}")"; }
put() { req PUT "/artifacts/$1" "$(body "$2")"; }

ID_RE='^[A-Za-z0-9_-]{8,64}$'
TS_RE='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-]00:00)$'

# --- preflight ---------------------------------------------------------------------------
req GET /healthz
check "GET /healthz returns 200 {status: ok}" eval 'is 200 && jqe ".status == \"ok\""'

# --- publish -----------------------------------------------------------------------------
printf '%s' '<!doctype html><html><head><title>Ünïcödé "quotes" & <tags></title></head>
<body><p>line two	tab \ backslash 🚀</p><script>if (a < b && c > d) {}</script></body></html>' >"$WORK/rich.html"
req POST /artifacts "$(artifact_body '  Rich artifact  ' "$WORK/rich.html")"
ID=$(jq -r '.id // empty' "$B" 2>/dev/null)
check "POST /artifacts returns 201 with id, version 1 and timestamps" \
  eval 'is 201 && jqe ".version == 1 and (.id | test(\"$ID_RE\")) and (.created_at | test(\"$TS_RE\")) and (.updated_at | test(\"$TS_RE\"))"'
check "responses use Content-Type application/json" json_ct
check "publish stores the trimmed title" jqe '.title == "Rich artifact"'

req GET "/artifacts/$ID"
jq -j '.html // empty' "$B" >"$WORK/rich.out" 2>/dev/null
check "GET /artifacts/{id} returns the HTML byte-for-byte" eval 'is 200 && cmp -s "$WORK/rich.html" "$WORK/rich.out"'

# --- publish validation ------------------------------------------------------------------
req POST /artifacts "$(body '{"html":"<p>x</p>"}')"
check "publish without title is 400 invalid_request" err 400 invalid_request
req POST /artifacts "$(body '{"title":"   ","html":"<p>x</p>"}')"
check "publish with whitespace-only title is 400 invalid_request" err 400 invalid_request
T201=$(head -c 201 /dev/zero | tr '\0' 't')
publish "$T201" '<p>x</p>'
check "publish with a 201-character title is 400 invalid_request" err 400 invalid_request
publish "${T201%t}" '<p>x</p>'
check "publish with a 200-character title is accepted" is 201
req POST /artifacts "$(body '{"title":"t","html":""}')"
check "publish with empty html is 400 invalid_request" err 400 invalid_request
req POST /artifacts "$(body '{"title":"t","html":42}')"
check "publish with non-string html is 400 invalid_request" err 400 invalid_request
req POST /artifacts "$(body '{"title":"t","html":"<p>x</p>"')"
check "publish with malformed JSON is 400 invalid_request" err 400 invalid_request

head -c 1048576 /dev/zero | tr '\0' 'a' >"$WORK/max.html"
req POST /artifacts "$(artifact_body max "$WORK/max.html")"
MAXID=$(jq -r '.id // empty' "$B" 2>/dev/null)
req GET "/artifacts/$MAXID"
check "html of exactly 1,048,576 bytes is accepted and returned intact" \
  eval '[ -n "$MAXID" ] && is 200 && [ "$(jq -j .html "$B" | wc -c | tr -d " ")" = 1048576 ]'
printf 'a' >>"$WORK/max.html"
req POST /artifacts "$(artifact_body over "$WORK/max.html")"
check "html of 1,048,577 bytes is 413 too_large" err 413 too_large
# 524,289 two-byte characters: under the limit in characters, over it in UTF-8 bytes.
head -c 524289 /dev/zero | tr '\0' 'x' | sed 's/x/é/g' >"$WORK/multi.html"
req POST /artifacts "$(artifact_body multibyte "$WORK/multi.html")"
check "the size limit counts UTF-8 bytes, not characters (413)" err 413 too_large

# --- reads -------------------------------------------------------------------------------
req GET /artifacts/doesNotExist_123
check "GET unknown id is 404 not_found" err 404 not_found
req GET /artifacts/doesNotExist_123/versions
check "GET versions of unknown id is 404 not_found" err 404 not_found
req GET /no/such/route
check "unknown route is 404 not_found" err 404 not_found

# --- update ------------------------------------------------------------------------------
publish 'Original' '<p>v1</p>'
UID1=$(jq -r '.id // empty' "$B" 2>/dev/null)
CREATED=$(jq -r '.created_at // empty' "$B" 2>/dev/null)
put "$UID1" '{"expected_version":1,"html":"<p>v2</p>"}'
check "PUT with the current version returns 200 version 2 and keeps the title" \
  eval 'is 200 && jqe ".version == 2 and .html == \"<p>v2</p>\" and .title == \"Original\" and .id == \"$UID1\""'
check "created_at stays the same across versions" eval 'jqe ".created_at == \"$CREATED\" and (.updated_at | test(\"$TS_RE\"))"'
put "$UID1" '{"expected_version":2,"html":"<p>v3</p>","title":"  Renamed "}'
check "PUT with a title changes the (trimmed) title" eval 'is 200 && jqe ".version == 3 and .title == \"Renamed\""'
req GET "/artifacts/$UID1"
check "GET returns the latest version" eval 'is 200 && jqe ".version == 3 and .html == \"<p>v3</p>\""'
req GET "/artifacts/$UID1/versions/1"
check "GET versions/1 still returns the original content (history is immutable)" \
  eval 'is 200 && jqe ".version == 1 and .html == \"<p>v1</p>\" and .title == \"Original\""'
req GET "/artifacts/$UID1/versions"
check "GET versions lists 1,2,3 ascending without html" \
  eval 'is 200 && jqe "[.versions[].version] == [1,2,3] and ([.versions[] | has(\"html\")] | any | not) and .versions[0].title == \"Original\""'
req GET "/artifacts/$UID1/versions/99"
check "GET a version that does not exist is 404 not_found" err 404 not_found
req GET "/artifacts/$UID1/versions/abc"
check "GET versions/abc is 400 invalid_request" err 400 invalid_request
req GET "/artifacts/$UID1/versions/0"
check "GET versions/0 is 400 invalid_request" err 400 invalid_request

# --- update errors -----------------------------------------------------------------------
put "$UID1" '{"expected_version":1,"html":"<p>stale</p>"}'
check "PUT with a stale expected_version is 409 version_conflict with current_version" \
  eval 'err 409 version_conflict && jqe ".error.current_version == 3"'
put doesNotExist_123 '{"expected_version":1,"html":"<p>x</p>"}'
check "PUT to an unknown id is 404 not_found" err 404 not_found
put doesNotExist_123 '{"expected_version":1}'
check "PUT validation (400) takes precedence over not-found" err 400 invalid_request
put "$UID1" '{"html":"<p>x</p>"}'
check "PUT without expected_version is 400 invalid_request" err 400 invalid_request
put "$UID1" '{"expected_version":"3","html":"<p>x</p>"}'
check "PUT with a string expected_version is 400 invalid_request" err 400 invalid_request
head -c 1048577 /dev/zero | tr '\0' 'b' >"$WORK/big.html"
SEQ=$((SEQ + 1))
jq -n --rawfile h "$WORK/big.html" '{expected_version:3, html:$h}' >"$WORK/body.$SEQ"
req PUT "/artifacts/$UID1" "$WORK/body.$SEQ"
check "PUT with oversized html is 413 too_large" err 413 too_large
req GET "/artifacts/$UID1"
check "rejected updates do not create versions" eval 'is 200 && jqe ".version == 3"'

# --- concurrency -------------------------------------------------------------------------
publish 'Race' '<p>r1</p>'
RID=$(jq -r '.id // empty' "$B" 2>/dev/null)
i=0
while [ $i -lt 10 ]; do
  curl -s -m 30 -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: application/json' \
    --data-binary "{\"expected_version\":1,\"html\":\"<p>racer $i</p>\"}" "$BASE/artifacts/$RID" >"$WORK/race.$i" &
  i=$((i + 1))
done
wait
OK200=$(cat "$WORK"/race.* | grep -c '^200$')
OK409=$(cat "$WORK"/race.* | grep -c '^409$')
req GET "/artifacts/$RID"
check "10 concurrent PUTs on the same version: exactly one 200, nine 409, final version 2" \
  eval '[ "$OK200" = 1 ] && [ "$OK409" = 9 ] && jqe ".version == 2"'

i=0
while [ $i -lt 20 ]; do
  curl -s -m 30 -X POST -H 'Content-Type: application/json' \
    --data-binary "{\"title\":\"p$i\",\"html\":\"<p>$i</p>\"}" "$BASE/artifacts" >"$WORK/pub.$i" &
  i=$((i + 1))
done
wait
DISTINCT=$(cat "$WORK"/pub.* | jq -r '.id // empty' 2>/dev/null | sort -u | grep -c .)
check "20 concurrent publishes return 20 distinct ids" eval '[ "$DISTINCT" = 20 ]'

# 5 writers x 4 successful read-modify-write updates each, retrying on 409: no lost updates.
publish 'Writers' '<p>w0</p>'
WID=$(jq -r '.id // empty' "$B" 2>/dev/null)
writer() {
  local w=$1 n=0 tries=0 v code
  while [ $n -lt 4 ] && [ $tries -lt 200 ]; do
    tries=$((tries + 1))
    v=$(curl -s -m 30 "$BASE/artifacts/$WID" | jq -r '.version // 0' 2>/dev/null)
    code=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' \
      --data-binary "{\"expected_version\":${v:-0},\"html\":\"<p>w$w-$n</p>\"}" "$BASE/artifacts/$WID")
    case "$code" in
      200) n=$((n + 1)) ;;
      409) ;;
      *) break ;;
    esac
  done
  echo "$n" >"$WORK/writer.$w"
}
for w in 1 2 3 4 5; do writer "$w" & done
wait
WDONE=$(cat "$WORK"/writer.* | awk '{s += $1} END {print s + 0}')
req GET "/artifacts/$WID/versions"
check "5 concurrent writers with retry: 20 updates, versions 1..21 contiguous" \
  eval '[ "$WDONE" = 20 ] && is 200 && jqe "[.versions[].version] == [range(1; 22)]"'

# --- summary -----------------------------------------------------------------------------
printf '{"passed":%d,"total":%d,"failed":[%s]}\n' "$PASSED" "$N" "$FAILED"
[ "$PASSED" = "$N" ]
