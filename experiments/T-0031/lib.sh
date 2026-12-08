# shellcheck shell=bash
# Helpers for the T-0031 experiments: a private OpenCode server with a throwaway
# HOME, so no global configuration, sign-in or session is read or changed, and no
# model is called. Source it; set SCRATCH first.

PORT=${PORT:-18931}
BASE=http://127.0.0.1:$PORT
PASS=scratch-only-$$
SERVER=''

# SERVER_ENV (optional): one extra NAME=VALUE for the server.
# SERVER_HOME (optional): "unset" or "empty", to test a server without a valid HOME. Its
# configuration, data, cache and state stay in HOME_DIR through the XDG variables.
# server_spawn HOME_DIR PROJECT_DIR: start without waiting.
server_spawn() {
  mkdir -p "$1/tmp"
  if curl -s -o /dev/null "$BASE/api/info"; then
    echo "port $PORT is in use" >&2
    return 1
  fi
  local env=(PATH="$PATH" TMPDIR="$1/tmp" OPENCODE_PASSWORD="$PASS"
    XDG_CONFIG_HOME="$1/.config" XDG_DATA_HOME="$1/.local/share"
    XDG_CACHE_HOME="$1/.cache" XDG_STATE_HOME="$1/.local/state")
  case ${SERVER_HOME-} in
    unset) ;;
    empty) env+=(HOME=) ;;
    *) env+=(HOME="$1") ;;
  esac
  [ -z "${SERVER_ENV-}" ] || env+=("$SERVER_ENV")
  (cd "$2" && exec env -i "${env[@]}" \
    opencode serve --hostname 127.0.0.1 --port "$PORT") >"$1/serve.log" 2>&1 &
  SERVER=$!
}

# policies_ready: OpenCode loads agents first and policies last, and answers in between
# without the policies (policy-startup.sh). The plugin list shows when they are loaded.
policies_ready() {
  api GET /api/plugin 2>/dev/null |
    jq -e '.data | any(.id == "opencode.config.policy" and .state.status == "active")' >/dev/null 2>&1
}

# server_start HOME_DIR PROJECT_DIR AGENT: start and wait until AGENT and the policies are loaded.
server_start() {
  local i
  server_spawn "$1" "$2" || return 1
  for i in $(seq 1 100); do
    # The agent list is empty or partial until the configuration has loaded.
    api GET /api/agent 2>/dev/null | jq -e --arg a "$3" '.data | any(.id == $a)' >/dev/null 2>&1 &&
      policies_ready && return 0
    sleep 0.2
  done
  echo "server did not load agent '$3' and the policies after $i tries" >&2
  return 1
}

server_stop() {
  [ -n "$SERVER" ] || return 0
  kill "$SERVER" 2>/dev/null || true
  wait "$SERVER" 2>/dev/null || true # the status of a killed process
  SERVER=''
}

api() { # api METHOD PATH [JSON]
  curl -sS -u "opencode:$PASS" -X "$1" -H 'content-type: application/json' ${3:+-d "$3"} "$BASE$2"
}

session_new() { # session_new AGENT: print a session id (no message is sent)
  api POST /api/session "$(jq -nc --arg a "$1" '{agent: $a}')" | jq -r '.data.id'
}

# decide SESSION AGENT ACTION RESOURCE: OpenCode's own decision (allow, ask or deny).
# Evaluates a permission; runs nothing.
decide() {
  api POST "/api/session/$1/permission" \
    "$(jq -nc --arg g "$2" --arg a "$3" --arg r "$4" '{agent: $g, action: $a, resources: [$r]}')" |
    jq -r '.data.effect // "error"'
}
