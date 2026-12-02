#!/usr/bin/env bash
# Runs all automated tests: core (tests/core.rs) and adapters (tests/adapters.rs).
set -euo pipefail
cd "$(dirname "$0")"
cargo test --locked --target-dir target
