#!/usr/bin/env bash
# No cd: a relative DATA_DIR is relative to the caller's directory.
exec "$(dirname "$0")/dist/artifacts" http
