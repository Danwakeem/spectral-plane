#!/usr/bin/env bash
# Where could a policy change what is allowed today? Only where a shared deny and a later
# allow (shared, or an agent's own) match the same text. This lists every such pair, builds
# an example for each, and asks OpenCode for its decision today and with the policies. It
# then checks the named cases in policy-cases.txt, and home folder paths.
# Usage: policy-overlaps.sh SCRATCH_DIR   (exit 1 if a result isn't the expected one)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
mkdir -p "${1:?scratch directory}"
work=$(mktemp -d "$(cd "$1" && pwd -P)/overlaps.XXXXXX")
# shellcheck disable=SC2034 # used by shapes.sh
home=$work/home AGENTS="architect executive reviewer worker" upstream=
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
# shellcheck source=experiments/T-0031/shapes.sh
. "$here/shapes.sh"
trap 'server_stop' EXIT
for s in today today-policies; do build "$s"; done
failed=0

# Every rule: number, owner, effect, action, resource.
{
  config_json | jq -r '.permissions[] | ["shared", .effect, .action, .resource] | join("\t")'
  for a in $AGENTS; do
    file_rules "$repo/.opencode/agents/$a.md" | jq -r --arg a "$a" '.[] | [$a, .effect, .action, .resource] | join("\t")'
  done
} | awk '{ print NR "\t" $0 }' >"$work/rules"
config_json | with_policies |
  jq -r '.policies[] | .effect + "\t" + (.resource | sub("[{]env:HOME[}]/"; "~/"))' >"$work/policies"

# meet(a, b): a text that both patterns match, or NONE.
awk -F '\t' '
  function walk(i, j,   c, d, r) {
    if ((i, j) in dead) return NONE
    c = substr(A, i, 1); d = substr(B, j, 1)
    if (c == "" && d == "") return ""
    if (c == "*") { r = walk(i + 1, j); if (r != NONE) return r }
    if (d == "*") { r = walk(i, j + 1); if (r != NONE) return r }
    if (c == "*" && d != "" && d != "*") { r = walk(i, j + 1); if (r != NONE) return d r }
    if (d == "*" && c != "" && c != "*") { r = walk(i + 1, j); if (r != NONE) return c r }
    if (c != "" && c == d && c != "*") { r = walk(i + 1, j + 1); if (r != NONE) return c r }
    dead[i, j] = 1
    return NONE
  }
  function meet(a, b) { split("", dead); A = a; B = b; return walk(1, 1) }
  BEGIN { NONE = "\001" }
  FILENAME ~ /policies$/ { policy[$2] = 1; next }
  { owner[$1] = $2; effect[$1] = $3; action[$1] = $4; resource[$1] = $5; n = $1 }
  END {
    for (i = 1; i <= n; i++) {
      if (owner[i] != "shared" || effect[i] != "deny") continue
      kind = ((action[i] ":" resource[i]) in policy) ? "policy" : "ordinary"
      for (j = i + 1; j <= n; j++) {
        if (effect[j] != "allow") continue
        act = meet(action[i], action[j]); if (act == NONE) continue
        text = meet(resource[i], resource[j]); if (text == NONE) continue
        # Ask the owner of the allow, or the worker for a shared one.
        print kind "\t" (owner[j] == "shared" ? "worker" : owner[j]) "\t" act "\t" (text == "" ? "x" : text) \
          "\t" action[i] " " resource[i] " | " owner[j] " " resource[j]
      }
    }
  }' "$work/policies" "$work/rules" >"$work/pairs"

# ask SHAPE IN OUT: add OpenCode's decision as column 6 (agent, action, text in 2 to 4).
ask() {
  local kind agent action text rest session a
  server_start "$home" "$work/$1" worker
  for a in $AGENTS; do
    session=$(session_new "$a")
    while IFS=$'\t' read -r kind agent action text rest; do
      [ "$agent" = "$a" ] || continue
      # shellcheck disable=SC2088 # a literal '~' from a rule
      case $text in "~/"*) text=$home/${text#??} ;; esac
      printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$kind" "$agent" "$action" "$text" "$rest" \
        "$(decide "$session" "$a" "$action" "$text")"
    done <"$2"
  done >"$3"
  server_stop
}
ask today "$work/pairs" "$work/pairs.today"
ask today-policies "$work/pairs" "$work/pairs.policies"
paste "$work/pairs.today" "$work/pairs.policies" >"$work/pairs.both"

echo "opencode: $(opencode --version)"
echo "shared rules: $(grep -c '	shared	' "$work/rules"), of which denies: $(grep -c '	shared	deny	' "$work/rules")"
echo "policies: $(wc -l <"$work/policies" | tr -d ' '): $(grep -c ^deny "$work/policies") denies, $(grep -c ^allow "$work/policies") exceptions"
echo
echo "== every shared deny that a later allow can overlap =="
echo "kind: policy or ordinary rule only; pairs: overlapping allows; change: examples the policies decide differently"
awk -F '\t' -v key="$home/.config/spectral-plane/" '
  { split($5, r, " [|] "); k = $1 "\t" r[1]; if (!(k in n)) order[++m] = k; n[k]++
    if ($6 != $12) changed[k]++
    if ($6 == "error" || $12 == "error") bad = 1
    # Only two kinds of change are intended: a command that starts with a forbidden
    # program, and an edit in the key folder.
    if ($6 != $12 && !($6 == "allow" && $12 == "deny" &&
        (($3 == "shell" && $4 ~ /^(git (push|commit|merge|rebase|cherry-pick|revert|tag)|gh |rm -|sudo |aws |wrangler |npx wrangler |npm (exec|publish)|terraform |tofu |pulumi |cdk |sst |op )/) ||
         ($3 == "edit" && index($4, key) == 1)))) { bad = 1; print "UNINTENDED " $2 " " $3 " " $4 } }
  END { for (i = 1; i <= m; i++) { split(order[i], p, "\t")
      printf "%-9s pairs %-3d change %-3d %s\n", p[1], n[order[i]], changed[order[i]], p[2] }
    exit bad }' "$work/pairs.both" || failed=1
# The numbers R-0006 reports. Fewer changes than expected would mean missing policies.
found=$(awk -F '\t' '$6 != $12 { c++ } END { print NR " pairs, " c + 0 " changed" }' "$work/pairs.both")
echo "total: $found"
if [ "$found" != "667 pairs, 379 changed" ]; then
  echo "FAIL expected 667 pairs, 379 changed"
  failed=1
fi
echo
echo "== allows that lose to a policy, with the number of examples =="
awk -F '\t' '$6 != $12 { split($5, r, " [|] "); print $6 " -> " $12 "  " $3 "  " r[2] }' "$work/pairs.both" | sort | uniq -c

echo
echo "== named cases: today, then with policies =="
grep -v '^#' "$here/policy-cases.txt" |
  awk -F '\t' '{ print "case\t" $1 "\t" $2 "\t" $3 "\t" $4 " " $5 }' >"$work/cases"
ask today "$work/cases" "$work/cases.today"
ask today-policies "$work/cases" "$work/cases.policies"
paste "$work/cases.today" "$work/cases.policies" | awk -F '\t' -v home="$home" '
  { ok = ($5 == $6 " " $12); if (!ok) bad = 1; sub(home, "~", $4)
    printf "%s %-9s %-18s %-5s %-5s %s\n", (ok ? "ok  " : "FAIL"), $2, $3, $6, $12, $4 }
  END { exit bad }' || failed=1

echo
echo "== the home folder policies alone, with macOS and Linux home folders =="
mkdir -p "$work/home-test"
git init -q "$work/home-test"
for h in /Users/someone /home/someone /root; do
  # {env:NAME} is plain text substitution, so a path can be tried without moving HOME.
  # There are no ordinary rules here: only the policies can deny.
  config_json | with_policies |
    jq '{policies: [.policies[] | .resource |= sub("[{]env:HOME[}]"; "{env:TEST_HOME}")],
         agents: {worker: {mode: "subagent"}}}' >"$work/home-test/opencode.jsonc"
  SERVER_ENV="TEST_HOME=$h" server_start "$home" "$work/home-test" worker
  session=$(session_new worker)
  while read -r want action path; do
    got=$(decide "$session" worker "$action" "$path")
    mark="ok  "
    if [ "$got" != "$want" ]; then mark=FAIL failed=1; fi
    echo "$mark $got $action $path"
  done <<EOF
deny read $h/.config/spectral-plane/x
deny edit $h/.config/spectral-plane/x
deny read $h/.wrangler/x
deny read $h/Library/Preferences/.wrangler/x
allow read $h/projects/x/.wrangler/x
allow read $h/projects/x/.config/spectral-plane/x
EOF
  server_stop
done

echo
echo "== without a valid HOME: our ordinary rules alone, then the policies alone =="
# ACCOUNT is the home folder of the account, which OpenCode falls back to.
account=$(env -u HOME bash -c 'echo ~')
config_json | jq '{permissions, agents: {worker: {mode: "subagent"}}}' >"$work/ordinary.json"
config_json | with_policies | jq '{policies, agents: {worker: {mode: "subagent"}}}' >"$work/policies.json"
while read -r mode layer want_account want_root; do
  cp "$work/$layer.json" "$work/home-test/opencode.jsonc"
  SERVER_HOME=$mode server_start "$home" "$work/home-test" worker
  session=$(session_new worker)
  for f in .config/spectral-plane/x .wrangler/x Library/Preferences/.wrangler/x; do
    got="$(decide "$session" worker read "$account/$f") $(decide "$session" worker read "/$f")"
    mark="ok  "
    if [ "$got" != "$want_account $want_root" ]; then mark=FAIL failed=1; fi
    echo "$mark HOME $mode, $layer: ACCOUNT/$f ${got% *}, /$f ${got#* }"
  done
  server_stop
done <<EOF
unset ordinary deny allow
empty ordinary deny allow
unset policies allow deny
empty policies allow deny
EOF
exit "$failed"
