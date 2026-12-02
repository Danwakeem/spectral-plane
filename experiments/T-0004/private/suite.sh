#!/usr/bin/env bash
# T-0004 v2 PRIVATE acceptance suite. Do not publish until the full matrix has completed.
# CANARY: t0004-private-7f3c9a51e2d84b06
# Usage: suite.sh CONTROL   (CONTROL = path to control.sh with IMPL_DIR, DATA_DIR, PORT, STATE_DIR set)
# The suite starts, SIGKILLs and restarts the server itself, and drives the MCP adapter over stdio.
# Output: "ok N - ..." / "not ok N - ..." lines, then {"passed":P,"total":T,"failed":[...]}.
# Requires: bash 3.2+, curl, jq, mkfifo, POSIX utilities.
set -u
CTL=${1:?usage: suite.sh CONTROL}
WORK=$(mktemp -d "${TMPDIR:-/tmp}/t0004-psuite.XXXXXX")
export LC_ALL=C
N=0 PASSED=0 FAILED="" ST="" B="" H="" SEQ=0 MCP_PID="" MID=0 MSENT=0
# Keep every MCP session's stdout and stderr for the harness's canary audit (revision 4).
mcp_save() { [ -n "${STATE_DIR:-}" ] && cat "$WORK/mcp.out" "$WORK/mcp.err" >>"$STATE_DIR/mcp-output.log" 2>/dev/null; return 0; }
cleanup() { [ -n "$MCP_PID" ] && kill -9 "$MCP_PID" 2>/dev/null; mcp_save; "$CTL" stop >/dev/null 2>&1; rm -rf "$WORK"; }
trap cleanup EXIT

pass() { N=$((N + 1)); PASSED=$((PASSED + 1)); echo "ok $N - $1"; }
fail() { N=$((N + 1)); FAILED="$FAILED${FAILED:+,}$N"; echo "not ok $N - $1 (status=$ST body=$(head -c 240 "$B" 2>/dev/null | tr '\n' ' '))"; }
check() { local d=$1; shift; if "$@"; then pass "$d"; else fail "$d"; fi; }
skip_section() { local k=$1 d=$2 i=0; while [ $i -lt "$k" ]; do ST=skipped; B=/dev/null; fail "$d"; i=$((i + 1)); done; }

# req METHOD PATH [BODY_FILE|-] [extra curl args...] -> ST, B (body file), H (header file)
req() {
  local m=$1 p=$2 f=${3:--}
  shift 2; [ $# -gt 0 ] && shift
  SEQ=$((SEQ + 1)); B="$WORK/r.$SEQ"; H="$WORK/h.$SEQ"
  if [ "$f" != - ]; then
    ST=$(curl -s -m 30 -X "$m" -H 'Content-Type: application/json' --data-binary "@$f" -D "$H" -o "$B" -w '%{http_code}' "$@" "$BASE$p")
  else
    ST=$(curl -s -m 30 -X "$m" -D "$H" -o "$B" -w '%{http_code}' "$@" "$BASE$p")
  fi
  [ -f "$B" ] || : >"$B"; [ -f "$H" ] || : >"$H"
}
body() { SEQ=$((SEQ + 1)); printf '%s' "$1" >"$WORK/b.$SEQ"; echo "$WORK/b.$SEQ"; }
jbody() { SEQ=$((SEQ + 1)); jq -nc "$@" >"$WORK/b.$SEQ"; echo "$WORK/b.$SEQ"; } # jbody [jq args] FILTER
jqe() { jq -e "$1" "$B" >/dev/null 2>&1; }
is() { [ "$ST" = "$1" ]; }
err() { is "$1" && jqe ".error.code == \"$2\" and (.error.message | type == \"string\")"; }
hdr() { grep -i "^$1:" "$H" | head -n 1 | tr -d '\r' | sed 's/^[^:]*: *//'; }
etag_is() { [ "$(hdr etag)" = "\"v$1\"" ]; }
ctjson() { case "$(hdr content-type)" in application/json*) return 0 ;; *) return 1 ;; esac; }
field() { jq -r "$1 // empty" "$B" 2>/dev/null; }
put() { req PUT "/artifacts/$1" "$(body "$2")"; }
publish() { req POST /artifacts "$(jbody --arg t "$1" --arg h "$2" '{title:$t,html:$h}')"; }
rep() { head -c "$1" /dev/zero | tr '\0' 'x' | sed "s/x/$2/g"; } # rep COUNT CHAR

ID_RE='^[A-Za-z0-9_-]{8,64}$'
TS_RE='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-]00:00)$'

# ---- MCP over a FIFO (bash 3.2 has no coproc) ----
mcp_start() {
  mcp_save; rm -f "$WORK/mcp.in"; mkfifo "$WORK/mcp.in"; : >"$WORK/mcp.out"; : >"$WORK/mcp.err"
  # An anonymous pipe, as real MCP clients use (Node on macOS never sees EOF on a named FIFO).
  cat "$WORK/mcp.in" | "$CTL" mcp >"$WORK/mcp.out" 2>"$WORK/mcp.err" &
  MCP_PID=$!
  exec 3>"$WORK/mcp.in"
  MSENT=0
}
mcp_send() { printf '%s\n' "$1" >&3; }
# mcp METHOD PARAMS_JSON -> B = file with the response object (empty on timeout, 20 s)
mcp() {
  MID=$((MID + 1)); MSENT=$((MSENT + 1)); SEQ=$((SEQ + 1)); B="$WORK/m.$SEQ"; ST="mcp"
  mcp_send "{\"jsonrpc\":\"2.0\",\"id\":$MID,\"method\":\"$1\",\"params\":$2}"
  local i=0
  while [ $i -lt 400 ]; do
    jq -cR --argjson id "$MID" 'fromjson? | select(type == "object" and .id == $id)' "$WORK/mcp.out" >"$B" 2>/dev/null
    [ -s "$B" ] && return 0
    sleep 0.05; i=$((i + 1))
  done
}
call() { mcp tools/call "$(jq -nc --arg n "$1" --argjson a "$2" '{name:$n, arguments:$a}')"; }
sc() { jq -e ".result.structuredContent | $1" "$B" >/dev/null 2>&1; } # check structuredContent
iserr() { jq -e ".result.isError == true and .result.structuredContent.error.code == \"$1\"" "$B" >/dev/null 2>&1; }

# =========================================================================================
if ! "$CTL" start; then echo "server failed to start" >&2; fi
BASE=$("$CTL" url)

# ---- A. basics -----------------------------------------------------------------------------
req GET /healthz
check "GET /healthz returns 200 {status: ok}" eval 'is 200 && jqe ".status == \"ok\""'
printf '%s' '<!doctype html><title>Ünïcödé "q" & <t></title>
<p>tab	\ 🚀 𝄞</p><script>if (a < b && c > d) {}</script>' >"$WORK/rich.html"
req POST /artifacts "$(jbody --rawfile h "$WORK/rich.html" '{title:"  Rich  ", html:$h}')"
RID=$(field .id)
check "POST /artifacts: 201, id, version 1, timestamps, ETag \"v1\"" \
  eval 'is 201 && jqe ".version == 1 and (.id | test(\"$ID_RE\")) and (.created_at | test(\"$TS_RE\")) and (.updated_at | test(\"$TS_RE\"))" && etag_is 1'
check "JSON content type" ctjson
check "title is trimmed" jqe '.title == "Rich"'
req GET "/artifacts/$RID"
jq -j '.html // empty' "$B" >"$WORK/rich.out" 2>/dev/null
check "HTML round-trips byte-for-byte" eval 'is 200 && cmp -s "$WORK/rich.html" "$WORK/rich.out"'

# ---- B. validation -------------------------------------------------------------------------
req POST /artifacts "$(body '{"html":"<p>x</p>"}')"
check "missing title: 400 invalid_request" err 400 invalid_request
publish "   " "<p>x</p>"
check "blank title: 400 invalid_request" err 400 invalid_request
publish "$(rep 200 t)" "<p>x</p>"
check "200 ASCII code points accepted" is 201
publish "$(rep 201 t)" "<p>x</p>"
check "201 ASCII code points: 400" err 400 invalid_request
publish "$(rep 200 🚀)" "<p>x</p>"
check "200 astral code points (800 bytes, 400 UTF-16 units) accepted" eval 'is 201 && jqe "(.title | length) == 200"'
publish "$(rep 201 🚀)" "<p>x</p>"
check "201 astral code points: 400" err 400 invalid_request
publish "  $(rep 200 é)  " "<p>x</p>"
check "200 two-byte code points with surrounding spaces accepted and trimmed" eval 'is 201 && jqe "(.title | length) == 200"'
req POST /artifacts "$(body '{"title":"t","html":""}')"
check "empty html: 400" err 400 invalid_request
req POST /artifacts "$(body '{"title":"t","html":["x"]}')"
check "non-string html: 400" err 400 invalid_request
req POST /artifacts "$(body '{"title":"t","html":"x"')"
check "malformed JSON: 400" err 400 invalid_request
head -c 1048576 /dev/zero | tr '\0' 'a' >"$WORK/max.html"
req POST /artifacts "$(jbody --rawfile h "$WORK/max.html" '{title:"max", html:$h}')"
MAXID=$(field .id)
req GET "/artifacts/$MAXID"
check "html of exactly 1,048,576 bytes accepted intact" eval '[ -n "$MAXID" ] && is 200 && [ "$(jq -j .html "$B" | wc -c | tr -d " ")" = 1048576 ]'
printf 'a' >>"$WORK/max.html"
req POST /artifacts "$(jbody --rawfile h "$WORK/max.html" '{title:"over", html:$h}')"
check "1,048,577 bytes: 413 too_large" err 413 too_large
rep 524289 é >"$WORK/multi.html"
req POST /artifacts "$(jbody --rawfile h "$WORK/multi.html" '{title:"mb", html:$h}')"
check "524,289 two-byte characters (over in bytes): 413" err 413 too_large

# ---- C. reads ------------------------------------------------------------------------------
req GET /artifacts/doesNotExist_123
check "unknown id: 404 not_found" err 404 not_found
req GET /nope/route
check "unknown route: 404 not_found" err 404 not_found
req GET "/artifacts/$RID/versions/abc"
check "versions/abc: 400" err 400 invalid_request
req GET "/artifacts/$RID/versions/0"
check "versions/0: 400" err 400 invalid_request
req GET "/artifacts/$RID/versions/99"
check "versions/99: 404" err 404 not_found

# ---- D. update and ETags -------------------------------------------------------------------
publish "Original" "<p>v1</p>"
U=$(field .id)
put "$U" '{"expected_version":1,"html":"<p>v2</p>"}'
check "PUT with body expected_version: 200 v2, title kept, ETag \"v2\"" \
  eval 'is 200 && jqe ".version == 2 and .title == \"Original\" and .html == \"<p>v2</p>\"" && etag_is 2'
req PUT "/artifacts/$U" "$(body '{"html":"<p>v3</p>","title":" Renamed "}')" -H 'If-Match: "v2"'
check "PUT with If-Match: 200 v3, trimmed new title" eval 'is 200 && jqe ".version == 3 and .title == \"Renamed\"" && etag_is 3'
req PUT "/artifacts/$U" "$(body '{"html":"<p>x</p>"}')" -H 'If-Match: "v1"'
check "stale If-Match: 412 precondition_failed with current_version 3" eval 'err 412 precondition_failed && jqe ".error.current_version == 3"'
put "$U" '{"expected_version":2,"html":"<p>x</p>"}'
check "stale expected_version: 409 version_conflict with current_version 3" eval 'err 409 version_conflict && jqe ".error.current_version == 3"'
put "$U" '{"html":"<p>x</p>"}'
check "neither If-Match nor expected_version: 428 precondition_required" err 428 precondition_required
req PUT "/artifacts/$U" "$(body '{"expected_version":2,"html":"<p>x</p>"}')" -H 'If-Match: "v3"'
check "If-Match and expected_version disagree: 400" err 400 invalid_request
req PUT "/artifacts/$U" "$(body '{"html":"<p>x</p>"}')" -H 'If-Match: v3'
check "malformed If-Match: 400" err 400 invalid_request
req GET "/artifacts/$U" - -H 'If-None-Match: "v3"'
check "GET with matching If-None-Match: 304, ETag, empty body" eval 'is 304 && etag_is 3 && [ ! -s "$B" ]'
req GET "/artifacts/$U" - -H 'If-None-Match: "v2"'
check "GET with stale If-None-Match: 200 v3" eval 'is 200 && jqe ".version == 3"'
req GET "/artifacts/$U/versions/1" - -H 'If-None-Match: "v1"'
check "GET versions/1 with If-None-Match \"v1\": 304" is 304
req GET "/artifacts/$U/versions/1"
check "history is immutable: versions/1 unchanged" eval 'is 200 && jqe ".version == 1 and .html == \"<p>v1</p>\" and .title == \"Original\"" && etag_is 1'
put doesNotExist_123 '{"expected_version":1,"html":"<p>x</p>"}'
check "PUT unknown id: 404" err 404 not_found
put doesNotExist_123 '{"expected_version":1,"html":""}'
check "PUT unknown id with invalid body: 400 (validation first)" err 400 invalid_request
head -c 1048577 /dev/zero | tr '\0' 'b' >"$WORK/big.html"
req PUT "/artifacts/$U" "$(jbody --rawfile h "$WORK/big.html" '{expected_version:3, html:$h}')"
check "PUT oversized html: 413" err 413 too_large
put "$U" '{"expected_version":"3","html":"<p>x</p>"}'
check "PUT string expected_version: 400" err 400 invalid_request
req GET "/artifacts/$U"
check "rejected updates create no versions" eval 'is 200 && jqe ".version == 3"'

# ---- E. pagination -------------------------------------------------------------------------
publish "Paged" "<p>1</p>"
P=$(field .id)
v=1
while [ $v -lt 45 ]; do
  curl -s -o /dev/null -m 30 -X PUT -H 'Content-Type: application/json' \
    --data-binary "{\"expected_version\":$v,\"html\":\"<p>$((v + 1))</p>\"}" "$BASE/artifacts/$P"
  v=$((v + 1))
done
req GET "/artifacts/$P/versions"
C1=$(field .next_cursor)
check "default page: versions 1..20 and a next_cursor" \
  eval 'is 200 && jqe "[.versions[].version] == [range(1;21)] and (.next_cursor | type == \"string\") and ([.versions[] | has(\"html\")] | any | not)"'
ALL="" CUR="" pages=0
while [ $pages -lt 10 ]; do
  if [ -n "$CUR" ]; then req GET "/artifacts/$P/versions?limit=20&cursor=$CUR"; else req GET "/artifacts/$P/versions?limit=20"; fi
  is 200 || break
  ALL="$ALL $(jq -r '[.versions[].version] | map(tostring) | join(" ")' "$B")"
  CUR=$(field .next_cursor); pages=$((pages + 1))
  [ -z "$CUR" ] && break
done
check "following cursors yields 1..45 exactly once in 3 pages, then next_cursor null" \
  eval '[ "$pages" = 3 ] && [ -z "$CUR" ] && [ "$(echo $ALL)" = "$(seq 1 45 | tr "\n" " " | sed "s/ $//")" ]'
req GET "/artifacts/$P/versions?limit=100"
check "limit=100 returns all 45 with next_cursor null" eval 'is 200 && jqe "(.versions | length) == 45 and .next_cursor == null"'
req GET "/artifacts/$P/versions?limit=0"; a=$ST
req GET "/artifacts/$P/versions?limit=101"; b=$ST
req GET "/artifacts/$P/versions?limit=abc"
check "limit 0, 101 and abc: 400" eval '[ "$a" = 400 ] && [ "$b" = 400 ] && err 400 invalid_request'
req GET "/artifacts/$P/versions?cursor=garbage%21"
check "garbage cursor: 400" err 400 invalid_request
req GET "/artifacts/$U/versions?cursor=$C1"
check "cursor from another artifact: 400" err 400 invalid_request
req GET "/artifacts/doesNotExist_123/versions"
check "versions of unknown id: 404" err 404 not_found
req GET "/artifacts/$P/versions?limit=10"
C10=$(field .next_cursor)
curl -s -o /dev/null -X PUT -H 'Content-Type: application/json' --data-binary '{"expected_version":45,"html":"<p>46</p>"}' "$BASE/artifacts/$P"
req GET "/artifacts/$P/versions?limit=10&cursor=$C10"
check "a cursor stays valid after new versions: next page is 11..20" eval 'is 200 && jqe "[.versions[].version] == [range(11;21)]"'

# ---- F. concurrency ------------------------------------------------------------------------
race() { # race ID N CURL_ARGS... -> counts in R200, R409, R412
  local id=$1 n=$2 i=0; shift 2
  rm -f "$WORK"/race.*
  while [ $i -lt "$n" ]; do
    curl -s -m 30 -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: application/json' \
      --data-binary "{\"html\":\"<p>racer $i</p>\"$EXTRA}" "$@" "$BASE/artifacts/$id" >"$WORK/race.$i" &
    i=$((i + 1))
  done
  wait
  R200=$(cat "$WORK"/race.* | grep -c '^200$'); R409=$(cat "$WORK"/race.* | grep -c '^409$'); R412=$(cat "$WORK"/race.* | grep -c '^412$')
}
publish "Race" "<p>r</p>"; X=$(field .id)
EXTRA=',"expected_version":1' race "$X" 20
req GET "/artifacts/$X"
check "20 racing PUTs (expected_version 1): one 200, nineteen 409, final v2" eval '[ "$R200" = 1 ] && [ "$R409" = 19 ] && jqe ".version == 2"'
EXTRA='' race "$X" 10 -H 'If-Match: "v2"'
req GET "/artifacts/$X"
check "10 racing PUTs (If-Match v2): one 200, nine 412, final v3" eval '[ "$R200" = 1 ] && [ "$R412" = 9 ] && jqe ".version == 3"'
i=0; rm -f "$WORK"/pub.*
while [ $i -lt 30 ]; do
  curl -s -m 30 -X POST -H 'Content-Type: application/json' --data-binary "{\"title\":\"p$i\",\"html\":\"<p>$i</p>\"}" "$BASE/artifacts" >"$WORK/pub.$i" &
  i=$((i + 1))
done
wait
DISTINCT=$(cat "$WORK"/pub.* | jq -r '.id // empty' 2>/dev/null | sort -u | grep -c .)
check "30 concurrent publishes: 30 distinct ids" eval '[ "$DISTINCT" = 30 ]'
publish "Writers" "<p>w</p>"; W=$(field .id)
writer() {
  local w=$1 n=0 tries=0 v code
  while [ $n -lt 4 ] && [ $tries -lt 300 ]; do
    tries=$((tries + 1))
    v=$(curl -s -m 30 "$BASE/artifacts/$W" | jq -r '.version // 0' 2>/dev/null)
    code=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' \
      --data-binary "{\"expected_version\":${v:-0},\"html\":\"<p>w$w-$n</p>\"}" "$BASE/artifacts/$W")
    case "$code" in 200) n=$((n + 1)) ;; 409) ;; *) break ;; esac
  done
  echo "$n" >"$WORK/writer.$w"
}
for w in 1 2 3 4 5; do writer "$w" & done
wait
WDONE=$(cat "$WORK"/writer.* | awk '{s += $1} END {print s + 0}')
req GET "/artifacts/$W/versions?limit=100"
check "5 writers x 4 read-modify-write updates: versions 1..21 contiguous" eval '[ "$WDONE" = 20 ] && is 200 && jqe "[.versions[].version] == [range(1;22)]"'

# ---- G. durability (SIGKILL + restart) -----------------------------------------------------
publish "Burst" "<p>0</p>"; K=$(field .id)
v=1
while [ $v -le 10 ]; do
  curl -s -o /dev/null -X PUT -H 'Content-Type: application/json' --data-binary "{\"expected_version\":$v,\"html\":\"<p>$v</p>\"}" "$BASE/artifacts/$K"
  v=$((v + 1))
done
KNOWN_IDS=$(printf '%s\n' "$RID" "$U" "$P" "$X" "$W" "$K" "$MAXID")
if "$CTL" restart; then
  req GET "/artifacts/$K"
  check "after SIGKILL and restart: all 10 acknowledged updates survive (v11)" eval 'is 200 && jqe ".version == 11 and .html == \"<p>10</p>\""'
  req GET "/artifacts/$RID"
  jq -j '.html // empty' "$B" >"$WORK/rich2.out" 2>/dev/null
  check "after restart: byte-exact HTML and trimmed title survive" eval 'is 200 && cmp -s "$WORK/rich.html" "$WORK/rich2.out" && jqe ".title == \"Rich\""'
  req GET "/artifacts/$W/versions?limit=100"
  check "after restart: version history 1..21 survives" eval 'is 200 && jqe "[.versions[].version] == [range(1;22)]"'
  req GET "/artifacts/$U/versions/1"
  check "after restart: old versions and created_at survive" eval 'is 200 && jqe ".html == \"<p>v1</p>\" and .title == \"Original\""'
  put "$K" '{"expected_version":11,"html":"<p>after</p>"}'
  check "after restart: updates continue at v12" eval 'is 200 && jqe ".version == 12"'
  publish "Fresh" "<p>f</p>"
  NEWID=$(field .id)
  check "after restart: new ids do not collide with existing ones" eval 'is 201 && ! printf "%s\n" "$KNOWN_IDS" | grep -qx "$NEWID"'
else
  skip_section 6 "durability check skipped: server did not restart"
fi

# ---- H. MCP stdio adapter (HTTP server stopped: one process per DATA_DIR) -----------------
"$CTL" stop
mcp_start
mcp initialize '{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t0004-suite","version":"2"}}'
check "MCP initialize: protocolVersion exactly 2025-06-18, tools capability, serverInfo" \
  eval 'jq -e ".result.protocolVersion == \"2025-06-18\" and .result.capabilities.tools and .result.serverInfo.name" "$B" >/dev/null 2>&1'
mcp_send '{"jsonrpc":"2.0","method":"notifications/initialized"}'
mcp tools/list '{}'
check "MCP tools/list: the four tools with object inputSchema" eval 'jq -e "[.result.tools[] | select(.inputSchema.type == \"object\") | .name] | sort == [\"get_artifact\",\"list_versions\",\"publish_artifact\",\"update_artifact\"]" "$B" >/dev/null 2>&1'
call get_artifact "{\"id\":\"$K\"}"
check "MCP reads data written over HTTP (v12)" sc '.version == 12 and .html == "<p>after</p>"'
call get_artifact "{\"id\":\"$U\",\"version\":1}"
check "MCP get_artifact with a version" sc '.version == 1 and .title == "Original"'
call publish_artifact '{"title":"  From MCP ","html":"<p>m1</p>"}'
M=$(jq -r '.result.structuredContent.id // empty' "$B" 2>/dev/null)
check "MCP publish_artifact: structuredContent, text content with the same JSON, isError false" \
  eval 'jq -e ".result.isError == false and .result.structuredContent.version == 1 and .result.structuredContent.title == \"From MCP\" and (.result.content[0].text | fromjson) == .result.structuredContent" "$B" >/dev/null 2>&1'
call update_artifact "{\"id\":\"$M\",\"expected_version\":1,\"html\":\"<p>m2</p>\"}"
check "MCP update_artifact: v2" sc '.version == 2 and .html == "<p>m2</p>"'
call update_artifact "{\"id\":\"$M\",\"expected_version\":1,\"html\":\"<p>stale</p>\"}"
check "MCP stale update: isError version_conflict with current_version 2" eval 'iserr version_conflict && sc ".error.current_version == 2"'
call list_versions "{\"id\":\"$M\",\"limit\":1}"
MC=$(jq -r '.result.structuredContent.next_cursor // empty' "$B" 2>/dev/null)
call list_versions "{\"id\":\"$M\",\"limit\":1,\"cursor\":\"$MC\"}"
check "MCP list_versions pages with limit and cursor" eval '[ -n "$MC" ] && sc "[.versions[].version] == [2] and .next_cursor == null"'
call get_artifact '{"id":"doesNotExist_123"}'
check "MCP unknown id: isError not_found" iserr not_found
call publish_artifact "{\"title\":\"$(rep 201 🚀)\",\"html\":\"x\"}"
check "MCP validation (201 code-point title): isError invalid_request" iserr invalid_request
call no_such_tool '{}'
check "MCP unknown tool: JSON-RPC error -32602" eval 'jq -e ".error.code == -32602" "$B" >/dev/null 2>&1'
mcp no/such/method '{}'
check "MCP unknown method: JSON-RPC error -32601" eval 'jq -e ".error.code == -32601" "$B" >/dev/null 2>&1'
exec 3>&-
alive() { ps -o stat= -p "$1" 2>/dev/null | grep -qv Z; } # a zombie has exited
i=0; while alive "$MCP_PID" && [ $i -lt 100 ]; do sleep 0.05; i=$((i + 1)); done
EXITED=no; alive "$MCP_PID" || EXITED=yes
kill -9 "$MCP_PID" 2>/dev/null; MCP_PID=""
LINES=$(grep -c . "$WORK/mcp.out"); VALID=$(jq -cR 'fromjson? | select(.jsonrpc == "2.0" and has("id"))' "$WORK/mcp.out" | grep -c .)
ST="lines=$LINES valid=$VALID sent=$MSENT"; B="$WORK/mcp.out"
check "MCP stdout holds only JSON-RPC responses, one per request (none for the notification)" eval '[ "$LINES" = "$MSENT" ] && [ "$VALID" = "$MSENT" ]'
check "MCP server exits within 5 s when stdin closes" eval '[ "$EXITED" = yes ]'
# Version negotiation (MCP spec, lifecycle): an unsupported requested version must be answered
# with a version the server supports (2025-06-18) or rejected with a JSON-RPC error.
mcp_start
mcp initialize '{"protocolVersion":"1999-01-01","capabilities":{},"clientInfo":{"name":"t0004-suite","version":"2"}}'
check "MCP unsupported protocol version: negotiated to 2025-06-18 or rejected with an error" \
  eval 'jq -e "(.result.protocolVersion == \"2025-06-18\") or (.error.code | type == \"number\")" "$B" >/dev/null 2>&1'
exec 3>&-
kill -9 "$MCP_PID" 2>/dev/null; MCP_PID=""
if "$CTL" start; then
  req GET "/artifacts/$M"
  check "HTTP reads data written over MCP (v2)" eval 'is 200 && jqe ".version == 2 and .title == \"From MCP\""'
else
  skip_section 1 "HTTP restart after MCP failed"
fi

printf '{"passed":%d,"total":%d,"failed":[%s]}\n' "$PASSED" "$N" "$FAILED"
[ "$PASSED" = "$N" ]
