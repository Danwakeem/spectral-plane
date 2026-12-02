#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

npm ci --no-audit --no-fund
rm -rf dist
npx --no-install tsc -p tsconfig.build.json
# There are no runtime dependencies; this only marks the output as ES modules.
echo '{"type":"module"}' > dist/package.json
