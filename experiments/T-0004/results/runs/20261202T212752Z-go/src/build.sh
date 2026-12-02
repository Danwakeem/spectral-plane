#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist
CGO_ENABLED=0 go build -buildvcs=false -trimpath -o dist/artifacts ./cmd/artifacts
