#!/usr/bin/env bash
# Builds the service into ./dist/.
set -euo pipefail
cd "$(dirname "$0")"
cargo build --release --locked --target-dir target
mkdir -p dist
# Copy then rename, so that a running binary is never overwritten in place.
cp target/release/artifacts dist/artifacts.new
mv -f dist/artifacts.new dist/artifacts
