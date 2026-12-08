#!/usr/bin/env bash
# T-0027: build dashboard.html from data.json. No network.
#   build.sh           write dashboard.html
#   build.sh --check   fail unless the committed dashboard.html is what data.json gives
set -euo pipefail
export LC_ALL=C.UTF-8
cd "$(dirname "$0")"
page() { jq -f metrics.jq data.json | jq -r -f page.jq; }
case ${1-} in
  '') page >dashboard.html.part; mv dashboard.html.part dashboard.html; echo "wrote dashboard.html ($(wc -c <dashboard.html | tr -d ' ') bytes)" ;;
  --check) page | cmp - dashboard.html && echo "dashboard.html matches data.json" ;;
  *) echo "usage: build.sh [--check]" >&2; exit 2 ;;
esac
