#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci --no-audit --no-fund
npx --no-install tsc -p tsconfig.test.json
# Node runs the TypeScript sources directly; no build step is needed.
node --test 'test/**/*.test.ts'
