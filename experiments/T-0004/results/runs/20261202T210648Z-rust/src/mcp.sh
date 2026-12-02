#!/usr/bin/env bash
# Runs the MCP stdio server in the foreground. Needs DATA_DIR.
exec "$(dirname "$0")/dist/artifacts" mcp
