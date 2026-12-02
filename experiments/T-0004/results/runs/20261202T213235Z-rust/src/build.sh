#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
cargo build --release --locked --target-dir target
mkdir -p dist
# Replace by rename: overwriting a binary in place upsets macOS code signing.
cp target/release/artifacts dist/artifacts.new
mv -f dist/artifacts.new dist/artifacts
