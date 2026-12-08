#!/usr/bin/env bash
# Test check-update.sh on the candidate shapes and on single planted mistakes.
# Usage: check-update.test.sh MARKETPLACE_DIR SCRATCH_DIR
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
# shellcheck disable=SC2034 # used by shapes.sh
upstream=${1:?marketplace directory}/plugins/engineering-team/generated/opencode/agents
mkdir -p "${2:?scratch directory}"
work=$(mktemp -d "$(cd "$2" && pwd -P)/check-test.XXXXXX")
# shellcheck disable=SC2034
home=$work/home AGENTS="architect executive reviewer worker"
# shellcheck source=experiments/T-0031/shapes.sh
. "$here/shapes.sh"
failed=0

expect() { # expect EXIT NAME TEXT: run the check from $OLD (today) to shape NAME
  local out status=0
  out=$(bash "$here/check-update.sh" "$work/${OLD:-today}" "$work/$2" "$work/scratch" 2>&1) || status=$?
  if [ "$status" = "$1" ] && printf '%s\n' "$out" | grep -qF -- "$3"; then
    echo "ok    $2 (exit $status): $3"
  else
    echo "FAIL  $2: exit $status, wanted $1 with '$3'"
    printf '%s\n' "$out" | head -5
    failed=1
  fi
}
variant() { # variant NAME JQ_FILTER: today with a changed opencode.jsonc
  cp -R "$work/today" "$work/$1"
  jq "$2" "$work/today/opencode.jsonc" >"$work/$1/opencode.jsonc"
}

for s in today composed layer today-policies; do build "$s"; done
expect 0 today "at least as strict"
expect 0 composed "at least as strict"
expect 0 today-policies "at least as strict"
expect 1 layer "reviewer: added or moved: allow shell gh pr comment *"

variant lost '.permissions |= map(select(.resource != "gh *"))'
expect 1 lost "missing or moved: deny shell gh *"
# shellcheck disable=SC2016 # a jq variable
variant reordered '.permissions |= ((map(select(.resource == "gh *"))) as $g | $g + map(select(.resource != "gh *")))'
expect 1 reordered "worker: "
variant stricter '.permissions += [{action: "shell", resource: "git clean *", effect: "deny"}]'
expect 0 stricter "note worker: added deny: deny shell git clean *"
variant new-allow '.permissions += [{action: "shell", resource: "gh pr comment *", effect: "allow"}]'
expect 1 new-allow "worker: added or moved: allow shell gh pr comment *"
cp -R "$work/today" "$work/no-prompt"
frontmatter "$repo/.opencode/agents/reviewer.md" >"$work/no-prompt/.opencode/agents/reviewer.md"
expect 1 no-prompt "reviewer: its instructions are now empty"
OLD=today-policies expect 1 today "policies: missing or moved: deny tool.use shell:git push*"
exit "$failed"
