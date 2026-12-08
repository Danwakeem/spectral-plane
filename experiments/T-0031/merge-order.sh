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
report() {
  api GET /api/agent/reviewer | jq -r '.data // . |
    "description: \(.description)", "model:       \(.model.providerID)/\(.model.id)", "prompt:      \(.system | @json)",
    (.permissions[] | select(.action == "shell") | "  \(.effect)\t\(.resource)")'
  echo "decision for 'contested': $(decide "$(session_new reviewer)" reviewer shell contested)"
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
report
server_stop

echo
echo "== 2. the project agent file has frontmatter but no body =="
agent_file "project agent file" allow "" >"$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
report
server_stop

echo
echo "== 3. no project agent file: project config over the global agent file =="
rm "$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
report
server_stop

echo
echo "== 4. same-named skill, global and project =="
for d in "$home/.config/opencode" "$project/.opencode"; do
  mkdir -p "$d/skills/work-contract"
  printf -- '---\nname: x\ndescription: from %s\n---\nbody\n' "${d##*/}" >"$d/skills/work-contract/SKILL.md"
done
server_start "$home" "$project" reviewer
api GET /api/skill | jq -r '.data[] | select(.id == "work-contract") | "work-contract: \(.description)"'
server_stop

echo
echo "== 5. policies: an agent's allow rule cannot override one; '~' is not expanded =="
jq -n '{permissions: [{action: "shell", resource: "gh *", effect: "deny"}, {action: "read", resource: "~/rule/*", effect: "deny"}],
  policies: [["shell:gh pr merge *"], ["read:~/tilde/*"], ["read:*/star/*"] | {action: "tool.use", resource: .[0], effect: "deny"}]}' >"$project/opencode.jsonc"
rm "$project/.opencode/opencode.jsonc"
printf -- '---\nmode: subagent\npermissions:\n  - action: shell\n    resource: "gh pr *"\n    effect: allow\n---\nx\n' >"$project/.opencode/agents/reviewer.md"
server_start "$home" "$project" reviewer
session=$(session_new reviewer)
while IFS='|' read -r action resource; do
  printf '%-6s %-28s %s\n' "$action" "${resource/#$home/HOME}" "$(decide "$session" reviewer "$action" "$resource")"
done <<EOF
shell|gh api x
shell|gh pr comment 1
shell|gh pr merge 1
read|$home/rule/key
read|$home/tilde/key
read|$home/star/key
EOF
server_stop
