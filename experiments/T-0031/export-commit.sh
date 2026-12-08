#!/usr/bin/env bash
# Write the files of a commit to a new directory, for check-update.sh. Run it in the
# repository; it changes neither its index nor its working tree.
# Unlike 'git archive', it ignores export-ignore, so a commit can't hide a file from the check.
# Usage: export-commit.sh COMMIT NEW_DIR
set -eu
commit=${1:?commit}
dir=${2:?new directory}
mkdir "$dir" # fails if it exists
dir=$(cd "$dir" && pwd -P)
index=$(mktemp -d "$dir.index.XXXXXX")
trap 'rm -rf "$index"' EXIT
cd "$(git rev-parse --show-toplevel)"
export GIT_INDEX_FILE=$index/index
git read-tree "$commit"
git checkout-index --all --prefix="$dir/"
