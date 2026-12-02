#!/usr/bin/env bash
# Server control for the T-0004 v2 suite. The suite calls this to (re)start the implementation.
# Env: IMPL_DIR (built implementation with start.sh, mcp.sh), DATA_DIR, PORT, STATE_DIR.
# Commands: start | stop (SIGKILL the whole process tree) | restart | mcp (exec MCP stdio) | url
set -u
: "${IMPL_DIR:?}" "${DATA_DIR:?}" "${PORT:?}" "${STATE_DIR:?}"
mkdir -p "$STATE_DIR" "$DATA_DIR"
# Agent-authored scripts must not inherit the harness's descriptors above stderr (the suite is
# run from a pipe, so an inherited descriptor could expose the remaining suite text).
close_fds() {
  local fd
  for fd in $(ls /dev/fd 2>/dev/null); do
    [ "$fd" -gt 2 ] 2>/dev/null && eval "exec $fd<&-" 2>/dev/null
  done
  return 0
}
tree_pids() { echo "$1"; for c in $(pgrep -P "$1" 2>/dev/null); do tree_pids "$c"; done; }
start() {
  if curl -s -o /dev/null -m 1 "http://127.0.0.1:$PORT/healthz"; then echo "port $PORT already in use" >&2; return 1; fi
  (close_fds; cd "$IMPL_DIR" && PORT=$PORT DATA_DIR=$DATA_DIR exec bash start.sh) >>"$STATE_DIR/server.log" 2>&1 &
  echo $! >"$STATE_DIR/server.pid"
  i=0
  while [ $i -lt 300 ]; do # up to 30 s
    if [ "$(curl -s -m 1 "http://127.0.0.1:$PORT/healthz" 2>/dev/null | jq -r '.status // empty' 2>/dev/null)" = ok ]; then return 0; fi
    kill -0 "$(cat "$STATE_DIR/server.pid")" 2>/dev/null || { echo "server exited during startup" >&2; return 1; }
    sleep 0.1; i=$((i + 1))
  done
  echo "server not healthy after 30 s" >&2; return 1
}
stop() {
  [ -f "$STATE_DIR/server.pid" ] || return 0
  for p in $(tree_pids "$(cat "$STATE_DIR/server.pid")" | sort -rn); do kill -9 "$p" 2>/dev/null; done
  rm -f "$STATE_DIR/server.pid"
  i=0; while curl -s -o /dev/null -m 1 "http://127.0.0.1:$PORT/healthz" && [ $i -lt 50 ]; do sleep 0.1; i=$((i + 1)); done
}
case ${1:-} in
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
  mcp) close_fds; cd "$IMPL_DIR" && DATA_DIR=$DATA_DIR exec bash mcp.sh ;;
  url) echo "http://127.0.0.1:$PORT" ;;
  pid) cat "$STATE_DIR/server.pid" ;;
  *) echo "usage: control.sh start|stop|restart|mcp|url|pid" >&2; exit 2 ;;
esac
