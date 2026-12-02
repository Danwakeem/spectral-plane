#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci --no-audit --no-fund
npx --no-install tsc -p tsconfig.test.json
node --test --test-timeout=60000 'test/*.test.ts'
