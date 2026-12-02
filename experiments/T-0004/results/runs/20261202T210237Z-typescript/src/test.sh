#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# The end-to-end tests run the built servers, so always test a fresh build.
bash build.sh
npx --no-install tsc -p tsconfig.test.json
node --test 'test/*.test.ts'
