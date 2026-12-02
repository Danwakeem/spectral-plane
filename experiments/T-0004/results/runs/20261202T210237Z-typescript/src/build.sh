#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
rm -rf dist
npx --no-install tsc -p tsconfig.json
# Marks dist/ as ES modules even when copied elsewhere. There are no runtime dependencies.
echo '{"type":"module"}' > dist/package.json
