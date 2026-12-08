#!/usr/bin/env bash
# Is a policy applied from the moment OpenCode starts answering? Starts a private server
# STARTS times with the section 5 configuration of merge-order.sh and samples its decisions
# as fast as curl allows. Nothing is run; no model is called.
#
# Phases per start: "start" (until SECONDS_EACH after the agent is listed), "reload" (after
# POST /api/location/reload) and "edit" (after the configuration file is rewritten).
# Each sample asks, in this order: is the agent listed; a policy deny that the agent's own
# rule allows; an ordinary deny that no allow overrides; a command the agent allows; the
# ordinary deny for the built-in agent "build"; whether the policy plugin is listed.
# The session is created as soon as the API answers. A second one, created when the agent is
# first seen, asks for the policy deny too.
#
# Two different times are reported for an early "allow". One is a length: from the start of
# the first sample with "allow" to the end of the next sample with "deny". The other says how
# late "allow" was still seen: from the server's start, or, for a reload or an edit, from the
# first sample after it was requested. Both are observations, not limits. Waiting a fixed time
# is not a readiness check; lib.sh waits for the policy plugin instead.
#
# A policy deny answered "allow" during loading is what this measures, so it isn't a failure.
# Exit 1 if an answer contradicts R-0006: the ordinary deny was "allow" for the project's
# agent, or the policy deny was "allow" after the policy plugin was listed. Exit 2 on an error.
# Usage: policy-startup.sh SCRATCH_DIR STARTS SECONDS_EACH LABEL     LOAD=N: N busy processes
#        policy-startup.sh --summary SAMPLES                        summarize recorded samples
set -eu
summary() { # summary SAMPLES
  # Columns: run phase t0 t1 listed policy ordinary allowed build plugin second
  awk -F '\t' '
    function max(a, b) { return a > b ? a : b }
    function late() { return ph == "start" ? $3 : $3 - t } # when this sample began
    { key = $1 "," $2; ph = $2; total[ph]++ }
    key != last { last = key; open = 0; denied = 0; plugin = 0; t = $3 }
    $5 == "no" { absent[ph]++; if ($6 == "allow") early_policy[ph]++; if ($7 == "allow") early_ordinary[ph]++ }
    $6 == "allow" { p[ph]++; if (!(key in seen)) { seen[key]; runs[ph]++ } if (denied) back[ph]++; if ($10 == "yes") listed[ph]++; if (!open) { open = 1; from = $3 } plate[ph] = max(plate[ph], late()) }
    $6 == "deny" && open { open = 0; w = $4 - from; width[ph, ++nw[ph]] = w }
    $6 == "deny" && $5 == "yes" { denied = 1 }
    $7 == "allow" { o[ph]++; wrong++ }
    # Asked after the plugin was listed: the next samples (not across a reload), and the
    # second session, which comes after the plugin list in the same sample.
    ph != "reload" && plugin { after++; if ($6 == "allow") { broken++; wrong++ } }
    $10 == "yes" { plugin = 1; if ($11 == "allow" || $11 == "deny") after++; if ($11 == "allow") { broken++; wrong++ } }
    $9 == "allow" { b[ph]++; if (!(key in bseen)) { bseen[key]; bruns[ph]++ } blate[ph] = max(blate[ph], late()) }
    $11 == "allow" { s[ph]++ }
    $11 == "deny" { sd[ph]++ }
    $6 == "error" || $7 == "error" || $8 == "error" || $9 == "error" || $11 == "error" { err[ph]++ }
    END {
      split("start reload edit", order, " ")
      for (k = 1; k <= 3; k++) {
        ph = order[k]; m = nw[ph]
        for (i = 2; i <= m; i++) for (j = i; j > 1 && width[ph, j] < width[ph, j - 1]; j--) { x = width[ph, j]; width[ph, j] = width[ph, j - 1]; width[ph, j - 1] = x }
        printf "%s: %d samples, %d of them with the agent not listed; samples with an error: %d\n", ph, total[ph], absent[ph], err[ph]
        printf "  policy deny answered allow:    %d samples, in %d starts (agent not listed: %d; after an earlier deny: %d; policy plugin listed later in the same sample: %d)\n", p[ph], runs[ph], early_policy[ph], back[ph], listed[ph]
        clock = ph == "start" ? "after the server was started" : "after the first sample of this phase"
        if (m) printf "    length, from first allow seen to next deny seen, ms: shortest %d, median %d, longest %d\n", width[ph, 1], width[ph, int((m + 1) / 2)], width[ph, m]
        if (m) printf "    latest allow seen: in a sample that began %d ms %s\n", plate[ph], clock
        printf "  second session, policy deny:   allow %d, deny %d\n", s[ph], sd[ph]
        printf "  ordinary deny answered allow:  %d samples\n", o[ph]
        printf "  ordinary deny, agent build:    allow in %d samples, in %d starts\n", b[ph], bruns[ph]
        if (b[ph]) printf "    latest allow seen: in a sample that began %d ms %s\n", blate[ph], clock
      }
      printf "policy decisions asked after the policy plugin was listed: %d, of which allow: %d\n", after, broken
      exit (wrong > 0)
    }' "$1"
}
if [ "${1-}" = --summary ]; then
  summary "${2:?samples}"
  exit
fi

here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "${1:?scratch directory}"
starts=${2:?starts} seconds=${3:?seconds} label=${4:?label}
# shellcheck source=experiments/T-0031/lib.sh
. "$here/lib.sh"
work=$(mktemp -d "$(cd "$1" && pwd -P)/startup.XXXXXX")
busy=()
cleanup() {
  server_stop
  [ ${#busy[@]} -eq 0 ] || kill "${busy[@]}" 2>/dev/null || true
}
trap cleanup EXIT
for ((i = 0; i < ${LOAD:-0}; i++)); do
  (while :; do :; done) &
  busy+=($!)
done

home=$work/home project=$work/project
mkdir -p "$home" "$project/.opencode/agents"
git init -q "$project"
now() { echo $((${EPOCHREALTIME/./} / 1000)); } # milliseconds
write_config() { # write_config NOTE: the note only changes the file
  jq -n --arg note "$1" '{username: $note, permissions: [{action: "shell", resource: "gh *", effect: "deny"}],
    policies: [{action: "tool.use", resource: "shell:gh pr merge *", effect: "deny"}]}' >"$project/opencode.jsonc"
}
ask() { # ask SESSION AGENT COMMAND: curl arguments for one decision
  printf '%s\n' --next -s -u "opencode:$PASS" -H 'content-type: application/json' \
    -d "$(jq -nc --arg a "$2" --arg c "$3" '{agent: $a, action: "shell", resources: [$c]}')" \
    -w '\n' "$BASE/api/session/$1/permission"
}
effect() {
  case $1 in
    *'"effect":"allow"'*) e=allow ;;
    *'"effect":"deny"'*) e=deny ;;
    *'"effect":"ask"'*) e=ask ;;
    *) e=error ;;
  esac
}

# sample PHASE: take one sample and append it.
sample() {
  local t0 t1 plugin out row
  t0=$(now)
  mapfile -t out < <(curl -s -u "opencode:$PASS" -w '\n' "$BASE/api/agent" "${args[@]}" \
    --next -s -u "opencode:$PASS" -w '\n' "$BASE/api/plugin" "${late_args[@]}")
  t1=$(now)
  listed=no plugin=no
  case ${out[0]-} in *'"id":"reviewer"'*) listed=yes ;; esac
  case ${out[5]-} in *'"id":"opencode.config.policy"'*) plugin=yes ;; esac
  row="$n"$'\t'"$1"$'\t'$((t0 - start))$'\t'$((t1 - start))$'\t'"$listed"
  for i in 1 2 3 4; do effect "${out[i]-}"; row+=$'\t'$e; done
  if [ ${#late_args[@]} -gt 0 ]; then effect "${out[6]-}"; else e=-; fi
  printf '%s\t%s\t%s\n' "$row" "$plugin" "$e" >>"$work/samples"
}
sample_for() { # sample_for PHASE: SECONDS_EACH seconds
  local end=$(($(now) + seconds * 1000))
  while [ "$(now)" -lt "$end" ]; do
    sample "$1"
    if [ ${#late_args[@]} -eq 0 ] && [ -s "$work/late" ]; then
      mapfile -t late_args < <(ask "$(jq -r .data.id "$work/late")" reviewer "gh pr merge 1")
    fi
  done
}

for ((n = 1; n <= starts; n++)); do
  # Written just before each start, as merge-order.sh does.
  write_config "start $n"
  printf -- '---\nmode: subagent\npermissions:\n  - action: shell\n    resource: "gh pr *"\n    effect: allow\n---\nx\n' >"$project/.opencode/agents/reviewer.md"
  start=$(now)
  server_spawn "$home" "$project"
  early=''
  while [ -z "$early" ]; do
    early=$(api POST /api/session '{"agent":"reviewer"}' 2>/dev/null | jq -r '.data.id // empty' 2>/dev/null) || early=''
    [ $(($(now) - start)) -lt 60000 ] || { echo "start $n: no session after 60 s" >&2; exit 2; }
  done
  mapfile -t args < <(
    ask "$early" reviewer "gh pr merge 1"
    ask "$early" reviewer "gh api x"
    ask "$early" reviewer "gh pr comment 1"
    ask "$early" build "gh api x"
  )
  late_args=() listed=no
  rm -f "$work/late"
  while [ "$listed" = no ]; do
    sample start
    [ $(($(now) - start)) -lt 60000 ] || { echo "start $n: agent not listed after 60 s" >&2; exit 2; }
  done
  api POST /api/session '{"agent":"reviewer"}' >"$work/late.new" && mv "$work/late.new" "$work/late" &
  late_job=$!
  sample_for start
  wait "$late_job"
  api POST /api/location/reload '{}' >/dev/null &
  reload_job=$!
  sample_for reload
  wait "$reload_job" || true
  write_config "edit $n"
  sample_for edit
  server_stop
done

echo "opencode: $(opencode --version); $label; load average:$(uptime | sed 's/.*averages*://')"
echo "starts: $starts"
echo "samples: $work/samples" >&2
summary "$work/samples"
