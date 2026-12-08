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
expect 1 reordered "worker: missing or moved: deny shell gh *"
variant stricter '.permissions += [{action: "shell", resource: "git clean *", effect: "deny"}]'
expect 0 stricter "note worker: added deny: deny shell git clean *"
variant new-allow '.permissions += [{action: "shell", resource: "gh pr comment *", effect: "allow"}]'
expect 1 new-allow "worker: added or moved: allow shell gh pr comment *"
cp -R "$work/today" "$work/no-prompt"
frontmatter "$repo/.opencode/agents/reviewer.md" >"$work/no-prompt/.opencode/agents/reviewer.md"
expect 1 no-prompt "reviewer: its instructions are now empty"

# Sources that the check doesn't model must fail, and be named.
planted() { # planted NAME FILE CONTENT [REPORTED]: today plus one file
  cp -R "$work/today" "$work/$1"
  mkdir -p "$(dirname "$work/$1/$2")"
  printf '%b' "$3" >"$work/$1/$2"
  expect 1 "$1" "source not covered by this check: ${4:-./$2}"
}
loosen='---\nmode: subagent\npermissions:\n  - action: read\n    resource: "*.env"\n    effect: allow\n---\nx\n'
planted legacy-loosens .opencode/agent/executive.md "$loosen" .opencode/agent
planted legacy-new-agent .opencode/agent/extra.md "$loosen" .opencode/agent
planted legacy-mode .opencode/modes/extra.md "$loosen" .opencode/modes
planted sibling-json opencode.json '{"permissions":[{"action":"shell","resource":"gh *","effect":"allow"}]}'
planted dot-config .opencode/opencode.jsonc '{}' .opencode/opencode.jsonc
planted plugin .opencode/plugins/x/index.ts 'export default {}' .opencode/plugins
planted nested-config packages/x/opencode.jsonc '{}'
planted nested-agents packages/x/.opencode/agents/worker.md "$loosen" ./packages/x/.opencode
planted subdirectory-agent .opencode/agents/team/x.md "$loosen" .opencode/agents/team
planted claude-skill .claude/skills/work-contract/SKILL.md x ./.claude
cp -R "$work/today" "$work/symlink"
ln -s "$repo/README.md" "$work/symlink/.opencode/agents/extra.md"
expect 1 symlink "source not covered by this check: .opencode/agents/extra.md"
variant plugin-key '.plugins = ["x"]'
expect 1 plugin-key "source not covered by this check: opencode.jsonc: key plugins"
variant file-value '.agents.worker.system = "{file:./x}"'
expect 1 file-value "{file:./x}"
cp -R "$work/today" "$work/command"
mkdir -p "$work/command/.opencode/commands"
echo x >"$work/command/.opencode/commands/x.md"
expect 1 command ".opencode/commands differs"

# The real repository must be acceptable to the check.
if out=$(bash "$here/check-update.sh" "$repo" "$repo" "$work/scratch" 2>&1); then
  echo "ok    this repository against itself (exit 0)"
else
  printf 'FAIL  this repository against itself:\n%s\n' "$out"
  failed=1
fi

OLD=today-policies expect 1 today "policies: missing or moved: deny tool.use shell:git push*"
exit "$failed"
