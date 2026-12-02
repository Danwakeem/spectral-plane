#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
cargo build --release --locked --target-dir target
mkdir -p dist
# Replace rather than overwrite: macOS kills binaries rewritten in place.
rm -f dist/artifacts
cp target/release/artifacts dist/artifacts
