#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
rm -rf dist
npx --no-install tsc -p tsconfig.build.json
# Tells Node that the emitted files are ES modules, so dist/ is self-contained.
echo '{"type":"module"}' > dist/package.json
