#!/usr/bin/env bash
# scripts/infra-drift-github against a stubbed curl: no network.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/infra-drift-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/tools" "$TMP/repo/scripts" "$TMP/repo/.github/workflows"
cp "$HERE/infra-drift-github" "$TMP/repo/scripts/"
WORKFLOW=$TMP/repo/.github/workflows/deploy.yml
INFRA_WORKFLOW=$TMP/repo/.github/workflows/infra.yml

# The script under test sees only these tools and the curl stub (LES-010).
for tool in bash cat dirname grep jq sort tr wc; do
  ln -s "$(command -v "$tool")" "$TMP/tools/$tool"
done
# The stub answers by endpoint from $TMP/<name>.body and <name>.status.
{
  printf '#!%s\nSTUB_DIR=%q\n' "$BASH" "$TMP"
  cat <<'STUB'
printf '%s\n' "$*" | tr '\n' ' ' >>"$STUB_DIR/argv"
echo >>"$STUB_DIR/argv"
url=${!#}
case $url in
  */production/deployment-branch-policies\?*) name=policies ;;
  */infra/deployment-branch-policies\?*) name=infra-policies ;;
  */production/secrets\?*) name=secrets ;;
  */infra/secrets\?*) name=infra-secrets ;;
  */environments\?*) name=environments ;;
  *) exit 9 ;;
esac
status=$(cat "$STUB_DIR/$name.status")
[ "$status" != fail ] || { echo "curl: (6) no network" >&2; exit 6; }
printf '%s\n%s' "$(cat "$STUB_DIR/$name.body")" "$status"
STUB
} >"$TMP/tools/curl"
chmod +x "$TMP/tools/curl"

ENV_ONE='{"protection_rules":[{"type":"branch_policy"}],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
ENV_OK=$(jq -cn --argjson e "$ENV_ONE" '{total_count:2, environments:[($e + {name:"production"}), ($e + {name:"infra"})]}')
POLICY_OK='{"total_count":1,"branch_policies":[{"id":1,"name":"main","type":"branch"}]}'
SECRETS_OK='{"total_count":3,"secrets":[{"name":"E2E_PUBLISH_KEY"},{"name":"CLOUDFLARE_API_TOKEN"},{"name":"CLOUDFLARE_ACCOUNT_ID"}]}'
INFRA_SECRETS_OK=$(jq -cn '["INFRA_CLOUDFLARE_API_TOKEN","INFRA_STATE_ACCESS_KEY_ID","INFRA_STATE_SECRET_ACCESS_KEY","INFRA_STATE_BUCKET","INFRA_STATE_ENDPOINT","INFRA_STATE_PASSPHRASE"] | {total_count: length, secrets: map({name: .})}')
UNAUTH='{"message":"Requires authentication","status":"401"}'

passed=0
failed=0
ok() { passed=$((passed + 1)); }
bad() {
  failed=$((failed + 1))
  echo "FAIL: $*"
}

# live: every answer as the real repository would give it with readable secrets.
live() {
  printf '%s' "$ENV_OK" >"$TMP/environments.body"
  printf '%s' "$POLICY_OK" >"$TMP/policies.body"
  printf '%s' "$SECRETS_OK" >"$TMP/secrets.body"
  local name
  printf '%s' "$POLICY_OK" >"$TMP/infra-policies.body"
  printf '%s' "$INFRA_SECRETS_OK" >"$TMP/infra-secrets.body"
  for name in environments policies secrets infra-policies infra-secrets; do echo 200 >"$TMP/$name.status"; done
  cp "$HERE/../.github/workflows/deploy.yml" "$WORKFLOW"
  cp "$HERE/../.github/workflows/infra.yml" "$INFRA_WORKFLOW"
}
# answers NAME STATUS BODY
answers() {
  echo "$2" >"$TMP/$1.status"
  printf '%s' "$3" >"$TMP/$1.body"
}

out='' code=0
run() {
  : >"$TMP/argv"
  out=$(PATH="$TMP/tools" "$BASH" "$TMP/repo/scripts/infra-drift-github" "$@" 2>&1)
  code=$?
}
# expect_run LABEL CODE SUBSTRING...: exit code and every substring.
expect_run() {
  local label=$1 want=$2 text
  shift 2
  [ "$code" -eq "$want" ] || {
    bad "$label: exit $code, want $want: $out"
    return
  }
  for text in "$@"; do
    [[ $out == *"$text"* ]] || {
      bad "$label: no '$text' in: $out"
      return
    }
  done
  ok
}

# --- no drift ---

live
run
expect_run "all readable" 0 "infra-drift-github: no drift" "secret names (production): checked (3)" "secret names (infra): checked (6)"
if [[ $out != *DRIFT* ]]; then ok; else bad "drift reported on a good repository: $out"; fi
base=https://api.github.com/repos/Danwakeem/spectral-plane/environments
urls=$(grep -oE 'https://[^ ]+' "$TMP/argv")
if [ "$urls" = "$base?per_page=100
$base/production/deployment-branch-policies?per_page=100
$base/infra/deployment-branch-policies?per_page=100
$base/production/secrets?per_page=100
$base/infra/secrets?per_page=100" ]; then ok; else bad "requests: $urls"; fi
# read-only and credential-free: no method, data, auth, netrc or config option
if ! grep -qiE '(^| )(-X|-d|--data|-F|--form|-T|-u|--user|-n|--netrc|-K|--config|--request)|authorization|bearer' "$TMP/argv" &&
  [ "$(grep -c '^-q ' "$TMP/argv")" -eq 5 ]; then ok; else bad "curl arguments: $(cat "$TMP/argv")"; fi

# --- secret names that cannot be read are never a pass ---

for status in 401 403 429 500 fail; do
  live
  answers secrets "$status" "$UNAUTH"
  run
  expect_run "secrets HTTP $status" 3 "secret names (production): NOT CHECKED" "secret names NOT CHECKED"
done
live
answers secrets 401 "$UNAUTH"
run
expect_run "secrets 401 says why" 3 "requires Environments read, HTTP 401"
if [[ $out != *"infra-drift-github: no drift"$'\n'* && $out != *"infra-drift-github: no drift" ]]; then ok; else bad "401 reported as a complete pass"; fi

# --- drift fixtures ---

# drifts LABEL NAME BODY MESSAGE: with answer NAME replaced, exit 1.
drifts() {
  live
  answers "$2" 200 "$3"
  run
  expect_run "$1" 1 "$4" "infra-drift-github: FAIL"
  # and drift wins over unreadable secret names
  if [ "$2" != secrets ]; then
    answers secrets 401 "$UNAUTH"
    run
    expect_run "$1, secrets unreadable" 1 "$4" "NOT CHECKED"
  fi
}
# env_with JQ: the good environment answer, edited.
env_with() { jq -c "$1" <<<"$ENV_OK"; }

drifts "environment missing" environments '{"total_count":0,"environments":[]}' "environment production is missing"
drifts "infra environment missing" environments "$(env_with '.total_count=1 | .environments |= .[:1]')" \
  "environment infra is missing"
drifts "infra without a branch policy" environments "$(env_with '.environments[1].deployment_branch_policy=null')" \
  "environment infra does not use a custom branch policy"
drifts "infra reviewer added" environments \
  "$(env_with '.environments[1].protection_rules += [{type:"required_reviewers"}]')" "environment infra has required reviewers"
drifts "infra branch rule widened" infra-policies '{"total_count":1,"branch_policies":[{"name":"*","type":"branch"}]}' \
  "infra: branch policy must be exactly the branch main"
drifts "infra secret missing" infra-secrets \
  "$(jq -c '.secrets |= .[1:] | .total_count = 5' <<<"$INFRA_SECRETS_OK")" \
  "secret INFRA_CLOUDFLARE_API_TOKEN, used by infra.yml, is missing from infra"
drifts "deploy token copied into infra" infra-secrets \
  "$(jq -c '.total_count = 7 | .secrets += [{name:"CLOUDFLARE_API_TOKEN"}]' <<<"$INFRA_SECRETS_OK")" \
  "secret CLOUDFLARE_API_TOKEN in infra is not used by infra.yml"
drifts "environment renamed" environments "$(env_with '.environments[0].name="prod"')" "environment production is missing"
drifts "extra environment" environments \
  "$(env_with '.total_count=3 | .environments += [{name:"staging"}]')" 'unexpected environment "staging"'
drifts "no branch policy" environments "$(env_with '.environments[0].deployment_branch_policy=null')" "custom branch policy"
drifts "protected branches" environments \
  "$(env_with '.environments[0].deployment_branch_policy={protected_branches:true,custom_branch_policies:false}')" \
  "custom branch policy"
drifts "reviewer added" environments \
  "$(env_with '.environments[0].protection_rules += [{type:"required_reviewers",reviewers:[{type:"User"}]}]')" \
  "has required reviewers"

policy='production: branch policy must be exactly the branch main'
drifts "extra branch rule" policies \
  '{"total_count":2,"branch_policies":[{"name":"main","type":"branch"},{"name":"release/*","type":"branch"}]}' "$policy"
drifts "tag rule added" policies \
  '{"total_count":2,"branch_policies":[{"name":"main","type":"branch"},{"name":"v*","type":"tag"}]}' "$policy"
drifts "main as a tag rule" policies '{"total_count":1,"branch_policies":[{"name":"main","type":"tag"}]}' "$policy"
drifts "rule without a type" policies '{"total_count":1,"branch_policies":[{"name":"main"}]}' "$policy"
drifts "wildcard rule" policies '{"total_count":1,"branch_policies":[{"name":"*","type":"branch"}]}' "$policy"
drifts "no rules" policies '{"total_count":0,"branch_policies":[]}' "$policy"

for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID E2E_PUBLISH_KEY; do
  drifts "secret $name missing" secrets \
    "$(jq -c --arg n "$name" '.secrets |= map(select(.name != $n)) | .total_count = 2' <<<"$SECRETS_OK")" \
    "secret $name, used by deploy.yml, is missing"
done
# an optional secret (SMOKE_STANDING_LINK): absent is no drift, present is fine, and the required ones still count
live
run
expect_run "optional secret absent" 0 "secret SMOKE_STANDING_LINK (production): optional, not set" "no drift"
live
answers secrets 200 "$(jq -c '.total_count=4 | .secrets += [{name:"SMOKE_STANDING_LINK"}]' <<<"$SECRETS_OK")"
run
expect_run "optional secret present" 0 "secret names (production): checked (4)" "no drift"
if [[ $out != *optional* ]]; then ok; else bad "optional line printed for a secret that is set: $out"; fi
drifts "extra secret" secrets "$(jq -c '.total_count=4 | .secrets += [{name:"OTHER"}]' <<<"$SECRETS_OK")" \
  "secret OTHER in production is not used"

# the expected names come from deploy.yml
live
# shellcheck disable=SC2016 # a GitHub expression
echo '          NEW: ${{ secrets.NEW_SECRET }}' >>"$WORKFLOW"
run
expect_run "a new secret in deploy.yml" 1 "secret NEW_SECRET, used by deploy.yml, is missing"
live
echo '# secrets.ONLY_A_COMMENT' >>"$WORKFLOW"
run
expect_run "comments in deploy.yml are ignored" 0 "no drift"
echo 'name: none' >"$WORKFLOW"
run
expect_run "no names in deploy.yml" 1 "found no secret names in deploy.yml"
rm "$WORKFLOW"
run
expect_run "no deploy.yml" 1 "found no secret names"

# --- answers that cannot be understood are never a pass ---

for name in environments policies; do
  for status in 401 403 404 429 500 fail; do
    live
    answers "$name" "$status" '{"message":"no"}'
    run
    expect_run "$name HTTP $status" 1 "ERROR: cannot"
  done
done
for name in environments policies secrets; do
  for body in '' 'not json' '{}' '[]' null '{"total_count":0}' "$ENV_OK $ENV_OK" "$POLICY_OK$POLICY_OK" "$SECRETS_OK$SECRETS_OK"; do
    live
    answers "$name" 200 "$body"
    run
    expect_run "$name answers '${body:0:30}'" 1 "ERROR: unexpected answer"
  done
done
# a truncated list hides entries
live
answers environments 200 "$(env_with '.total_count=3')"
run
expect_run "environment list incomplete" 1 "unexpected answer"
live
answers policies 200 '{"total_count":2,"branch_policies":[{"name":"main","type":"branch"}]}'
run
expect_run "policy list incomplete" 1 "unexpected answer"
live
answers secrets 200 "$(jq -c '.total_count=4' <<<"$SECRETS_OK")"
run
expect_run "secret list incomplete" 1 "unexpected answer"
live
answers environments 200 "$(env_with 'del(.environments[0].protection_rules)')"
run
expect_run "no protection_rules field" 1 "unexpected answer"

# --- the founder's secret names, from a file or stdin ---

live
answers secrets 401 "$UNAUTH"
answers infra-secrets 401 "$UNAUTH"
printf '%s' "$SECRETS_OK" >"$TMP/names.json"
printf '%s' "$INFRA_SECRETS_OK" >"$TMP/infra-names.json"
run --secrets "$TMP/names.json" --infra-secrets "$TMP/infra-names.json"
expect_run "--secrets and --infra-secrets" 0 "no drift" "secret names (production): checked (3)" "secret names (infra): checked (6)"
if ! grep -q '/secrets?' "$TMP/argv"; then ok; else bad "--secrets still asked GitHub"; fi
run --secrets "$TMP/names.json"
expect_run "only production names given" 3 "secret names (infra): NOT CHECKED"
run --infra-secrets - <"$TMP/infra-names.json"
expect_run "only infra names given" 3 "secret names (production): NOT CHECKED"
run --secrets - --infra-secrets "$TMP/infra-names.json" <"$TMP/names.json"
expect_run "--secrets -" 0 "no drift"
jq -c '.secrets |= .[1:] | .total_count=2' <<<"$SECRETS_OK" >"$TMP/names.json"
run --secrets - <"$TMP/names.json"
expect_run "--secrets with a missing name" 1 "is missing from production"
run --secrets - </dev/null
expect_run "--secrets with nothing on stdin" 1 "unexpected answer"
run --secrets "$TMP/absent.json"
expect_run "--secrets with no file" 1 "cannot read"

for args in "--secrets" "--infra-secrets" "--other" "main"; do
  live
  run "$args"
  expect_run "usage: $args" 2 "Usage"
  if [ ! -s "$TMP/argv" ]; then ok; else bad "usage error still sent requests"; fi
done

echo "infra-drift-github.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
