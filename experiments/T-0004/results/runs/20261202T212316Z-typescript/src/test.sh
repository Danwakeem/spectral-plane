#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

[ -x node_modules/.bin/tsc ] || npm ci --no-audit --no-fund
rm -rf .test-build
npx --no-install tsc -p tsconfig.json
node --test '.test-build/test/*.test.js'
