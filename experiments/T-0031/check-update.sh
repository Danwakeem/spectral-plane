#!/usr/bin/env bash
# Is a changed agent configuration at least as strict as the old one? Compares what the
# installed OpenCode actually loads from two project directories, with a throwaway HOME.
#
# A pass is a proof, not a sample: for every agent (built-in ones included), the new rule
# list must be the old list, in the same order, with nothing added except deny rules. The
# last matching rule wins, so such a list can't allow anything the old one didn't. The same
# holds for policies. Anything else fails and is printed for a person to decide.
#
# It doesn't see agents installed globally; check those with: opencode debug agents
# Usage: check-update.sh OLD_DIR NEW_DIR SCRATCH_DIR   (exit 0 ok, 1 not proven, 2 error)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
old=$(cd "${1:?old directory}" && pwd -P)
new=$(cd "${2:?new directory}" && pwd -P)
SCRATCH=${3:?scratch directory}
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
mkdir -p "$SCRATCH"
work=$(mktemp -d "$(cd "$SCRATCH" && pwd -P)/check.XXXXXX")
trap 'server_stop' EXIT

load() { # load DIR OUT
  # Copy only the configuration, so parent directories contribute nothing and paths match.
  rm -rf "$work/project"
  mkdir -p "$work/project/.opencode" "$work/home"
  git init -q "$work/project"
  local f
  for f in opencode.json opencode.jsonc .opencode/opencode.json .opencode/opencode.jsonc .opencode/agents; do
    [ ! -e "$1/$f" ] || cp -R "$1/$f" "$work/project/$f"
  done
  server_start "$work/home" "$work/project" worker || exit 2
  api GET /api/agent >"$work/agents"
  api GET /api/config >"$work/config"
  server_stop
  jq -n --slurpfile a "$work/agents" --slurpfile c "$work/config" '
    {agents: ($a[0].data | map({key: .id, value: {permissions, prompt: ((.system // "") != "")}}) | from_entries),
     policies: [$c[0] | .. | objects | .policies? // empty | .[]?]}' >"$2"
}
load "$old" "$work/old"
load "$new" "$work/new"

jq -rn --slurpfile o "$work/old" --slurpfile n "$work/new" '
  def show: "\(.effect) \(.action) \(.resource)";
  # Walk the new list: each item is the next old rule, or an added deny, or a problem.
  def compare($what; $old; $new):
    reduce $new[] as $r ({i: 0, bad: [], added: []};
      if $r == $old[.i] then .i += 1
      elif $r.effect == "deny" then .added += [$r]
      else .bad += [$r] end)
    | (.bad[] | "FAIL \($what): added or moved: \(show)"),
      (if .i < ($old | length) then "FAIL \($what): missing or moved: \($old[.i] | show)" else empty end),
      (.added[] | "note \($what): added deny: \(show)");
  $o[0] as $o | $n[0] as $n
  | ($o.agents | keys[] as $a | if $n.agents[$a] then
        compare($a; $o.agents[$a].permissions; $n.agents[$a].permissions),
        (if $o.agents[$a].prompt and ($n.agents[$a].prompt | not) then "FAIL \($a): its instructions are now empty" else empty end)
      else "FAIL \($a): agent no longer exists" end),
    (($n.agents | keys) - ($o.agents | keys) | .[] | "FAIL \(.): new agent, nothing to compare it with"),
    # A policy never grants access, so the first ones added can only tighten.
    (if $o.policies == [] then empty else compare("policies"; $o.policies; $n.policies) end)' >"$work/report"
cat "$work/report"
if grep -q '^FAIL' "$work/report"; then
  echo "check-update: NOT proven at least as strict"
  exit 1
fi
echo "check-update: at least as strict ($(jq -r '.agents | length' "$work/new") agents, $(jq '[.agents[].permissions[]] | length' "$work/new") rules)"
