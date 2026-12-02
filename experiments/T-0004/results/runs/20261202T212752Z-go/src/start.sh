#!/usr/bin/env bash
set -euo pipefail
# No cd: a relative DATA_DIR is relative to the caller's directory.
exec "$(dirname "${BASH_SOURCE[0]}")/dist/artifacts" http
