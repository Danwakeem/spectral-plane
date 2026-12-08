#!/usr/bin/env bash
# Build each candidate shape from this repository's real configuration and the
# marketplace's real agents, then compare what OpenCode decides with what it decides
# today. Nothing is installed; no model is called.
#
# For every agent and every rule in either configuration, the probes are the rule's
# own pattern with '*' replaced by nothing and by 'x', plus the commands in
# probes.txt. A probe is a sample, not a proof, so the report also lists every allow
# rule a shape adds and every rule of ours it loses.
#
# Usage: compare-shapes.sh MARKETPLACE_DIR SCRATCH_DIR [SHAPE...]
# Exit: 0 when every shape gives the number of looser and stricter probes that R-0006 reports.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
upstream=${1:?marketplace directory}/plugins/engineering-team/generated/opencode/agents
SCRATCH=${2:?scratch directory}
shift 2
[ $# -gt 0 ] || set -- global layer composed today-policies global-policies
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
mkdir -p "$SCRATCH"
SCRATCH=$(cd "$SCRATCH" && pwd -P)
work=$(mktemp -d "$SCRATCH/compare.XXXXXX")
trap 'server_stop' EXIT
home=$work/home # one path for every shape, so expanded '~' rules compare equal
AGENTS="architect executive reviewer worker"

# shellcheck source=experiments/T-0031/shapes.sh
. "$here/shapes.sh"

# rules SHAPE: {agent: effective rules} as OpenCode reports them.
rules() {
  local a
  for a in $AGENTS; do
    api GET "/api/agent/$a" | jq --arg a "$a" '{($a): (.data // .).permissions}'
  done | jq -s add
}

# answers SHAPE PROBES: "agent TAB action TAB resource TAB effect" for every probe.
answers() {
  local agent action resource session
  for agent in $AGENTS; do
    session=$(session_new "$agent")
    while IFS=$'\t' read -r action resource; do
      printf '%s\t%s\t%s\t%s\n' "$agent" "$action" "$resource" "$(decide "$session" "$agent" "$action" "$resource")"
    done <"$2"
  done
}

for shape in today "$@"; do
  build "$shape"
  server_start "$home" "$work/$shape" worker
  rules >"$work/$shape.rules"
  server_stop
done

# The same probes for every shape: from the rules of all of them, plus our own list.
{
  jq -rs '[.[][][]] | unique[] | . as $r | ("", "x") as $f
    | [($r.action | gsub("\\*"; "x")), ($r.resource | gsub("\\*"; $f))] | select(.[1] != "") | @tsv' "$work"/*.rules
  grep -v '^#' "$here/probes.txt"
} | sort -u >"$work/probes"

echo "opencode: $(opencode --version)"
echo "probes:   $(wc -l <"$work/probes" | tr -d ' ') per agent, 4 agents"
status=0
for shape in today "$@"; do
  # The home directory is shared, so restore this shape's global agents.
  [ ! -d "$home/.config/opencode/agents" ] || mv "$home/.config/opencode/agents" "$work/used.$shape"
  case $shape in global*) cp -R "$upstream" "$home/.config/opencode/agents" ;; esac
  server_start "$home" "$work/$shape" worker
  answers "$shape" "$work/probes" >"$work/$shape.answers"
  server_stop
  [ "$shape" != today ] || continue

  echo
  echo "== $shape, compared with today =="
  if grep -q 'error$' "$work/$shape.answers"; then
    echo "some probes failed" && exit 2
  fi
  paste "$work/today.answers" "$work/$shape.answers" | awk -F '\t' '
    BEGIN { rank["deny"] = 0; rank["ask"] = 1; rank["allow"] = 2 }
    { total++ }
    rank[$8] > rank[$4] { looser++; print "LOOSER    " $1 "\t" $2 "\t" $3 "\t" $4 " -> " $8 }
    rank[$8] < rank[$4] { stricter++ }
    END { printf "decisions: %d, looser: %d, stricter: %d\n", total, looser, stricter }' >"$work/$shape.report"
  sort "$work/$shape.report"
  jq -rn --slurpfile t "$work/today.rules" --slurpfile c "$work/$shape.rules" '
    ($t[0] | keys[]) as $a | ($t[0][$a]) as $old | ($c[0][$a]) as $new
    | (if $old == $new then "rules:     \($a): identical list, same order" else empty end),
      (($new - $old)[] | select(.effect != "deny") | "NEW ALLOW \($a): \(.action) \(.resource)"),
      (($old - $new)[] | "LOST RULE \($a): \(.effect) \(.action) \(.resource)")'
  # The results R-0006 reports: looser and stricter probes.
  case $shape in
    global) wanted="looser: 13, stricter: 47" ;;
    layer) wanted="looser: 22, stricter: 47" ;;
    composed | today-policies) wanted="looser: 0, stricter: 0" ;;
    global-policies) wanted="looser: 0, stricter: 47" ;;
  esac
  if ! grep -q "^decisions: 1484, $wanted\$" "$work/$shape.report"; then
    echo "FAIL $shape: expected 1484 decisions, $wanted"
    status=1
  fi
done
echo
echo "evidence: $work"
exit "$status"
