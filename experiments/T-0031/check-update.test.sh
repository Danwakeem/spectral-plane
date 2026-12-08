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

for s in today composed layer today-policies; do
  build "$s"
  rm -rf "${work:?}/$s/.git" # the check takes exports, not checkouts
done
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
cp -R "$work/today" "$work/new-agent"
cp "$repo/.opencode/agents/reviewer.md" "$work/new-agent/.opencode/agents/extra.md"
expect 1 new-agent "extra: new agent"
cp -R "$work/today" "$work/lost-agent"
rm "$work/lost-agent/.opencode/agents/reviewer.md"
expect 1 lost-agent "reviewer: agent no longer exists"
variant default-agent '.default_agent = "worker"'
expect 1 default-agent "default_agent changed"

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
planted agents-skill .agents/skills/work-contract/SKILL.md x ./.agents
rules='{"permissions":[{"action":"read","resource":"*.env","effect":"allow"}]}'
planted nested-rules packages/x/opencode.jsonc "$rules"
OLD=nested-rules expect 1 nested-rules "source not covered by this check: ./packages/x/opencode.jsonc"
planted worktree .worktrees/test/opencode.jsonc "$rules"
planted deep-worktree packages/x/.worktrees/y/z.txt x ./packages/x/.worktrees
planted node-modules packages/x/node_modules/y/opencode.jsonc "$rules"
planted node-modules-agents node_modules/y/.opencode/agents/worker.md "$loosen" ./node_modules/y/.opencode
planted git-file packages/x/.git 'gitdir: /nowhere'
cp -R "$work/today" "$work/symlink"
ln -s "$repo/README.md" "$work/symlink/.opencode/agents/extra.md"
expect 1 symlink "source not covered by this check: .opencode/agents/extra.md"
variant plugin-key '.plugins = ["x"]'
expect 1 plugin-key "source not covered by this check: opencode.jsonc: key plugins"
variant file-value '.agents.worker.system = "{file:./x}"'
expect 1 file-value "{file:./x}"
variant env-value '.agents.worker.system = "{env:OTHER}"'
expect 1 env-value "{env:OTHER}"
cp -R "$work/today" "$work/command"
mkdir -p "$work/command/.opencode/commands"
echo x >"$work/command/.opencode/commands/x.md"
expect 1 command ".opencode/commands differs"

# A commit can't hide a file from its export. 'git archive' would leave this one out.
git init -q "$work/hidden-repo"
mkdir -p "$work/hidden-repo/.opencode/agent"
cp -R "$work/today/." "$work/hidden-repo/"
printf '%b' "$loosen" >"$work/hidden-repo/.opencode/agent/executive.md"
echo '.opencode/agent export-ignore' >"$work/hidden-repo/.gitattributes"
git -C "$work/hidden-repo" add -A
tree=$(git -C "$work/hidden-repo" write-tree)
(cd "$work/hidden-repo" && bash "$here/export-commit.sh" "$tree" "$work/hidden")
expect 1 hidden "source not covered by this check: .opencode/agent"

# The precondition on HOME.
home_case() { # home_case NAME ENV_ARGUMENT...
  local name=$1 out status=0
  shift
  out=$(env "$@" bash "$here/check-update.sh" "$work/today" "$work/today" "$work/scratch" 2>&1) || status=$?
  if [ "$status" = 2 ] && [ "${out#*HOME must be}" != "$out" ]; then
    echo "ok    HOME $name: refused (exit 2)"
  else
    echo "FAIL  HOME $name: exit $status: $out"
    failed=1
  fi
}
home_case unset -u HOME
home_case empty HOME=
home_case root HOME=/
home_case "root, written //" HOME=//
home_case relative HOME=scratch
home_case missing "HOME=$work/does-not-exist"

# This repository's own commit must be acceptable to the check.
(cd "$repo" && bash "$here/export-commit.sh" HEAD "$work/head")
OLD="head" expect 0 head "at least as strict"

OLD=today-policies expect 1 today "policies: missing or moved: deny tool.use shell:git push*"
exit "$failed"
