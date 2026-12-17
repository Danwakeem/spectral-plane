#!/usr/bin/env bash
# T-0165 experiment: HTMLRewriter by id. Needs the repository's node_modules (workerd). Local, free.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
workerd=${WORKERD:-node_modules/.bin/workerd}
"$workerd" serve "$here/config.capnp" & pid=$!
trap 'kill $pid' EXIT
for _ in $(seq 50); do curl -s -o /dev/null http://127.0.0.1:8791 -d '{}' && break; sleep 0.2; done
node "$here/by-id.mjs"
