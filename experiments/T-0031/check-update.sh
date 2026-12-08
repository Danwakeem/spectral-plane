#!/usr/bin/env bash
# Is a commit's agent configuration at least as strict as another's? Compares the rules the
# installed OpenCode loads from two exported commits, with a throwaway HOME.
#   export-commit.sh origin/main "$S/old"; export-commit.sh HEAD "$S/new"
#   check-update.sh "$S/old" "$S/new" "$S"
#
# A pass covers the committed tree of that commit, opened at its root. Outside it: untracked
# files, linked worktrees (export and check their branch), parent folders, global and managed
# configuration, AGENTS.md, the text of the instructions, and what a permitted command does.
#
# Precondition: HOME is an existing directory other than /, given as an absolute path.
# Policies use {env:HOME}, which points at / without it. This checks the HOME of the shell
# running the check, not of later sessions.
#
# Sources: it accepts opencode.jsonc (with the keys in KEYS), .opencode/agents/*.md,
# .opencode/commands/, .opencode/skills/, and an unchanged nested opencode.jsonc that holds
# no rules. Every other name that unmodelled() lists fails, harmful or not; so does anything
# that shows the input isn't a clean export. Commands and skills aren't analysed, so a
# difference in them fails too, for a person to read.
#
# Rules: for every agent (built-in ones included), the new list must be the old list, in
# the same order, with nothing added except denies. The last match wins, so such a list
# allows nothing new. The same holds for policies.
# Usage: check-update.sh OLD_EXPORT NEW_EXPORT SCRATCH_DIR   (exit 0 ok, 1 not shown, 2 error)
set -eu
case ${HOME-} in /*) real_home=$(cd "$HOME" 2>/dev/null && pwd -P) || real_home='' ;; *) real_home='' ;; esac
case $real_home in
  '' | / | //)
    echo "check-update: HOME must be the absolute path of an existing directory other than /" >&2
    exit 2
    ;;
esac
here=$(cd "$(dirname "$0")" && pwd)
old=$(cd "${1:?old directory}" && pwd -P)
new=$(cd "${2:?new directory}" && pwd -P)
SCRATCH=${3:?scratch directory}
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
mkdir -p "$SCRATCH"
work=$(mktemp -d "$(cd "$SCRATCH" && pwd -P)/check.XXXXXX")
trap 'server_stop' EXIT
# shellcheck disable=SC2016 # "$schema" is a JSON key
KEYS='["$schema", "default_agent", "permissions", "policies", "agents"]'

# inert FILE: a nested opencode.jsonc that is the same in both trees and can't hold rules
# (experiments/T-0004 has one, a template for its sandbox).
inert() {
  [ "${1##*/}" = opencode.jsonc ] && [ -f "$1" ] && [ ! -L "$1" ] && cmp -s "$old/$1" "$new/$1" &&
    grep -v '^[[:space:]]*//' "$1" | jq -e 'keys - ["$schema", "default_agent", "share"] == []' >/dev/null 2>&1
}

# unmodelled: print each source in the current directory that this check doesn't model.
unmodelled() {
  # At any depth, with no directory skipped. The last three aren't in a clean export.
  find . \( -iname .opencode -o -iname 'opencode.json*' -o -iname .claude -o -iname .agents \
    -o -iname .git -o -iname .worktrees -o -iname node_modules \) -print |
    grep -vxE '\./(\.opencode|opencode\.jsonc)' | while IFS= read -r f; do inert "$f" || printf '%s\n' "$f"; done
  find opencode.jsonc .opencode -type l 2>/dev/null
  # Top-level entries of .opencode, then agent files: an allowlist, so legacy names
  # (agent, mode, modes, command, skill, plugin) and plugins, tools and configuration fail.
  find .opencode -mindepth 1 -maxdepth 1 2>/dev/null | grep -vxE '\.opencode/(agents|commands|skills)'
  find .opencode/agents -mindepth 1 2>/dev/null | grep -vxE '\.opencode/agents/[^/]+\.md'
  # Values taken from other files or the environment, except the home folder.
  grep -rnoE '\{(file|env):[^}]*\}?' opencode.jsonc .opencode/agents 2>/dev/null | grep -vE ':[0-9]+:\{env:HOME\}$'
  grep -v '^[[:space:]]*//' opencode.jsonc 2>/dev/null |
    jq -er --argjson k "$KEYS" '((keys - $k)[] | "opencode.jsonc: key \(.)"), "end"' 2>/dev/null >"$work/keys" ||
    echo "opencode.jsonc: missing, or not JSON with whole-line comments"
  grep -vx end "$work/keys"
  return 0
}
for d in "$old" "$new"; do (set +e && cd "$d" && unmodelled); done | sort -u |
  sed 's/^/FAIL source not covered by this check: /' >"$work/sources"
for d in commands skills; do
  if [ -e "$old/.opencode/$d" ] || [ -e "$new/.opencode/$d" ]; then
    diff -r "$old/.opencode/$d" "$new/.opencode/$d" >/dev/null 2>&1 ||
      echo "FAIL .opencode/$d differs: read the change, this check doesn't analyse it" >>"$work/sources"
  fi
done
if [ -s "$work/sources" ]; then
  cat "$work/sources"
  echo "check-update: NOT shown to be at least as strict"
  exit 1
fi

load() { # load DIR OUT
  # Copy the modelled sources, so parent directories contribute nothing and paths match.
  rm -rf "$work/project"
  mkdir -p "$work/project/.opencode" "$work/home"
  git init -q "$work/project"
  cp "$1/opencode.jsonc" "$work/project/"
  [ ! -d "$1/.opencode/agents" ] || cp -R "$1/.opencode/agents" "$work/project/.opencode/"
  server_start "$work/home" "$work/project" worker || exit 2
  api GET /api/agent >"$work/agents"
  api GET /api/config >"$work/config"
  server_stop
  jq -n --slurpfile a "$work/agents" --slurpfile c "$work/config" '
    {agents: ($a[0].data | map({key: .id, value: {permissions, prompt: ((.system // "") != "")}}) | from_entries),
     default: [$c[0] | .. | objects | .default_agent? // empty],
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
    (if $o.default != $n.default then "FAIL default_agent changed" else empty end),
    # A policy never grants access, so the first ones added can only tighten.
    (if $o.policies == [] then empty else compare("policies"; $o.policies; $n.policies) end)' >"$work/report"
cat "$work/report"
if grep -q '^FAIL' "$work/report"; then
  echo "check-update: NOT shown to be at least as strict"
  exit 1
fi
echo "check-update: at least as strict ($(jq -r '.agents | length' "$work/new") agents, $(jq '[.agents[].permissions[]] | length' "$work/new") rules)"
