#!/usr/bin/env bash
# No cd, so that a relative DATA_DIR means what the caller expects.
exec "$(dirname "$0")/dist/artifacts" http
