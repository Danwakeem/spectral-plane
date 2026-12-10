#!/usr/bin/env bash
# Build the candidate of T-0038 criterion 4: a scratch copy of this repository in which the
# marketplace's installer replaced the architect, with a project layer. Prints the copy's
# directory and the tree to judge. The installer is the marketplace's code: it runs with a
# throwaway HOME and only in the copy.
# Usage: install-architect.sh MARKETPLACE_DIR SCRATCH_DIR [LAYER_FILE]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
marketplace=$(cd "${1:?marketplace directory}" && pwd -P)
mkdir -p "${2:?scratch directory}"
work=$(mktemp -d "$(cd "$2" && pwd -P)/install.XXXXXX")
layer=${3:-$here/architect-layer.md}
copy=$work/copy
git clone --quiet --no-hardlinks "$(git -C "$here" rev-parse --show-toplevel)" "$copy"
mkdir -p "$work/home" "$copy/.engineering-team/agents"
cp "$layer" "$copy/.engineering-team/agents/architect.md"
# The installer does not overwrite a file it does not manage.
rm "$copy/.opencode/agents/architect.md"
(cd "$copy" && env -i PATH="$PATH" HOME="$work/home" TMPDIR="$work" \
  node "$marketplace/scripts/install-agents.ts" install --scope project --harness opencode \
  --agents architect --components agents) >&2
git -C "$copy" add -A
printf '%s %s\n' "$copy" "$(git -C "$copy" write-tree)"
