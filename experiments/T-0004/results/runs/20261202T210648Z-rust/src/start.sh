#!/usr/bin/env bash
# Runs the HTTP server in the foreground. Needs PORT and DATA_DIR.
exec "$(dirname "$0")/dist/artifacts" http
