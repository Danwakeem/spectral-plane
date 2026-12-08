# shellcheck shell=bash
# shellcheck disable=SC2154 # repo, upstream, work, home and AGENTS are set by the script that sources this
# Build candidate shapes from this repository's configuration and the marketplace's agents.

# opencode.jsonc has only whole-line comments.
config_json() { grep -v '^[[:space:]]*//' "$repo/opencode.jsonc"; }

# file_rules FILE: the frontmatter's permission rules as a JSON array.
file_rules() {
  awk 'NR > 1 && /^---$/ { exit }
    $1 == "-" && $2 == "action:" { a = $3 }
    $1 == "resource:" { r = $0; sub(/^ *resource: */, "", r); gsub(/^"|"$/, "", r) }
    $1 == "effect:" { print a "\t" r "\t" $2 }' "$1" |
    jq -Rn '[inputs | split("\t") | {action: .[0], resource: .[1], effect: .[2]}]'
}
frontmatter() { awk '{ print } NR > 1 && /^---$/ { exit }' "$1"; }
# The generated "Boundaries" section restates the marketplace's rules, not ours.
shared_body() { awk 'n >= 2 { if (/^## Boundaries$/) exit; print } /^---$/ { n++ }' "$1"; }

# with_policies: copy the top-level rules that are safe as policies. A policy applies to
# every agent and beats every agent's allow, so these stay ordinary rules only:
# - shell patterns that start with a wildcard, "bash *" or "sh *": they also match text
#   inside an allowed command, such as the body of a reviewer's comment;
# - the external tools that only the executive may use (FDN-023).
# Policies don't expand '~'. {env:HOME} is exact; "*/" would also match inside projects.
with_policies() {
  jq '.policies = [.permissions[]
    | select((.action == "shell" and (.resource | test("^([*]|bash [*]|sh [*])"))) | not)
    | select(.action | test("^(cloudflare_|cloudflare-api_|browse_|posthog_)") | not)
    | {action: "tool.use", resource: (.action + ":" + (.resource | sub("^~/"; "{env:HOME}/"))), effect}]'
}

# build SHAPE: write $work/SHAPE (project) and reset $home.
build() {
  local p=$work/$1 a
  mkdir -p "$p/.opencode/agents"
  [ ! -d "$home/.config/opencode/agents" ] || mv "$home/.config/opencode/agents" "$work/old-agents.$1"
  mkdir -p "$home/.config/opencode"
  git init -q "$p"
  config_json >"$p/opencode.jsonc"
  case $1 in
    today | today-policies | global | global-policies) cp "$repo"/.opencode/agents/*.md "$p/.opencode/agents/" ;;
  esac
  case $1 in
    *-policies) config_json | with_policies >"$p/opencode.jsonc" ;;
  esac
  case $1 in
    # The marketplace agents installed globally, our project unchanged.
    global*) cp -R "$upstream" "$home/.config/opencode/agents" ;;
    # The proposed shape: marketplace files committed, our models and rules in opencode.jsonc.
    layer)
      cp "$upstream"/*.md "$p/.opencode/agents/"
      for a in $AGENTS; do
        jq --arg a "$a" --argjson r "$(file_rules "$repo/.opencode/agents/$a.md")" \
          --arg m "$(awk '$1 == "model:" { print $2; exit }' "$repo/.opencode/agents/$a.md")" \
          '.agents[$a] = {model: $m, permissions: $r}' "$p/opencode.jsonc" >"$p/new"
        mv "$p/new" "$p/opencode.jsonc"
      done
      ;;
    # Our frontmatter, the marketplace's instructions, then a project section.
    composed)
      for a in $AGENTS; do
        { frontmatter "$repo/.opencode/agents/$a.md"; shared_body "$upstream/$a.md"
          printf '## This project\n\n<project section>\n'; } >"$p/.opencode/agents/$a.md"
      done
      ;;
  esac
}
