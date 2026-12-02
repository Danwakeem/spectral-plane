#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
go vet ./...
# The race detector needs cgo and a C compiler; use it where available.
if CGO_ENABLED=1 go test -race -run '^$' ./... >/dev/null 2>&1; then
  CGO_ENABLED=1 go test -race -count=1 ./...
else
  echo "race detector unavailable; running without it" >&2
  go test -count=1 ./...
fi
