#!/usr/bin/env bash
set -euo pipefail
# No cd: a relative DATA_DIR is relative to the caller's directory.
exec node "$(dirname "$0")/dist/http-main.js"
