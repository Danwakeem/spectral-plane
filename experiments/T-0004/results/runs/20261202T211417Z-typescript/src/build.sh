#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
rm -rf dist
npx --no-install tsc -p tsconfig.json
# No runtime dependencies: the compiled files and this marker are all that is needed.
echo '{"type":"module"}' > dist/package.json
