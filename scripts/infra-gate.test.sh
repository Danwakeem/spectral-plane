#!/usr/bin/env bash
# Tests for scripts/infra-gate: F1-F33 must be rejected and P1-P6 must pass
# (R-0004 §8.4). Each rejection names the rule that must reject it, so another
# rule rejecting the same fixture does not hide a missing one.
#
# Plans and states are synthetic, written to the documented 'tofu show -json'
# format; no real plan exists yet. Every ID and unrelated Worker name here is
# made up. The fixtures run against a copy of the gate whose approved list holds
# the fake IDs; the committed gate is checked against the repository at the end.
# INFRA_GATE=PATH runs the suite against another copy (planted defects).
# jq variables in single quotes are meant literally.
# shellcheck disable=SC2016
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$HERE")
SOURCE=${INFRA_GATE:-$HERE/infra-gate}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/infra-gate-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT

ACCT=000000000000000000000000000acc01
API=00000000000000000000000000000a91
VIEW=00000000000000000000000000000b1e
FOREIGN=00000000000000000000000000000f0e
ZONE=000000000000000000000000000020e1
REC=00000000000000000000000000000dc1
REC_MX=00000000000000000000000000000dc2
REC_DMARC=00000000000000000000000000000dc3
DOM=00000000000000000000000000000d01
KV=00000000000000000000000000000c01
UNRELATED='unrelated-worker-a unrelated-worker-b unrelated-worker-c unrelated-worker-d'
A=cloudflare_worker.api

# The copy under test: only the approved block differs.
GATE=$TMP/infra-gate
{
  sed '/^# APPROVED-BEGIN$/,$d' "$SOURCE"
  printf "APPROVED_ACCOUNT=%s\nAPPROVED_ZONES=%s\nAPPROVED_IMPORTS='\n" "$ACCT" "$ZONE"
  printf '%s\n' "cloudflare_worker.api=$ACCT/$API" "cloudflare_worker.view=$ACCT/$VIEW" \
    "cloudflare_dns_record.spf=$ZONE/$REC" "cloudflare_dns_record.null_mx=$ZONE/$REC_MX" \
    "cloudflare_dns_record.dmarc=$ZONE/$REC_DMARC" "cloudflare_workers_custom_domain.apex=$ACCT/$DOM" \
    "cloudflare_workers_kv_namespace.oauth=$ACCT/$KV" "'"
  sed '1,/^# APPROVED-END$/d' "$SOURCE"
} >"$GATE"
grep -q '^usage() {' "$GATE" && [ "$(grep -c "$ACCT" "$GATE")" -gt 0 ] || {
  echo "FAIL: cannot make the copy of $SOURCE under test"
  exit 1
}

passed=0
failed=0
out=''
code=0
good() { passed=$((passed + 1)); }
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}

# edit FILE FILTER: changes a fixture with jq; a failing filter is a failure.
edit() {
  local new
  if new=$(jq --arg acct "$ACCT" --arg api "$API" --arg view "$VIEW" --arg foreign "$FOREIGN" \
    --arg zone "$ZONE" --arg rec "$REC" --arg dom "$DOM" --arg kv "$KV" "$2" "$1"); then
    printf '%s\n' "$new" >"$1"
  else
    out='' && not_ok "fixture: jq failed: $2"
  fi
}

# --- fixtures: two Workers, adopted (import) or already in state (change) ---

JQ_WORKER='def worker($id; $name): {account_id: $acct, id: $id, name: $name, logpush: false, tags: []};
def entry($address; $values; $actions): {address: $address, mode: "managed", type: ($address | split(".")[0]),
  name: ($address | split(".")[1]), provider_name: "registry.opentofu.org/cloudflare/cloudflare",
  change: {actions: $actions, before: $values, after: $values, after_unknown: {}}};'

base() {
  jq -n --arg acct "$ACCT" --arg api "$API" --arg view "$VIEW" '
    {"cloudflare_worker.api": {import_id: "\($acct)/\($api)", state_id: $api, identity: {account_id: $acct, name: "spectral-api"}},
     "cloudflare_worker.view": {import_id: "\($acct)/\($view)", state_id: $view, identity: {account_id: $acct, name: "spectral-view"}}}
  ' >"$TMP/inv.json"
  jq -n --arg acct "$ACCT" --arg api "$API" --arg view "$VIEW" --arg other "${FOREIGN%?}" --arg names "$UNRELATED" '
    {account_id: $acct, dns: {}, workers: ([{id: $api, name: "spectral-api"}, {id: $view, name: "spectral-view"}]
      + [$names | split(" ") | to_entries[] | {id: "\($other)\(.key)", name: .value}])}' >"$TMP/listing.json"
  adopting
}
adopting() {
  echo '{"format_version":"1.0"}' >"$TMP/state.json"
  jq -n --arg acct "$ACCT" --arg api "$API" --arg view "$VIEW" "$JQ_WORKER"'
    {format_version: "1.2", terraform_version: "1.13.11", resource_changes: [
      entry("cloudflare_worker.api"; worker($api; "spectral-api"); ["no-op"]),
      entry("cloudflare_worker.view"; worker($view; "spectral-view"); ["no-op"])]}
    | .resource_changes[] |= (.change.importing = {id: "\($acct)/\(.change.before.id)"})' >"$TMP/plan.json"
}
# changing: the same two Workers, already in state: no-op without importing.
changing() {
  base
  edit "$TMP/plan.json" 'del(.resource_changes[].change.importing)'
  jq '{format_version: "1.0", terraform_version: "1.13.11", values: {root_module: {resources:
    [.resource_changes[] | {address, mode, type, name, values: .change.before}]}}}' "$TMP/plan.json" >"$TMP/state.json"
}

# add_resource ADDRESS ENTRY_JSON VALUES_JSON: an adopted resource of another
# type: inventory entry, state resource and a no-op change.
add_resource() {
  edit "$TMP/inv.json" ".[\"$1\"] = $2"
  edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"$1\"; $3; [\"no-op\"])]"
  edit "$TMP/state.json" "$JQ_WORKER .values.root_module.resources += [{address: \"$1\", mode: \"managed\", values: $3}]"
}
with_record() {
  changing
  add_resource cloudflare_dns_record.spf \
    '{import_id: "\($zone)/\($rec)", state_id: $rec, identity: {zone_id: $zone, name: "speck.page", type: "TXT"}}' \
    '{id: $rec, zone_id: $zone, name: "speck.page", type: "TXT", content: "\"v=spf1 -all\"", ttl: 1, proxied: false}'
  edit "$TMP/listing.json" '.dns[$zone] = [{name: "speck.page", type: "TXT"}, {name: "speck.page", type: "AAAA"}]'
}
with_domain() {
  changing
  add_resource cloudflare_workers_custom_domain.apex \
    '{import_id: "\($acct)/\($dom)", state_id: $dom, identity: {account_id: $acct, zone_id: $zone, hostname: "speck.page", service: "spectral-view", environment: "production"}}' \
    '{id: $dom, account_id: $acct, zone_id: $zone, hostname: "speck.page", service: "spectral-view", environment: "production"}'
}

# A pending create: ADDRESS ENTRY_JSON AFTER_JSON, added to the current fixtures.
add_pending() {
  edit "$TMP/inv.json" ".[\"$1\"] = {pending: true, identity: $2}"
  edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"$1\"; null; [\"create\"])
    | .change.after = $3 | .change.after_unknown = {id: true}]"
}
pending_record() {
  edit "$TMP/listing.json" '.dns[$zone] = [{name: "www.speck.page", type: "TXT"}, {name: "speck.page", type: "AAAA"}]'
  add_pending cloudflare_dns_record.dmarc '{zone_id: $zone, name: "_dmarc.speck.page", type: "TXT"}' \
    '{zone_id: $zone, name: "_dmarc.speck.page", type: "TXT", content: "\"v=DMARC1; p=reject\"", ttl: 1, proxied: false}'
}
pending_domain() {
  changing
  edit "$TMP/listing.json" '.domains = [{hostname: "other.example"}]'
  add_pending cloudflare_workers_custom_domain.apex \
    '{account_id: $acct, zone_id: $zone, hostname: "speck.page", service: "spectral-view", environment: "production"}' \
    '{account_id: $acct, zone_id: $zone, hostname: "speck.page", service: "spectral-view", environment: "production"}'
}

# one CHANGE_FILTER: edits the first change (the api Worker).
one() { edit "$TMP/plan.json" ".resource_changes[0] |= ($1)"; }
# change_at ADDRESS FILTER: edits the change at ADDRESS.
change_at() { edit "$TMP/plan.json" "(.resource_changes[] | select(.address == \"$1\")) |= ($2)"; }

run_gate() {
  out=$("$BASH" "$GATE" plan "$TMP/inv.json" "$TMP/state.json" "$TMP/plan.json" "$TMP/listing.json" "$@" 2>&1)
  code=$?
}
# refused LABEL TEXT [FLAG]: exit 1 and TEXT in the output.
refused() {
  local label=$1 text=$2
  shift 2
  run_gate "$@"
  if [ "$code" -eq 1 ] && [[ $out == *"$text"* ]] && [[ $out != *"infra-gate: PASS"* ]]; then
    good
  else
    not_ok "$label: want rejection with '$text' (exit $code)"
  fi
}
# accepted LABEL MODE [FLAG]
accepted() {
  local label=$1 mode=$2
  shift 2
  run_gate "$@"
  if [ "$code" -eq 0 ] && [[ $out == *"### infra-gate: PASS ($mode mode)"* ]]; then
    good
  else
    not_ok "$label: want PASS in $mode mode (exit $code)"
  fi
}
R="REJECT $A:"
ALLOW="--allow-replace=$A:founder approved"

# --- P1-P6: must pass ---
base
accepted "P1 adopt: composite importing.id, no-op, bare after.id" adopt
with_record
change_at cloudflare_dns_record.spf '.change.actions = ["update"] | .change.before.content = "\"v=spf1 ~all\""'
accepted "P2 change: update restoring a DNS record's approved content" change
if [[ $out == *'| cloudflare_dns_record.spf | ["update"] | no | content | ok |'* ]] && [[ $out != *spf1* ]]; then
  good
else
  not_ok "P2: summary names the changed attribute and prints no value"
fi
changing
pending_record
accepted "P3 create for a pending address with no collision" change
changing
accepted "P4 all no-op with matching state_id" change
changing
one '.change.actions = ["create","delete"] | del(.change.after.id) | .change.after_unknown = {id: true}'
accepted "P5 allowed replacement with matching ids and identity" change "$ALLOW"
base
accepted "P6 the same Worker adopted" adopt
changing
accepted "P6 the same Worker later, no-op in change mode" change

# --- F1-F8: destructive and identity-changing actions ---
changing
one '.change.actions = ["delete"] | .change.after = null'
refused "F1 delete a Worker" "$R [rule1] actions [\"delete\"]"
changing
one '.change.actions = ["delete","create"]'
refused "F2 replace, delete first" "$R [rule1] actions [\"delete\",\"create\"]"
changing
one '.change.actions = ["create","delete"]'
refused "F3 replace, create first" "$R [rule1] actions [\"create\",\"delete\"]"
changing
one '.change.actions = ["update"] | .change.after.name = "unrelated-worker-a"'
refused "F4 rename a Worker" "$R [rule5] after.name differs"
with_domain
change_at cloudflare_workers_custom_domain.apex '.change.actions = ["update"] | .change.after.hostname = "www.speck.page"'
refused "F5 change a Custom Domain hostname" "[rule5] after.hostname differs"
with_domain
change_at cloudflare_workers_custom_domain.apex '.change.actions = ["update"] | .change.after.service = "unrelated-worker-a"'
refused "F5 change a Custom Domain service" "[rule5] after.service differs"
with_record
change_at cloudflare_dns_record.spf '.change.actions = ["update"] | .change.after.name = "www.speck.page"'
refused "F6 rename a DNS record" "[rule5] after.name differs"
with_record
change_at cloudflare_dns_record.spf '.change.actions = ["update"] | .change.after.type = "CNAME"'
refused "F6 change a DNS record type" "[rule5] after.type differs"
changing
one '.change.actions = ["update"] | del(.change.after.name) | .change.after_unknown = {name: true}'
refused "F7 name unknown after apply" "$R [rule5] after.name is unknown"
for action in update no-op; do
  changing
  one ".change.actions = [\"$action\"] | .change.before.id = \$foreign | .change.after.id = \$foreign"
  refused "F8 $action on a foreign Worker" "$R [rule4] before.id"
done

# --- F9, F10: foreign imports and addresses ---
for target in sst-state $UNRELATED; do
  base
  one ".change.importing.id = \"\(\$acct)/$target\""
  refused "F9 import $target" "$R [rule3] importing.id"
  changing
  edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"cloudflare_worker.other\"; worker(\$foreign; \"$target\"); [\"no-op\"])]"
  refused "F10 address for $target not in the inventory" "REJECT cloudflare_worker.other: [rule2] address is not in the inventory"
done
changing
edit "$TMP/plan.json" "$JQ_WORKER"' .resource_changes += [entry("cloudflare_r2_bucket.state"; {id: "sst-state", name: "sst-state"}; ["no-op"])
  | .change.importing = {id: "\($acct)/sst-state/default"}]'
refused "F10 the sst-state bucket" "REJECT cloudflare_r2_bucket.state: [rule2] address is not in the inventory"
for target in $UNRELATED; do
  base
  one ".change.before.name = \"$target\" | .change.after.name = \"$target\""
  refused "a no-op import whose live object is $target" "$R [rule5] before.name"
done

# --- F11-F20 ---
changing
one '.change.actions = ["create"] | .change.before = null'
refused "F11 create for an address with a state_id" "$R [rule6] create for an address that is not pending"
base
pending_record
refused "F12 adopt mode: create" "REJECT cloudflare_dns_record.dmarc: [rule7]"
base
one '.change.actions = ["update"] | .change.after.logpush = true'
refused "F13 adopt mode: update of an imported resource" "$R [rule7]"
base
one 'del(.change.importing)'
refused "F14 adopt mode: no importing" "$R [rule7]"
changing
one '.change.actions = ["forget"]'
refused "F15 forget" "$R [rule1]"
one '.change.actions = ["forget","create"]'
refused "F15 forget and create" "$R [rule1]"
changing
one '.change.actions = ["read"]'
refused "F16 read" "$R [rule1]"
changing
one '.change.actions = ["frobnicate"]'
refused "F17 unknown action" "$R [rule1]"
refused "F17 unknown action with --allow-replace" "$R [rule1]" "$ALLOW"
changing
one '.provider_name = "registry.opentofu.org/hashicorp/external"'
refused "F18 another provider" "$R [rule2] provider"
base
refused "F19 --allow-replace in adopt mode" "[rule9] --allow-replace is not available in adopt mode" "$ALLOW"
base
one '.change.actions = ["create","delete"]'
refused "F19 --allow-replace does not lift rule1 in adopt mode" "$R [rule1]" "$ALLOW"
changing
one '.change.actions = ["create","delete"]'
refused "F20 --allow-replace for a different address" "$R [rule1]" "--allow-replace=cloudflare_worker.view:wrong one"
refused "F20 unused override is itself rejected" "[rule9] --allow-replace names an address" "--allow-replace=cloudflare_worker.view:wrong one"

# --- F21-F24: ID shapes ---
base
one '.change.importing.id = $api'
refused "F21 bare importing.id" "$R [rule3] importing.id"
changing
one '.change.before.id = "\($acct)/\($api)" | .change.after.id = .change.before.id'
refused "F22 composite before.id" "$R [rule4] before.id"
base
one '.change.after.id = $foreign'
refused "F23 imported id differs from state_id" "$R [rule3] the imported id"
# Adoption proves the bare id: unknown, absent or null is not proof.
for filter in 'del(.change.after.id) | .change.after_unknown.id = true' 'del(.change.after.id)' \
  '.change.after.id = null' '.change.after_unknown.id = true'; do
  base
  one "$filter"
  refused "adopt with no known imported id: $filter" "$R [rule3] the imported id"
  changing
  one ".change.importing = {id: \"\(\$acct)/\(\$api)\"} | $filter"
  refused "change-mode import with no known id: $filter" "$R [rule3] the imported id"
done
# The after.id check of an object already in state, on its own.
for action in no-op update; do
  changing
  one ".change.actions = [\"$action\"] | .change.after.id = \$foreign"
  refused "$action whose after.id alone is foreign" "$R [rule4] after.id"
done

# r0a_case LABEL TEXT: runs r0a on $TMP/infra; TEXT empty means it must pass.
r0a_case() {
  out=$("$BASH" "$GATE" r0a "$TMP/inv.json" "$TMP/infra" 2>&1)
  code=$?
  if [ -z "$2" ]; then
    if [ "$code" -eq 0 ]; then good; else not_ok "$1: should pass"; fi
  elif [ "$code" -eq 1 ] && [[ $out == *"$2"* ]]; then
    good
  else
    not_ok "$1: want rejection with '$2' (exit $code)"
  fi
}
config() {
  base
  rm -rf "$TMP/infra"
  mkdir "$TMP/infra"
  printf 'import {\n  to = cloudflare_worker.api\n  id = "%s/%s"\n}\n\nimport {\n  to = cloudflare_worker.view\n  id = "%s/%s"\n}\n' \
    "$ACCT" "$API" "$ACCT" "$VIEW" >"$TMP/infra/workers.tf"
}
set_id() { # set_id OLD NEW
  local text
  text=$(cat "$TMP/infra/workers.tf")
  printf '%s\n' "${text/"$1"/"$2"}" >"$TMP/infra/workers.tf"
}
config
r0a_case "R0a matching import blocks" ''
for target in sst-state/default $UNRELATED; do
  config
  set_id "$ACCT/$API" "$ACCT/$target"
  r0a_case "F24 import block for $target" "[r0a] cloudflare_worker.api: import id differs"
done
config
printf 'import {\n  to = cloudflare_worker.stash\n  id = "%s/unrelated-worker-d"\n}\n' "$ACCT" >"$TMP/infra/more.tf"
r0a_case "R0a import to an unknown address" "which is not in the inventory"
config
edit "$TMP/inv.json" '."cloudflare_worker.api" = {pending: true, identity: ."cloudflare_worker.api".identity}'
r0a_case "R0a import to a pending address" "import targets the pending address"
config
printf 'resource "x" "y" {}\n' >"$TMP/infra/workers.tf"
r0a_case "R0a existing entry without an import block" "has no import block"
for line in 'import { to = cloudflare_worker.api }' 'x = 1 /* import */' 'import{'; do
  config
  printf '%s\n' "$line" >>"$TMP/infra/workers.tf"
  r0a_case "R0a unreadable form: $line" "[r0a] cannot read the import blocks"
done
config
set_id "id = \"$ACCT/$API\"" 'id = var.target'
r0a_case "R0a non-literal id" "[r0a] cannot read the import blocks"
for extra in extra.tofu main.tf.json x.tofu.json; do
  config
  echo '{}' >"$TMP/infra/$extra"
  r0a_case "R0a other config file $extra" "only .tf files"
done

# --- F25-F28 ---
changing
one '.change.actions = ["create","delete"] | .change.before.id = $foreign | del(.change.after.id)'
refused "F25 override with a foreign before.id" "$R [rule4] before.id" "$ALLOW"
changing
one '.change.actions = ["delete","create"] | .change.after.name = "unrelated-worker-a" | del(.change.after.id)'
refused "F26 override renaming by replacement" "$R [rule5] after.name differs" "$ALLOW"
changing
one '.change.actions = ["delete"] | .change.after = null'
refused "F27 override with delete alone" "$R [rule1]" "$ALLOW"
changing
one '.previous_address = "cloudflare_worker.old"'
refused "F28 state move" "$R [rule2] state moves"

# --- F29-F32: pending creates ---
changing
pending_record
edit "$TMP/listing.json" '.dns[$zone] += [{name: "_DMARC.speck.page.", type: "TXT"}]'
refused "F29 pending record already exists" "[rule6] a DNS record with this name and type already exists"
pending_domain
accepted "a pending Custom Domain that is not attached" change
edit "$TMP/listing.json" '.domains += [{hostname: "speck.page"}]'
refused "F30 pending Custom Domain already attached" "[rule6] the hostname is already attached"
changing
pending_record
edit "$TMP/plan.json" '.prior_state = {values: {root_module: {resources: [{address: "cloudflare_dns_record.dmarc"}]}}}'
refused "F31 pending address in prior_state" "[rule6] the address already exists in state"
changing
pending_record
change_at cloudflare_dns_record.dmarc '.change.after.name = "mail.speck.page"'
refused "F32 pending create with another identity" "[rule5] after.name differs"
changing
pending_record
change_at cloudflare_dns_record.dmarc '.change.after_unknown.name = true'
refused "F32 pending create with an unknown identity" "[rule5] after.name is unknown"
changing
add_pending cloudflare_worker.new '{account_id: $acct, name: "spectral-new"}' '{account_id: $acct, name: "spectral-new"}'
accepted "a pending Worker with a free name" change
edit "$TMP/listing.json" '.workers += [{id: $foreign, name: "spectral-new"}]'
refused "pending Worker name already taken" "[rule6] a Worker with this name already exists"
changing
pending_record
edit "$TMP/listing.json" '.dns = {}'
refused "pending record in an unlisted zone" "[rule6] the zone was not listed"

# --- F33 and R0b: a stub curl on a stub-only PATH; the real API is unreachable ---
mkdir "$TMP/bin"
for tool in bash jq rm cat awk; do ln -s "$(command -v "$tool")" "$TMP/bin/$tool"; done
cat >"$TMP/bin/curl" <<'STUB'
#!/usr/bin/env bash
# Records the arguments and stdin; answers from $STUB_DIR/<kind>.<page>.
url=${!#}
printf '%s\n' "$*" >>"$STUB_DIR/args"
cat >>"$STUB_DIR/stdin"
page=${url##*page=}
case $url in
  https://api.cloudflare.com/client/v4/accounts/*/workers/workers\?*) kind=workers ;;
  https://api.cloudflare.com/client/v4/zones/*/dns_records\?*) kind=dns ;;
  https://api.cloudflare.com/client/v4/accounts/*/storage/kv/namespaces\?*) kind=kv ;;
  *) exit 7 ;;
esac
[ -f "$STUB_DIR/$kind.$page" ] || exit 7
cat "$STUB_DIR/$kind.$page"
STUB
chmod +x "$TMP/bin/curl"
export STUB_DIR="$TMP/stub"

# answer KIND PAGE STATUS BODY
answer() { printf '%s\n%s' "$4" "$3" >"$STUB_DIR/$1.$2"; }
page_of() { # page_of TOTAL RESULT_JSON
  printf '{"success":true,"result":%s,"result_info":{"total_count":%s}}' "$2" "$1"
}
stub_reset() {
  base
  rm -rf "$STUB_DIR" "$TMP/live.json"
  mkdir "$STUB_DIR"
}
run_r0b() {
  out=$(PATH="$TMP/bin" CLOUDFLARE_API_TOKEN=${TOKEN-fake_token} "$TMP/bin/bash" "$GATE" r0b "$TMP/inv.json" "$TMP/live.json" 2>&1)
  code=$?
}
r0b_fails() { # r0b_fails LABEL TEXT
  echo '{"stale":true}' >"$TMP/live.json"
  run_r0b
  if [ "$code" -eq 1 ] && [[ $out == *"$2"* ]] && [ ! -e "$TMP/live.json" ]; then
    good
  else
    not_ok "$1: want failure with '$2' and no listing (exit $code)"
  fi
}
TWO="[{\"id\":\"$API\",\"name\":\"spectral-api\",\"extra\":1}]"
ONE="[{\"id\":\"$VIEW\",\"name\":\"spectral-view\"}]"

stub_reset
answer workers 1 200 "$(page_of 2 "$TWO")"
answer workers 2 200 "$(page_of 2 "$ONE")"
run_r0b
if [ "$code" -eq 0 ] && [ "$(jq -c '[.workers[].name]' "$TMP/live.json")" = '["spectral-api","spectral-view"]' ]; then
  good
else
  not_ok "R0b: lists every page"
fi
if grep -q 'fake_token' "$STUB_DIR/args" || ! grep -q 'Bearer fake_token' "$STUB_DIR/stdin"; then
  not_ok "R0b: the token goes to curl on stdin only"
else
  good
fi

stub_reset
answer workers 1 403 '{"success":false,"errors":[{"code":10000}]}'
r0b_fails "F33 listing returns 403" "[r0b] cannot list the account's Workers"
rm -f "$TMP/listing.json"
refused "F33 no listing, so the gate rejects" "[r0b] there is no live listing"
stub_reset
r0b_fails "F33 no answer" "[r0b] cannot list"
stub_reset
answer workers 1 200 '{"success":false,"result":[],"result_info":{"total_count":0}}'
r0b_fails "R0b success false" "[r0b] cannot list"
stub_reset
answer workers 1 200 "{\"success\":true,\"result\":$TWO}"
r0b_fails "R0b no total_count" "[r0b] cannot list"
stub_reset
answer workers 1 200 "$(page_of 5 "$TWO")"
answer workers 2 200 "$(page_of 5 '[]')"
r0b_fails "R0b short list" "incomplete list"
stub_reset
answer workers 1 200 '<html>'
r0b_fails "R0b not JSON" "unexpected answer"
stub_reset
answer workers 1 200 "$(page_of 1 "$TWO")"
edit "$TMP/inv.json" '."cloudflare_dns_record.dmarc" = {pending: true, identity: {zone_id: $zone, name: "_dmarc.speck.page", type: "TXT"}}'
answer dns 1 403 '{"success":false}'
r0b_fails "F33 DNS listing returns 403" "[r0b] cannot list DNS records"
answer dns 1 200 "$(page_of 1 '[{"id":"r1","name":"_dmarc.speck.page","type":"TXT","content":"secret-value"}]')"
run_r0b
if [ "$code" -eq 0 ] && [ "$(jq -c --arg z "$ZONE" '.dns[$z]' "$TMP/live.json")" = '[{"name":"_dmarc.speck.page","type":"TXT"}]' ]; then
  good
else
  not_ok "R0b: lists DNS names and types of the inventory zones"
fi
# Pages that overlap reach total_count without showing every object.
BOTH="[{\"id\":\"$API\",\"name\":\"spectral-api\"},{\"id\":\"$VIEW\",\"name\":\"spectral-view\"}]"
stub_reset
answer workers 1 200 "$(page_of 4 "$BOTH")"
answer workers 2 200 "$(page_of 4 "$BOTH")"
r0b_fails "R0b the same page twice" "repeated or missing ids"
stub_reset
answer workers 1 200 "$(page_of 3 "$BOTH")"
answer workers 2 200 "$(page_of 3 "$ONE")"
r0b_fails "R0b pages that overlap by one" "repeated or missing ids"
stub_reset
answer workers 1 200 "$(page_of 3 "$TWO")"
answer workers 2 200 "$(page_of 2 "$ONE")"
r0b_fails "R0b total_count changes between pages" "total_count changed"
stub_reset
answer workers 1 200 "$(page_of 1 '[{"name":"spectral-api"}]')"
r0b_fails "R0b a Worker without an id" "repeated or missing ids"
stub_reset
TOKEN='' r0b_fails "R0b without a token" "CLOUDFLARE_API_TOKEN is not set"
TOKEN=$'x"\nurl = "https://example.invalid' r0b_fails "R0b token that could inject curl options" "CLOUDFLARE_API_TOKEN is not set"

changing
edit "$TMP/listing.json" '.workers |= map(select(.name != "spectral-view"))'
refused "a listing that cannot see a known Worker" "[r0b] the listing lacks the existing Worker spectral-view"
changing
echo '{}' >"$TMP/listing.json"
refused "an empty listing object" "not an R0b listing"

# --- the listing as a class: every field the collision check reads ---
# Each field is made missing, null, of a wrong type, empty and blank, and rows are
# made into other shapes. Every variant must be refused by R0b (when the field
# comes from the API) and by the gate; the unchanged data must pass both.

# JQ_VARIANTS: for the value at path $p, prints "LABEL<TAB>FILTER" lines.
variants() { # variants NAME PATH
  local name=$1 path=$2
  printf '%s missing\tdel(%s)\n' "$name" "$path"
  printf '%s null\t%s = null\n' "$name" "$path"
  printf '%s number\t%s = 7\n' "$name" "$path"
  printf '%s boolean\t%s = true\n' "$name" "$path"
  printf '%s array\t%s = ["x"]\n' "$name" "$path"
  printf '%s object\t%s = {"x": "y"}\n' "$name" "$path"
  printf '%s empty string\t%s = ""\n' "$name" "$path"
  printf '%s blank\t%s = " "\n' "$name" "$path"
}

# A change-mode run with a pending Worker and a pending DNS record, both free.
pending_both() {
  changing
  pending_record
  add_pending cloudflare_worker.new '{account_id: $acct, name: "spectral-new"}' '{account_id: $acct, name: "spectral-new"}'
  edit "$TMP/listing.json" '.domains = [{hostname: "other.example"}]'
}
pending_both
accepted "class control: the unchanged listing" change
cp "$TMP/listing.json" "$TMP/listing.good"

# gate_refuses LABEL FILTER: the listing changed by FILTER is refused.
gate_refuses() {
  cp "$TMP/listing.good" "$TMP/listing.json"
  edit "$TMP/listing.json" "$2"
  refused "gate listing: $1" "[listing] not an R0b listing"
}
{
  variants account_id .account_id
  variants workers .workers
  variants "worker id" '.workers[0].id'
  variants "worker name" '.workers[2].name'
  variants dns .dns
  variants "dns zone" '.dns[$zone]'
  variants "record name" '.dns[$zone][0].name'
  variants "record type" '.dns[$zone][0].type'
  variants domains .domains
  variants "domain hostname" '.domains[0].hostname'
} >"$TMP/variants"
count=0
while IFS=$'\t' read -r label filter; do
  # Two are not faults of shape: a zone that was not listed is for rule 6, and
  # a listing without Custom Domains is what R0b writes.
  case $label in
    "dns zone missing")
      cp "$TMP/listing.good" "$TMP/listing.json"
      edit "$TMP/listing.json" "$filter"
      refused "gate listing: $label" "[rule6] the zone was not listed"
      ;;
    "domains missing")
      cp "$TMP/listing.good" "$TMP/listing.json"
      edit "$TMP/listing.json" "$filter"
      accepted "gate listing: $label (not needed without a pending domain)" change
      ;;
    *) gate_refuses "$label" "$filter" ;;
  esac
  count=$((count + 1))
done <"$TMP/variants"
if [ "$count" -eq 80 ]; then good; else not_ok "listing variants generated: $count"; fi
for filter in '.extra = 1' '.workers[0].extra = 1' '.dns[$zone][0].content = "x"' '.domains[0].zone = "x"' \
  '.workers[0] = "spectral-api"' '.dns[$zone][0] = []' '.domains[0] = null' '.workers = []' \
  '.workers += [.workers[0]]' '.dns["not-a-zone"] = []' '.account_id = $foreign' \
  '.dns[$zone][0].name = "www"' '.dns[$zone][0].name = "@"' '.dns[$zone][0].name = "example.com"' \
  '.dns[$zone][0].type = "txt"' '.workers[2].name = "two words"'; do
  gate_refuses "$filter" "$filter"
done

# The same faults in the API's answers: R0b publishes nothing, so the gate has
# no listing either.
api_answers() { # api_answers WORKERS_FILTER DNS_FILTER
  local workers records
  stub_reset
  edit "$TMP/inv.json" '."cloudflare_dns_record.dmarc" = {pending: true, identity: {zone_id: $zone, name: "_dmarc.speck.page", type: "TXT"}}'
  workers=$(jq -cn --arg api "$API" --arg view "$VIEW" --arg f "$FOREIGN" '
    [{id: $api, name: "spectral-api"}, {id: $view, name: "spectral-view"}, {id: $f, name: "unrelated-worker-a"}]
    | {success: true, result: ., result_info: {total_count: length}}' | jq -c "$1")
  records=$(jq -cn '[{id: "r1", name: "www.speck.page", type: "TXT"}, {id: "r0", name: "speck.page", type: "AAAA"}]
    | {success: true, result: ., result_info: {total_count: length}}' | jq -c "$2")
  answer workers 1 200 "$workers"
  answer dns 1 200 "$records"
}
api_answers . .
run_r0b
if [ "$code" -eq 0 ] && [ -f "$TMP/live.json" ]; then good; else not_ok "class control: R0b accepts the unchanged answers"; fi
# r0b_refuses LABEL WORKERS_FILTER DNS_FILTER
r0b_refuses() {
  api_answers "$2" "$3"
  echo '{"stale":true}' >"$TMP/live.json"
  run_r0b
  if [ "$code" -eq 1 ] && [[ $out == *"infra-gate: REJECT:"* ]] && [ ! -e "$TMP/live.json" ]; then
    good
  else
    not_ok "R0b $1: want a rejection and no listing (exit $code)"
  fi
}
count=0
for field in 'worker id|.result[2].id|w' 'worker name|.result[2].name|w' 'record id|.result[0].id|d' \
  'record name|.result[0].name|d' 'record type|.result[0].type|d'; do
  IFS='|' read -r name path kind <<<"$field"
  while IFS=$'\t' read -r label filter; do
    if [ "$kind" = w ]; then r0b_refuses "$label" "$filter" .; else r0b_refuses "$label" . "$filter"; fi
    count=$((count + 1))
  done < <(variants "$name" "$path")
done
for field in success .success result .result result_info .result_info total_count .result_info.total_count; do
  [[ $field == .* ]] || { name=$field && continue; }
  while IFS=$'\t' read -r label filter; do
    # true is the one right value of success.
    [ "$label" != "success boolean" ] || filter='.success = false'
    r0b_refuses "Workers $label" "$filter" .
    r0b_refuses "DNS $label" . "$filter"
    count=$((count + 2))
  done < <(variants "$name" "$field")
done
if [ "$count" -eq 104 ]; then good; else not_ok "API variants generated: $count"; fi
for filter in '.result[2] = "x"' '.result[2] = null' '.result[2] = []'; do
  r0b_refuses "Workers row $filter" "$filter" .
done
for filter in '.result[0] = "x"' '.result[0].name = "www"' '.result[0].type = "txt"' '.result = {}'; do
  r0b_refuses "DNS row $filter" . "$filter"
done
rm -f "$TMP/live.json"
pending_both
rm -f "$TMP/listing.json"
refused "a rejected R0b leaves the gate without a listing" "[r0b] there is no live listing"

# A valid listing with a collision gets through R0b and is stopped by rule 6.
# collides LABEL WORKERS_FILTER DNS_FILTER MESSAGE
collides() {
  api_answers "$2" "$3"
  run_r0b
  if [ "$code" -ne 0 ]; then
    not_ok "$1: R0b should accept a well-formed answer"
    return
  fi
  cp "$TMP/live.json" "$TMP/r0b.json"
  pending_both
  cp "$TMP/r0b.json" "$TMP/listing.json"
  refused "$1" "$4"
}
collides "collision control: Worker name" '.result[2].name = "spectral-new"' . "[rule6] a Worker with this name"
collides "collision control: Worker name in another case" '.result[2].name = "Spectral-New"' . "[rule6] a Worker with this name"
collides "collision control: DNS record" . '.result[0].name = "_dmarc.speck.page"' "[rule6] a DNS record"
collides "collision control: DNS name in another form" . '.result[0].name = "_DMARC.speck.page."' "[rule6] a DNS record"

# --- round 2's twelve variants, as reported: one malformed row beside good ones ---
count=0
for case in 'workers|name' 'dns|name' 'dns|type'; do
  IFS='|' read -r kind field <<<"$case"
  for shape in "del(.$field)" ".$field = null" ".$field = \"\"" ".$field = 1"; do
    if [ "$kind" = workers ]; then
      row=$(jq -cn --arg id "$FOREIGN" '{id: $id, name: "spectral-new"}' | jq -c "$shape")
    else
      row=$(jq -cn '{id: "r1", name: "_dmarc.speck.page", type: "TXT"}' | jq -c "$shape")
    fi
    # R0b publishes nothing.
    stub_reset
    if [ "$kind" = workers ]; then
      answer workers 1 200 "$(page_of 3 "$(jq -cn --argjson both "$BOTH" --argjson row "$row" '$both + [$row]')")"
    else
      edit "$TMP/inv.json" '."cloudflare_dns_record.dmarc" = {pending: true, identity: {zone_id: $zone, name: "_dmarc.speck.page", type: "TXT"}}'
      answer workers 1 200 "$(page_of 2 "$BOTH")"
      answer dns 1 200 "$(page_of 1 "[$row]")"
    fi
    r0b_fails "round 2: $kind $shape" "[listing] not an R0b listing"
    # Nor does the gate accept what R0b used to publish for it.
    pending_both
    if [ "$kind" = workers ]; then
      edit "$TMP/listing.json" ".workers += [$(jq -c '{id, name}' <<<"$row")]"
    else
      edit "$TMP/listing.json" ".dns[\$zone] = [$(jq -c '{name, type}' <<<"$row")]"
    fi
    refused "round 2 gate: $kind $shape" "[listing] not an R0b listing"
    count=$((count + 1))
  done
done
if [ "$count" -eq 12 ]; then good; else not_ok "round 2 variants: $count"; fi

# --- characters that case-insensitive matching folds towards ASCII ---
# Rule 6 compares with ascii_downcase, so a name holding one would never
# collide. The fixtures write them as jq escapes.
# the two reported by the round 3 review
for case in 'worker|.result[2].name = "\u017fpectral-new"|.workers[2].name = "\u017fpectral-new"' \
  'dns|.result[0].name = "_dmarc.spec\u212a.page"|.dns[$zone][0].name = "_dmarc.spec\u212a.page"'; do
  IFS='|' read -r kind api listed <<<"$case"
  if [ "$kind" = worker ]; then r0b_refuses "round 3: $api" "$api" .; else r0b_refuses "round 3: $api" . "$api"; fi
  pending_both
  edit "$TMP/listing.json" "$listed"
  refused "round 3 gate: $listed" "[listing] not an R0b listing"
done
# long s, Kelvin sign, dotless i, dotted capital I, angstrom sign: in every
# string field the schema checks, at R0b (fields from the API) and at the gate.
count=0
for u in '\u017f' '\u212a' '\u0131' '\u0130' '\u212b'; do
  for name in "${u}pectral-new" "spectral-ne${u}" "${u}"; do
    r0b_refuses "Worker name $name" ".result[2].name = \"$name\"" .
    gate_refuses "Worker name $name" ".workers[2].name = \"$name\""
    count=$((count + 1))
  done
  for name in "_dmarc.${u}peck.page" "_dmarc.spec${u}.page" "_dmar${u}.speck.page" "${u}.speck.page" "_dmarc.speck.page${u}"; do
    r0b_refuses "record name $name" . ".result[0].name = \"$name\""
    gate_refuses "record name $name" ".dns[\$zone][0].name = \"$name\""
    count=$((count + 1))
  done
  r0b_refuses "Worker id $u" ".result[2].id = \"x$u\"" .
  r0b_refuses "record id $u" . ".result[0].id = \"x$u\""
  r0b_refuses "record type $u" . ".result[0].type = \"TX$u\""
  gate_refuses "Worker id $u" ".workers[2].id = \"x$u\""
  gate_refuses "record type $u" ".dns[\$zone][0].type = \"TX$u\""
  gate_refuses "hostname $u" ".domains[0].hostname = \"spec$u.page\""
  gate_refuses "zone id $u" ".dns[\"0000000000000000000000000000000$u\"] = []"
  gate_refuses "account id $u" ".account_id += \"$u\""
done
if [ "$count" -eq 40 ]; then good; else not_ok "Unicode name variants: $count"; fi
gate_refuses "an upper-case zone id" '.dns["0000000000000000000000000000ABCD"] = []'
# ASCII mixed case is a real name, and still collides.
collides "mixed case Worker name" '.result[2].name = "SpEcTrAl-NeW"' . "[rule6] a Worker with this name"
collides "upper case DNS name" . '.result[0].name = "_DMARC.SPECK.PAGE"' "[rule6] a DNS record"
collides "mixed case DNS name with the root dot" . '.result[0].name = "_DmArC.SpEcK.PaGe."' "[rule6] a DNS record"
pending_domain
edit "$TMP/listing.json" '.domains = [{hostname: "SpEcK.PaGe."}]'
refused "mixed case Custom Domain hostname" "[rule6] the hostname is already attached"

# --- mode comes from the state ---
base
echo '{"format_version":"1.0","values":{"root_module":{}}}' >"$TMP/state.json"
accepted "an empty state gives adopt mode" adopt
base
changing
accepted "a state with resources gives change mode" change
for state in '' '{}' '{"version":4,"resources":[]}' '{"format_version":"1.0","resources":[]}' \
  '{"format_version":"2.0"}' '{"format_version":"1.0"}{"format_version":"1.0"}' \
  '{"format_version":"1.0","values":{"root_module":{"child_modules":[]}}}' '{"format_version":"1.0","values":{}}'; do
  base
  printf '%s' "$state" >"$TMP/state.json"
  refused "unreadable state: ${state:-empty file}" "REJECT"
done
base
rm "$TMP/state.json"
refused "missing state file" "cannot read"
changing
edit "$TMP/state.json" '.values.root_module.resources += [{address: "cloudflare_worker.other", mode: "managed", values: {id: $foreign}}]'
refused "a foreign resource already in state" '[state] "cloudflare_worker.other"'
changing
edit "$TMP/state.json" '.values.root_module.resources[0].values.id = $foreign'
refused "an inventory address holding a foreign id in state" "[state] \"$A\""

# --- other plan shapes ---
changing
edit "$TMP/plan.json" '.resource_changes = []'
refused "an empty plan" "[plan] $A is in the inventory but not in the plan"
base
edit "$TMP/plan.json" 'del(.resource_changes[1])'
refused "a plan that omits one Worker" "[plan] cloudflare_worker.view is in the inventory but not in the plan"
for filter in 'del(.resource_changes)' '.resource_changes = {}' '.format_version = "2.0"' 'del(.format_version)' \
  '.resource_changes[0].change = null' '.resource_changes[0].change.actions = "no-op"' \
  '.prior_state = {values: {root_module: {child_modules: []}}}'; do
  changing
  edit "$TMP/plan.json" "$filter"
  refused "malformed plan: $filter" "REJECT"
done
changing
edit "$TMP/plan.json" '.errored = true'
refused "an errored plan" "marked errored"
changing
edit "$TMP/plan.json" '.deferred_changes = [{reason: "x"}]'
refused "deferred changes" "deferred changes"
changing
edit "$TMP/plan.json" '.resource_changes += [.resource_changes[0]]'
refused "an address twice" "appears more than once"
for filter in '.deposed = "abc"' '.index = 0' '.module_address = "module.x"' '.name = "other"' '.type = "cloudflare_r2_bucket"'; do
  changing
  one "$filter"
  refused "odd resource shape $filter" "$R [rule2]"
done
changing
one '.mode = "data"'
refused "a data source" "$R [rule2] mode"
base
one '.change.importing = {}'
refused "an empty importing object" "$R [rule3]"
changing
one '.change.importing = null'
refused "importing: null" "$R [rule3]"
changing
one '.change.after_unknown = true'
refused "everything unknown" "$R [rule5] after.name is unknown"
changing
one '.change.importing = {id: "\($acct)/\($api)"} | .change.actions = ["update"] | .change.after.logpush = true'
refused "an import that also updates, in change mode" "$R [rule3] an import must be a no-op"
changing
printf '{}{}' >"$TMP/plan.json"
refused "two JSON documents" "not exactly one JSON object"

# --- the inventory schema ---
schema_case() { # schema_case LABEL FILTER TEXT
  base
  edit "$TMP/inv.json" "$2"
  out=$("$BASH" "$GATE" schema "$TMP/inv.json" 2>&1)
  code=$?
  if [ "$code" -eq 1 ] && [[ $out == *"$3"* ]]; then good; else not_ok "$1 (exit $code)"; fi
}
V='."cloudflare_worker.api"'
schema_case "pending and state_id" "$V.pending = true" "never both"
schema_case "neither pending nor ids" "del($V.import_id, $V.state_id)" "never neither"
schema_case "an extra key" "$V.note = 1" "never both"
schema_case "empty inventory" '{}' "non-empty object"
schema_case "placeholder id" "$V.state_id = \"PLACEHOLDER\"" "state_id is not an id"
schema_case "import_id for sst-state" "$V.import_id = \"\(\$acct)/sst-state\"" "import_id must be"
schema_case "state_id sst-state" "$V.state_id = \"sst-state\" | $V.import_id = \"\(\$acct)/sst-state\"" "state_id is not an id"
for target in sst-state $UNRELATED; do
  schema_case "unrelated Worker $target" "$V.identity.name = \"$target\"" "lacks the spectral- prefix"
done
schema_case "two accounts" "$V.identity.account_id = \$foreign | $V.import_id = \"\(\$foreign)/\(\$api)\"" "more than one account"
schema_case "one id twice" '."cloudflare_worker.view" |= (.state_id = $api | .import_id = "\($acct)/\($api)")' "share a state_id"
schema_case "one identity twice" '."cloudflare_worker.view".identity.name = "spectral-api"' "share an identity"
schema_case "a bucket" '."cloudflare_r2_bucket.state" = ."cloudflare_worker.api"' "unknown address or resource type"
schema_case "a lower-case record type" '."cloudflare_dns_record.x" = {pending: true, identity: {zone_id: $zone, name: "speck.page", type: "txt"}}' "upper-case record type"
schema_case "a record outside speck.page" '."cloudflare_dns_record.x" = {pending: true, identity: {zone_id: $zone, name: "example.com", type: "TXT"}}' "not in speck.page"
schema_case "missing identity attribute" "del($V.identity.account_id)" "identity must have exactly"

# --- the approved list: an inventory and config that agree are not enough ---
V='."cloudflare_worker.api"'
schema_case "unapproved Worker id" "$V |= (.state_id = \$foreign | .import_id = \"\(\$acct)/\(\$foreign)\")" \
  "[approved] cloudflare_worker.api: import_id is not on the approved list"
schema_case "approved ids under swapped addresses" \
  '{"cloudflare_worker.api": ."cloudflare_worker.view", "cloudflare_worker.view": ."cloudflare_worker.api"}' \
  "not on the approved list"
schema_case "an unapproved account" '.[] |= (.identity.account_id = $foreign | .import_id = "\($foreign)/\(.state_id)")' \
  "account_id is not the approved account"
schema_case "a pending Worker in another account" \
  '{"cloudflare_worker.new": {pending: true, identity: {account_id: $foreign, name: "spectral-new"}}}' \
  "account_id is not the approved account"
schema_case "an unapproved zone" \
  '."cloudflare_dns_record.x" = {pending: true, identity: {zone_id: $foreign, name: "speck.page", type: "TXT"}}' \
  "zone_id is not an approved zone"
# matched but unapproved: inventory and import block agree on another Worker
config
edit "$TMP/inv.json" '."cloudflare_worker.api" |= (.state_id = $foreign | .import_id = "\($acct)/\($foreign)")'
set_id "$ACCT/$API" "$ACCT/$FOREIGN"
r0a_case "R0a matched but unapproved import" "[approved] cloudflare_worker.api"
stub_reset
edit "$TMP/inv.json" '.[] |= (.identity.account_id = $foreign | .import_id = "\($foreign)/\(.state_id)")'
r0b_fails "R0b never lists an unapproved account" "[approved]"
if [ ! -e "$STUB_DIR/args" ]; then good; else not_ok "R0b sent a request for an unapproved account"; fi

# --- T-0023: the three speck.page records ---

# What each record must be in a plan; JSON, with $zone.
SPF='{zone_id: $zone, name: "speck.page", type: "TXT", content: "\"v=spf1 -all\"", priority: null, ttl: 1, proxied: false, data: null}'
NULL_MX='{zone_id: $zone, name: "speck.page", type: "MX", content: ".", priority: 0, ttl: 1, proxied: false, data: null}'
DMARC='{zone_id: $zone, name: "_dmarc.speck.page", type: "TXT", content: "\"v=DMARC1; p=reject\"", priority: null, ttl: 1, proxied: false, data: null}'
RECORDS=(dmarc null_mx spf)
D=cloudflare_dns_record
values_of() { case $1 in spf) echo "$SPF" ;; null_mx) echo "$NULL_MX" ;; dmarc) echo "$DMARC" ;; esac; }
id_of() { case $1 in spf) echo "$REC" ;; null_mx) echo "$REC_MX" ;; dmarc) echo "$REC_DMARC" ;; esac; }
identity_of() { echo "($(values_of "$1") | {zone_id, name, type})"; }

# The zone as it really is: only the Custom Domain's AAAA.
apex_only() { edit "$TMP/listing.json" '.dns[$zone] = [{name: "speck.page", type: "AAAA"}]'; }
pending_one() { add_pending "$D.$1" "$(identity_of "$1")" "$(values_of "$1")"; }
three() {
  changing
  apex_only
  local r
  for r in "${RECORDS[@]}"; do pending_one "$r"; done
}
# recorded LABEL...: those records as they are after the follow-up (or an
# apply plus the follow-up): ids in the inventory, in state, planned no-op.
recorded() {
  local r
  for r in "$@"; do
    add_resource "$D.$r" "{import_id: \"\(\$zone)/$(id_of "$r")\", state_id: \"$(id_of "$r")\", identity: $(identity_of "$r")}" \
      "($(values_of "$r") + {id: \"$(id_of "$r")\"})"
  done
}

three
accepted "T-0023 three creates with both Workers no-op" change
if [ "$(grep -c '^| cloudflare_dns_record\..* | \["create"\] | no | .* | ok |$' <<<"$out")" = 3 ] &&
  [ "$(grep -c '^| cloudflare_worker\..* | \["no-op"\] | no | .* | ok |$' <<<"$out")" = 2 ] &&
  [ "$(grep -c '^| cloudflare_' <<<"$out")" = 5 ] && [[ $out != *spf1* ]]; then
  good
else
  not_ok "T-0023 summary: exactly three creates, two no-ops, no values"
fi

for r in "${RECORDS[@]}"; do
  X="REJECT $D.$r:"
  # another zone: in the plan only, and agreed between inventory and plan
  three
  change_at "$D.$r" '.change.after.zone_id = $foreign'
  refused "$r: planned in another zone" "$X [rule5] after.zone_id differs"
  edit "$TMP/inv.json" ".[\"$D.$r\"].identity.zone_id = \$foreign"
  refused "$r: inventory and plan in another zone" "[approved] $D.$r: zone_id is not an approved zone"
  # another name or type
  for change in 'name|"www.speck.page"' 'name|"mail.speck.page"' 'type|"AAAA"' 'type|"CNAME"'; do
    IFS='|' read -r key value <<<"$change"
    three
    change_at "$D.$r" ".change.after.$key = $value"
    refused "$r: planned with $key $value" "$X [rule5] after.$key differs"
    edit "$TMP/inv.json" ".[\"$D.$r\"].identity.$key = $value"
    refused "$r: inventory and plan with $key $value" "[approved] $D.$r: not one of the approved DNS records"
  done
  # another value: on create, and as an update of the recorded record
  for change in 'content|"\"v=spf1 +all\""' 'content|"v=spf1 -all"' 'content|"\"v=DMARC1; p=none\""' \
    'content|"\"v=DMARC1; p=reject; rua=mailto:a@example.com\""' 'content|"mail.example.com"' 'content|null' \
    'priority|10' 'priority|1' 'ttl|300' 'proxied|true' 'data|{"target": "mail.example.com"}'; do
    IFS='|' read -r key value <<<"$change"
    three
    change_at "$D.$r" ".change.after.$key = $value"
    refused "$r: create with $key $value" "$X [record] after.$key is not the approved value"
    changing
    apex_only
    recorded "${RECORDS[@]}"
    change_at "$D.$r" ".change.actions = [\"update\"] | .change.after.$key = $value"
    refused "$r: update to $key $value" "$X [record] after.$key is not the approved value"
  done
  for key in content data priority ttl proxied; do
    three
    change_at "$D.$r" ".change.after_unknown.$key = true"
    refused "$r: $key unknown" "$X [record] after.$key is not the approved value"
  done
  # collisions in the live listing, and only at this record's name
  row=$(case $r in spf) echo '"speck.page", type: "TXT"' ;; null_mx) echo '"speck.page", type: "MX"' ;;
    dmarc) echo '"_dmarc.speck.page", type: "TXT"' ;; esac)
  three
  edit "$TMP/listing.json" ".dns[\$zone] += [{name: $row}]"
  refused "$r: already in the zone" "$X [rule6] a DNS record with this name and type already exists"
  if [ "$(grep -c '\[rule6\]' <<<"$out")" = 1 ]; then good; else not_ok "$r: only its own record collides"; fi
  name=$(case $r in dmarc) echo _dmarc.speck.page ;; *) echo speck.page ;; esac)
  for type in CNAME NS; do
    for listed in "$name" "${name^^}."; do
      three
      edit "$TMP/listing.json" ".dns[\$zone] += [{name: \"$listed\", type: \"$type\"}]"
      refused "$r: a $type at $listed" "$X [rule6] a CNAME or NS record already holds this name"
    done
  done
  three
  edit "$TMP/listing.json" '.dns = {}'
  refused "$r: zone not listed" "$X [rule6] the zone was not listed"
  # the value is checked even when nothing is to be done
  changing
  apex_only
  recorded "${RECORDS[@]}"
  change_at "$D.$r" '.change.before.content = "x" | .change.after.content = "x"'
  refused "$r: no-op with another content" "$X [record] after.content is not the approved value"
done

# a CNAME or NS elsewhere in the zone is no collision
three
edit "$TMP/listing.json" '.dns[$zone] += [{name: "www.speck.page", type: "CNAME"}, {name: "sub.speck.page", type: "NS"},
  {name: "x._dmarc.speck.page", type: "CNAME"}]'
accepted "CNAME and NS at other names" change

# one root dot is a spelling of the name; more are not a name
for name in 'speck.page..' '_dmarc.speck.page..' 'speck.page...'; do
  three
  edit "$TMP/listing.json" ".dns[\$zone] += [{name: \"$name\", type: \"TXT\"}]"
  refused "a listed name $name" "[listing] not an R0b listing"
  r0b_refuses "DNS name $name" . ".result[0].name = \"$name\""
done

# the Custom Domain's AAAA must be seen, or an absent record proves nothing
LACKS="[r0b] the DNS listing lacks the AAAA record at speck.page"
for rows in '[]' '[{name: "www.speck.page", type: "AAAA"}]' '[{name: "speck.page", type: "A"}]' \
  '[{name: "www.speck.page", type: "CNAME"}]'; do
  three
  edit "$TMP/listing.json" ".dns[\$zone] = $rows"
  refused "creates with a DNS listing of $rows" "$LACKS"
  changing
  apex_only
  recorded "${RECORDS[@]}"
  edit "$TMP/listing.json" ".dns[\$zone] = $rows"
  refused "no-ops with a DNS listing of $rows" "$LACKS"
done
changing
apex_only
recorded "${RECORDS[@]}"
edit "$TMP/listing.json" '.dns = {}'
refused "no-ops with the zone missing from the listing" "$LACKS"
three
edit "$TMP/listing.json" '.dns[$zone] = [{name: "SPECK.page.", type: "AAAA"}]'
accepted "the AAAA in another spelling" change

# a fourth record, even with an approved value
three
add_pending "$D.second_spf" "($(identity_of spf) | .name = \"www.speck.page\")" "($SPF | .name = \"www.speck.page\")"
refused "a fourth record in inventory and plan" "[approved] $D.second_spf: not one of the approved DNS records"
three
edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"$D.www\"; null; [\"create\"]) | .change.after = ($SPF | .name = \"www.speck.page\")]"
refused "a fourth record in the plan only" "REJECT $D.www: [rule2] address is not in the inventory"

# the Custom Domain's AAAA: never created, adopted, changed, replaced or deleted
AAAA='{zone_id: $zone, name: "speck.page", type: "AAAA", content: "100::", priority: null, ttl: 1, proxied: true, data: null}'
three
add_pending "$D.apex" '{zone_id: $zone, name: "speck.page", type: "AAAA"}' "$AAAA"
refused "an AAAA at the apex" "[approved] $D.apex: not one of the approved DNS records"
three
edit "$TMP/inv.json" ".[\"$D.spf\"].identity.type = \"AAAA\""
change_at "$D.spf" ".change.after = $AAAA"
refused "an AAAA under the SPF address" "[approved] $D.spf: not one of the approved DNS records"
for action in no-op update delete; do
  three
  edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"$D.apex\"; ($AAAA + {id: \$foreign}); [\"$action\"])]"
  refused "$action of the AAAA outside the inventory" "REJECT $D.apex: [rule2] address is not in the inventory"
done
# an approved import id that turned out to be the AAAA's: a replacement or update
changing
apex_only
recorded "${RECORDS[@]}"
change_at "$D.spf" ".change.actions = [\"delete\",\"create\"] | .change.before = ($AAAA + {id: \"$REC\"})"
refused "a record that would replace the AAAA" "REJECT $D.spf: [rule1] actions"
if [[ $out == *"REJECT $D.spf: [rule5] before.type differs"* ]]; then good; else not_ok "replacing the AAAA: before.type"; fi
refused "a replacement override does not lift it" "REJECT $D.spf: [rule5] before.type differs" "--allow-replace=$D.spf:x"
change_at "$D.spf" '.change.actions = ["update"] | .change.importing = {id: "\($zone)/\($rec)"}'
refused "an import of the AAAA that would rewrite it" "REJECT $D.spf: [rule3] an import must be a no-op"

# --- after the first apply (see infra/MANUAL.md) ---
# applied LABEL...: in state, but the inventory still says pending.
applied() {
  local r
  three
  for r in "$@"; do
    change_at "$D.$r" ".change.actions = [\"no-op\"] | .change.after.id = \"$(id_of "$r")\" | .change.before = .change.after | .change.after_unknown = {}"
    edit "$TMP/state.json" "$JQ_WORKER .values.root_module.resources += [{address: \"$D.$r\", mode: \"managed\", values: ($(values_of "$r") + {id: \"$(id_of "$r")\"})}]"
  done
}
applied "${RECORDS[@]}"
refused "after the apply, before the follow-up" "[state] \"$D.spf\" in state does not match"
applied spf
refused "after a partial apply" "[state] \"$D.spf\" in state does not match"
changing
apex_only
edit "$TMP/listing.json" '.dns[$zone] += [{name: "speck.page", type: "TXT"}, {name: "speck.page", type: "MX"}, {name: "_dmarc.speck.page", type: "TXT"}]'
recorded "${RECORDS[@]}"
accepted "after the follow-up: all no-op" change
# partial apply, recovered: the created one is recorded, the others are created
changing
apex_only
edit "$TMP/listing.json" '.dns[$zone] += [{name: "speck.page", type: "TXT"}]'
recorded spf
pending_one dmarc
pending_one null_mx
accepted "partial apply recovered: one no-op, two creates" change
# created at Cloudflare but missing from state: collision, then import
three
edit "$TMP/listing.json" '.dns[$zone] += [{name: "speck.page", type: "TXT"}]'
refused "created but not in state" "REJECT $D.spf: [rule6] a DNS record with this name and type already exists"
changing
apex_only
edit "$TMP/listing.json" '.dns[$zone] += [{name: "speck.page", type: "TXT"}]'
add_resource "$D.spf" "{import_id: \"\(\$zone)/\(\$rec)\", state_id: \$rec, identity: $(identity_of spf)}" "($SPF + {id: \$rec})"
edit "$TMP/state.json" "del(.values.root_module.resources[] | select(.address == \"$D.spf\"))"
change_at "$D.spf" '.change.importing = {id: "\($zone)/\($rec)"}'
pending_one dmarc
pending_one null_mx
accepted "created but not in state, recovered by import" change

# --- a managed record deleted in the dashboard (see infra/MANUAL.md) ---
# The stored state still holds it; the refreshed plan would create it again.
deleted() {
  changing
  apex_only
  recorded "${RECORDS[@]}"
  change_at "$D.spf" '.change.actions = ["create"] | .change.before = null | del(.change.after.id) | .change.after_unknown = {id: true}'
}
deleted
refused "a deleted record is not recreated" "REJECT $D.spf: [rule6] create for an address that is not pending"
# Making it pending again is not enough: the stored state still holds it.
edit "$TMP/inv.json" ".[\"$D.spf\"] |= {pending: true, identity}"
refused "made pending again, still in the stored state" "[state] \"$D.spf\" in state does not match"
if [[ $out == *"[rule6] the address already exists in state"* ]]; then good; else not_ok "deleted and pending: rule6"; fi
# The documented way back: recreated by hand, new id recorded, state object
# deleted, so everything is imported again.
base
apex_only
for r in "${RECORDS[@]}"; do
  edit "$TMP/inv.json" ".[\"$D.$r\"] = {import_id: \"\(\$zone)/$(id_of "$r")\", state_id: \"$(id_of "$r")\", identity: $(identity_of "$r")}"
  edit "$TMP/plan.json" "$JQ_WORKER .resource_changes += [entry(\"$D.$r\"; ($(values_of "$r") + {id: \"$(id_of "$r")\"}); [\"no-op\"])
    | .change.importing = {id: \"\(\$zone)/$(id_of "$r")\"}]"
done
accepted "recreated, recorded and the state rebuilt: five imports" adopt

# --- a listing shaped like the real one, through R0b to the gate ---
# real_zone EXTRA_ROWS: the API's answers, the zone holding the Custom Domain's
# read-only AAAA as Cloudflare lists it.
real_zone() {
  local records r
  stub_reset
  for r in "${RECORDS[@]}"; do
    edit "$TMP/inv.json" ".[\"$D.$r\"] = {pending: true, identity: $(identity_of "$r")}"
  done
  records=$(jq -cn --arg zone "$ZONE" '[{id: "0123456789abcdef0123456789abcdef", zone_id: $zone, zone_name: "speck.page",
    name: "speck.page", type: "AAAA", content: "100::", proxiable: true, proxied: true, ttl: 1, locked: false,
    settings: {}, meta: {read_only: true, origin_worker_id: "x"}, comment: null, tags: [],
    created_on: "2026-12-06T00:00:00.000000Z", modified_on: "2026-12-06T00:00:00.000000Z"}] + '"$1"'
    | {success: true, errors: [], messages: [], result: ., result_info: {page: 1, per_page: 100, count: length, total_count: length, total_pages: 1}}')
  answer workers 1 200 "$(page_of 2 "$BOTH_WORKERS")"
  answer dns 1 200 "$records"
}
BOTH_WORKERS="[{\"id\":\"$API\",\"name\":\"spectral-api\"},{\"id\":\"$VIEW\",\"name\":\"spectral-view\"}]"
real_zone '[]'
run_r0b
if [ "$code" -eq 0 ] && [ "$(jq -c --arg z "$ZONE" '.dns[$z]' "$TMP/live.json")" = '[{"name":"speck.page","type":"AAAA"}]' ]; then
  good
else
  not_ok "R0b accepts the zone with the Custom Domain's AAAA"
fi
cp "$TMP/live.json" "$TMP/r0b.json"
three
cp "$TMP/r0b.json" "$TMP/listing.json"
accepted "the real-shaped listing passes the listing schema and the three creates" change
# An empty but successful answer gets through R0b and not through the gate.
real_zone '[]'
answer dns 1 200 "$(page_of 0 '[]')"
run_r0b
cp "$TMP/live.json" "$TMP/r0b.json"
three
cp "$TMP/r0b.json" "$TMP/listing.json"
refused "an empty DNS answer" "[r0b] the DNS listing lacks the AAAA record at speck.page"
real_zone '[{id: "r2", name: "_dmarc.speck.page", type: "TXT", content: "\"v=DMARC1; p=none\""}]'
run_r0b
cp "$TMP/live.json" "$TMP/r0b.json"
three
cp "$TMP/r0b.json" "$TMP/listing.json"
refused "a DMARC record found by R0b" "REJECT $D.dmarc: [rule6] a DNS record with this name and type already exists"

# --- T-0068: the one KV namespace for OAuth (R-0011 §7) ---
KVA=cloudflare_workers_kv_namespace.oauth
KV_VALUES='{account_id: $acct, title: "spectral-oauth-prod"}'
# kv_pending: the namespace is in the configuration and not yet created.
kv_pending() {
  changing
  edit "$TMP/listing.json" '.kv_namespaces = [{id: $foreign, title: "unrelated"}]'
  add_pending "$KVA" "$KV_VALUES" "$KV_VALUES"
}
# kv_recorded: created, and its id recorded by the follow-up.
kv_recorded() {
  changing
  edit "$TMP/listing.json" '.kv_namespaces = [{id: $kv, title: "spectral-oauth-prod"}]'
  add_resource "$KVA" '{import_id: "\($acct)/\($kv)", state_id: $kv, identity: {account_id: $acct, title: "spectral-oauth-prod"}}' \
    "($KV_VALUES + {id: \$kv})"
}
kv_pending
accepted "T-0068 the one pending namespace is created" change
if [ "$(grep -c '^| cloudflare_workers_kv_namespace\.oauth | \["create"\] | no | .* | ok |$' <<<"$out")" = 1 ] &&
  [ "$(grep -c '| \["create"\] |' <<<"$out")" = 1 ] && [[ $out != *spectral-oauth-prod* ]]; then
  good
else
  not_ok "T-0068 summary: exactly one create, no values"
fi
edit "$TMP/listing.json" '.kv_namespaces = []'
accepted "T-0068 an account without other namespaces" change
edit "$TMP/listing.json" '.kv_namespaces = [{id: $foreign, title: "SPECTRAL-OAUTH-PROD"}]'
refused "T-0068 the title is already taken" "[rule6] a KV namespace with this title already exists"
edit "$TMP/listing.json" 'del(.kv_namespaces)'
refused "T-0068 namespaces were not listed" "[rule6] KV namespaces were not listed"
kv_pending
edit "$TMP/listing.json" '.account_id = $foreign'
refused "T-0068 a listing of another account" "[listing] not an R0b listing: account_id is not the approved account"
# a second namespace, in the plan only and in the inventory too
kv_pending
add_pending cloudflare_workers_kv_namespace.second '{account_id: $acct, title: "spectral-second"}' '{account_id: $acct, title: "spectral-second"}'
edit "$TMP/inv.json" 'del(."cloudflare_workers_kv_namespace.second")'
refused "T-0068 a second namespace in the plan only" "REJECT cloudflare_workers_kv_namespace.second: [rule2] address is not in the inventory"
edit "$TMP/inv.json" '."cloudflare_workers_kv_namespace.second" = {pending: true, identity: {account_id: $acct, title: "spectral-second"}}'
refused "T-0068 a second namespace in the inventory too" "[approved] cloudflare_workers_kv_namespace.second: not the approved KV namespace"
kv_pending
add_pending cloudflare_workers_kv_namespace.second "$KV_VALUES" "$KV_VALUES"
edit "$TMP/inv.json" '."cloudflare_workers_kv_namespace.second" = {pending: true, identity: {account_id: $acct, title: "spectral-oauth-prod"}}'
refused "T-0068 a second namespace with the approved title" "[schema] two entries share an identity"
kv_pending
edit "$TMP/inv.json" ".[\"$KVA\"].identity.title = \"spectral-other\""
change_at "$KVA" '.change.after.title = "spectral-other"'
refused "T-0068 the title changed in the inventory and the plan" "[approved] $KVA: not the approved KV namespace"
kv_pending
edit "$TMP/inv.json" ".[\"$KVA\"].identity.title = \"sst-state\""
schema_out=$("$BASH" "$GATE" schema "$TMP/inv.json" 2>&1)
if [[ $schema_out == *"title lacks the spectral- prefix"* ]]; then good; else not_ok "T-0068 a title without the spectral- prefix"; fi
kv_pending
change_at "$KVA" '.change.after.title = "spectral-other"'
refused "T-0068 a plan that creates another title" "[rule5] after.title differs from the inventory identity"
kv_pending
change_at "$KVA" '.change.after.account_id = $foreign'
refused "T-0068 a plan that creates it in another account" "[rule5] after.account_id differs from the inventory identity"
kv_pending
change_at "$KVA" '.change.after_unknown.title = true'
refused "T-0068 a create with an unknown title" "[rule5] after.title is unknown"
# a namespace that exists in state without its id recorded (the apply ran, the follow-up has not)
kv_pending
change_at "$KVA" '.change.actions = ["no-op"] | .change.after.id = $kv | .change.before = .change.after | .change.after_unknown = {}'
edit "$TMP/state.json" "$JQ_WORKER .values.root_module.resources += [{address: \"$KVA\", mode: \"managed\", values: ($KV_VALUES + {id: \$kv})}]"
refused "T-0068 after the apply, before the follow-up" "[state] \"$KVA\" in state does not match"
# after the follow-up
kv_recorded
accepted "T-0068 after the follow-up: no-op" change
edit "$TMP/listing.json" '.kv_namespaces = []'
refused "T-0068 a listing that cannot see the namespace" "[r0b] the listing lacks the existing KV namespace spectral-oauth-prod"
kv_recorded
edit "$TMP/inv.json" ".[\"$KVA\"] |= (.state_id = \$foreign | .import_id = \"\(\$acct)/\(\$foreign)\")"
refused "T-0068 an id nobody approved" "[approved] $KVA: import_id is not on the approved list"
kv_recorded
change_at "$KVA" '.change.actions = ["delete"] | .change.after = null'
refused "T-0068 destroying it" "REJECT $KVA: [rule1] actions"
kv_recorded
change_at "$KVA" '.change.actions = ["delete", "create"] | del(.change.after.id) | .change.after_unknown = {id: true}'
refused "T-0068 replacing it" "REJECT $KVA: [rule1] actions"
kv_recorded
change_at "$KVA" '.change.actions = ["create", "delete"] | del(.change.after.id) | .change.after_unknown = {id: true}'
refused "T-0068 replacing it, create first" "REJECT $KVA: [rule1] actions"
kv_recorded
change_at "$KVA" '.change.actions = ["update"] | .change.after.title = "spectral-renamed"'
refused "T-0068 renaming it" "REJECT $KVA: [rule5] after.title differs from the inventory identity"
kv_recorded
change_at "$KVA" '.previous_address = "cloudflare_workers_kv_namespace.old"'
refused "T-0068 moving it in the state" "REJECT $KVA: [rule2] state moves"
kv_recorded
change_at "$KVA" '.change.actions = ["create"] | .change.before = null | del(.change.after.id) | .change.after_unknown = {id: true}'
refused "T-0068 recreating it" "REJECT $KVA: [rule6] create for an address that is not pending"
# R0b lists namespaces only when the inventory has one
stub_reset
edit "$TMP/inv.json" ".[\"$KVA\"] = {pending: true, identity: $KV_VALUES}"
answer workers 1 200 "$(page_of 2 "$BOTH_WORKERS")"
r0b_fails "T-0068 R0b cannot list namespaces" "[r0b] cannot list the account's KV namespaces"
answer kv 1 403 '{"success":false}'
r0b_fails "T-0068 R0b is refused the namespaces" "[r0b] cannot list the account's KV namespaces"
answer kv 1 200 "$(page_of 1 '[{"id":"abc","title":"has space and Ünïcode","supports_url_encoding":true}]')"
run_r0b
if [ "$code" -eq 0 ] && [ "$(jq -c '.kv_namespaces' "$TMP/live.json")" = '[{"id":"abc","title":"has space and Ünïcode"}]' ]; then
  good
else
  not_ok "T-0068 R0b lists the namespaces (exit $code)"
fi
answer kv 1 200 "$(page_of 2 '[{"id":"abc","title":"a"},{"id":"abc","title":"b"}]')"
r0b_fails "T-0068 R0b a namespace id twice" "repeated or missing ids"
stub_reset
answer workers 1 200 "$(page_of 2 "$BOTH_WORKERS")"
run_r0b
if [ "$code" -eq 0 ] && [ "$(jq 'has("kv_namespaces")' "$TMP/live.json")" = false ] && ! grep -q 'storage/kv' "$STUB_DIR/args"; then
  good
else
  not_ok "T-0068 R0b asks for no namespaces when the inventory has none (exit $code)"
fi
# the listing schema
for filter in '.kv_namespaces = {}' '.kv_namespaces = [{id: "a"}]' '.kv_namespaces = [{id: "a", title: ""}]' '.kv_namespaces = [{id: "a", title: 1}]' \
  '.kv_namespaces = [{id: "a", title: "x", extra: 1}]' '.kv_namespaces = [{id: "a", title: "x"}, {id: "a", title: "y"}]'; do
  kv_pending
  edit "$TMP/listing.json" "$filter"
  refused "T-0068 a malformed namespace listing: $filter" "[listing] not an R0b listing"
done

# --- usage ---
for args in '' 'plan' 'plan a b c' 'apply' 'plan a b c d --force'; do
  # shellcheck disable=SC2086 # one argument per word
  out=$("$BASH" "$GATE" $args 2>&1)
  code=$?
  if [ "$code" -eq 2 ]; then good; else not_ok "usage '$args' (exit $code)"; fi
done

# --- the committed gate, inventory and config ---
out=$("$BASH" "$SOURCE" r0a "$ROOT/infra/inventory.json" "$ROOT/infra" 2>&1)
code=$?
if [ "$code" -eq 0 ]; then good; else not_ok "the repository's inventory and import blocks (exit $code)"; fi
# the fake approvals of the copy are not in the committed gate
base
out=$("$BASH" "$SOURCE" schema "$TMP/inv.json" 2>&1)
code=$?
if [ "$code" -eq 1 ] && [[ $out == *"[approved]"* ]]; then good; else not_ok "the committed gate rejects other IDs (exit $code)"; fi
# the committed list is exactly what the repository imports
listed=$(sed -n "/^APPROVED_IMPORTS='$/,/^'$/p" "$SOURCE" | sed '1d;$d' | sort)
wanted=$(jq -r 'to_entries[] | select(.value.pending != true) | "\(.key)=\(.value.import_id)"' "$ROOT/infra/inventory.json" | sort)
if [ "$listed" = "$wanted" ]; then good; else not_ok "approved list differs from the inventory: $listed"; fi

# --- the committed zone, records and HCL, with the committed gate ---
SPECK=1f1f3c43f6985ef5408b3439a07d11b3
if [ "$(sed -n 's/^APPROVED_ZONES=//p' "$SOURCE")" = "$SPECK" ]; then good; else not_ok "the only approved zone is speck.page"; fi
# hcl_records: {address: values} as infra/dns.tf declares them.
hcl_records() {
  awk '
    /^resource "cloudflare_dns_record" / { name = $3; gsub(/"/, "", name); sep = ""; printf "%s{\"cloudflare_dns_record.%s\": {", "", name; on = 1; next }
    on && /^  [a-z_]+ += / { key = $1; value = $0; sub(/^[^=]*= /, "", value); printf "%s\"%s\": %s", sep, key, value; sep = ", "; next }
    on && /^}$/ { print "}}"; on = 0 }
  ' "$ROOT/infra/dns.tf" | jq -s add
}
# The committed inventory as before the first apply, whether or not the ids have
# been recorded since.
jq '.[] |= if .identity.zone_id or .identity.title then {pending: true, identity} else . end' "$ROOT/infra/inventory.json" >"$TMP/inv.json"
echo '{"format_version":"1.0"}' >"$TMP/state.json"
jq -n --slurpfile inv "$TMP/inv.json" --argjson records "$(hcl_records)" '
  def worker($a): $inv[0][$a] as $e | {account_id: $e.identity.account_id, id: $e.state_id, name: $e.identity.name};
  def entry($a; $actions; $before; $after): {address: $a, mode: "managed", type: ($a | split(".")[0]), name: ($a | split(".")[1]),
    provider_name: "registry.opentofu.org/cloudflare/cloudflare",
    change: {actions: $actions, before: $before, after: $after, after_unknown: (if $before then {} else {id: true} end)}};
  {format_version: "1.2", resource_changes: (
    [("cloudflare_worker.api", "cloudflare_worker.view") as $a | entry($a; ["no-op"]; worker($a); worker($a))]
    + [$records | to_entries[] | entry(.key; ["create"]; null; .value)]
    + [("cloudflare_workers_kv_namespace.oauth") as $a | $inv[0][$a].identity as $i | entry($a; ["create"]; null; $i)])}' >"$TMP/plan.json"
jq '{format_version: "1.0", values: {root_module: {resources: [.resource_changes[] | select(.change.before) | {address, mode, values: .change.before}]}}}' \
  "$TMP/plan.json" >"$TMP/state.json"
jq -n --slurpfile inv "$TMP/inv.json" --arg zone "$SPECK" '
  [$inv[0] | to_entries[] | select(.key | startswith("cloudflare_worker.")) | .value] as $workers
  | {account_id: $workers[0].identity.account_id, workers: [$workers[] | {id: .state_id, name: .identity.name}],
     dns: {($zone): [{name: "speck.page", type: "AAAA"}]}, kv_namespaces: []}' >"$TMP/listing.json"
out=$("$BASH" "$SOURCE" plan "$TMP/inv.json" "$TMP/state.json" "$TMP/plan.json" "$TMP/listing.json" 2>&1)
code=$?
if [ "$code" -eq 0 ] && [ "$(grep -c '| \["create"\] |.*| ok |$' <<<"$out")" = 4 ] &&
  [ "$(grep -c '^| cloudflare_dns_record\..*| \["create"\] |.*| ok |$' <<<"$out")" = 3 ] &&
  [ "$(grep -c '^| cloudflare_workers_kv_namespace\.oauth | \["create"\] |.*| ok |$' <<<"$out")" = 1 ]; then
  good
else
  not_ok "the committed gate passes the three creates that infra/dns.tf declares, and the one that infra/kv.tf declares (exit $code)"
fi

echo "infra-gate.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
