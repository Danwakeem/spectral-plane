#!/usr/bin/env bash
# Show how the installed OpenCode merges one agent ("reviewer") defined in every
# layer. Each layer contributes one marker rule; the printed order is the effective
# order, and the last match wins.
# Usage: merge-order.sh SCRATCH_DIR
set -eu
here=$(cd "$(dirname "$0")" && pwd)
SCRATCH=${1:?usage: merge-order.sh SCRATCH_DIR}
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
mkdir -p "$SCRATCH"
SCRATCH=$(cd "$SCRATCH" && pwd -P) # '~' rules are compared with canonical paths
work=$(mktemp -d "$SCRATCH/merge.XXXXXX")
trap 'server_stop' EXIT

home=$work/home project=$work/project
mkdir -p "$home/.config/opencode/agents" "$project/.opencode/agents"
git init -q "$project"

agent_file() { # agent_file NAME EFFECT BODY
  printf -- '---\ndescription: %s\nmode: subagent\npermissions:\n  - action: shell\n    resource: "%s"\n    effect: allow\n  - action: shell\n    resource: "contested"\n    effect: %s\n---\n%s' "$1" "$1" "$2" "$3"
}
config() { # config NAME: one top-level rule and one agent rule
  jq -n --arg n "$1" '{permissions: [{action: "shell", resource: ("top-level " + $n), effect: "deny"}],
    agents: {reviewer: {description: $n, model: ("openai/" + ($n | gsub(" "; "-"))),
      permissions: [{action: "shell", resource: ("agents.reviewer " + $n), effect: "deny"},
                    {action: "shell", resource: "contested", effect: "deny"}]}}}'
}
failed=0
expect() { # expect WHAT GOT WANTED
  if [ "$2" != "$3" ]; then
    echo "FAIL $1: got '$2', expected '$3'"
    failed=1
  fi
}
# report PROMPT DECISION LAST_RULE: print the merged agent, and fail if it isn't the expected one.
report() {
  local decision
  api GET /api/agent/reviewer | jq -r '.data // . |
    "description: \(.description)", "model:       \(.model.providerID)/\(.model.id)", "prompt:      \(.system | @json)",
    (.permissions[] | select(.action == "shell") | "  \(.effect)\t\(.resource)")'
  decision=$(decide "$(session_new reviewer)" reviewer shell contested)
  echo "decision for 'contested': $decision"
  expect prompt "$(api GET /api/agent/reviewer | jq -r '(.data // .).system')" "$1"
  expect decision "$decision" "$2"
  expect "order of the sources" "$(api GET /api/agent/reviewer |
    jq -r '[(.data // .).permissions[] | select(.action == "shell" and .resource != "contested") | .resource] | join("; ")')" \
    "top-level global config; top-level project opencode.jsonc; top-level project .opencode/opencode.jsonc; agents.reviewer global config; global agent file; agents.reviewer project opencode.jsonc; agents.reviewer project .opencode/opencode.jsonc$3"
}

config "global config" >"$home/.config/opencode/opencode.json"
agent_file "global agent file" allow "GLOBAL PROMPT
" >"$home/.config/opencode/agents/reviewer.md"
config "project opencode.jsonc" >"$project/opencode.jsonc"
config "project .opencode/opencode.jsonc" >"$project/.opencode/opencode.jsonc"
agent_file "project agent file" allow "PROJECT PROMPT
" >"$project/.opencode/agents/reviewer.md"

echo "opencode: $(opencode --version)"
echo
echo "== 1. every layer defines reviewer =="
server_start "$home" "$project" reviewer
report "PROJECT PROMPT" allow "; project agent file"
server_stop

echo
echo "== 2. the project agent file has frontmatter but no body =="
agent_file "project agent file" allow "" >"$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
report "" allow "; project agent file"
server_stop

echo
echo "== 3. no project agent file: project config over the global agent file =="
rm "$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
report "GLOBAL PROMPT" deny ""
server_stop

echo
echo "== 4. same-named skill, global and project =="
for d in "$home/.config/opencode" "$project/.opencode"; do
  mkdir -p "$d/skills/work-contract"
  printf -- '---\nname: x\ndescription: from %s\n---\nbody\n' "${d##*/}" >"$d/skills/work-contract/SKILL.md"
done
server_start "$home" "$project" reviewer
skill=$(api GET /api/skill | jq -r '.data[] | select(.id == "work-contract") | .description')
echo "work-contract: $skill"
expect skill "$skill" "from .opencode"
server_stop

echo
echo "== 5. policies, once loaded: they win over an agent's allow rule; '~' is not expanded =="
jq -n '{permissions: [{action: "shell", resource: "gh *", effect: "deny"}, {action: "read", resource: "~/rule/*", effect: "deny"}],
  policies: [["shell:gh pr merge *"], ["read:~/tilde/*"], ["read:*/star/*"] | {action: "tool.use", resource: .[0], effect: "deny"}]}' >"$project/opencode.jsonc"
rm "$project/.opencode/opencode.jsonc"
printf -- '---\nmode: subagent\npermissions:\n  - action: shell\n    resource: "gh pr *"\n    effect: allow\n---\nx\n' >"$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
session=$(session_new reviewer)
while IFS='|' read -r wanted action resource; do
  got=$(decide "$session" reviewer "$action" "$resource")
  printf '%-6s %-28s %s\n' "$action" "${resource/#$home/HOME}" "$got"
  expect "$action ${resource/#$home/HOME}" "$got" "$wanted"
done <<EOF
deny|shell|gh api x
allow|shell|gh pr comment 1
deny|shell|gh pr merge 1
deny|read|$home/rule/key
allow|read|$home/tilde/key
deny|read|$home/star/key
EOF
server_stop
exit "$failed"
