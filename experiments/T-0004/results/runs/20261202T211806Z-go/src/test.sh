#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
go vet ./...
# The race detector needs cgo and a C compiler; skip it where unavailable.
if [ "$(go env CGO_ENABLED)" = 1 ] && command -v "$(go env CC)" >/dev/null 2>&1; then
  go test -count=1 -race ./...
else
  go test -count=1 ./...
fi
