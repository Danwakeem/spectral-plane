#!/usr/bin/env bash
# scripts/infra-drift-github against a stubbed curl: no network.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/infra-drift-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/tools" "$TMP/repo/scripts" "$TMP/repo/.github/workflows"
cp "$HERE/infra-drift-github" "$TMP/repo/scripts/"
WORKFLOW=$TMP/repo/.github/workflows/deploy.yml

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
  */deployment-branch-policies\?*) name=policies ;;
  */secrets\?*) name=secrets ;;
  */environments\?*) name=environments ;;
  *) exit 9 ;;
esac
status=$(cat "$STUB_DIR/$name.status")
[ "$status" != fail ] || { echo "curl: (6) no network" >&2; exit 6; }
printf '%s\n%s' "$(cat "$STUB_DIR/$name.body")" "$status"
STUB
} >"$TMP/tools/curl"
chmod +x "$TMP/tools/curl"

ENV_OK='{"total_count":1,"environments":[{"name":"production","protection_rules":[{"type":"branch_policy"}],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}]}'
POLICY_OK='{"total_count":1,"branch_policies":[{"id":1,"name":"main","type":"branch"}]}'
SECRETS_OK='{"total_count":3,"secrets":[{"name":"E2E_PUBLISH_KEY"},{"name":"CLOUDFLARE_API_TOKEN"},{"name":"CLOUDFLARE_ACCOUNT_ID"}]}'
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
  for name in environments policies secrets; do echo 200 >"$TMP/$name.status"; done
  cp "$HERE/../.github/workflows/deploy.yml" "$WORKFLOW"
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
expect_run "all readable" 0 "infra-drift-github: no drift" "secret names: checked (3)"
if [[ $out != *DRIFT* ]]; then ok; else bad "drift reported on a good repository: $out"; fi
base=https://api.github.com/repos/Danwakeem/spectral-plane/environments
urls=$(grep -oE 'https://[^ ]+' "$TMP/argv")
if [ "$urls" = "$base?per_page=100
$base/production/deployment-branch-policies?per_page=100
$base/production/secrets?per_page=100" ]; then ok; else bad "requests: $urls"; fi
# read-only and credential-free: no method, data, auth, netrc or config option
if ! grep -qiE '(^| )(-X|-d|--data|-F|--form|-T|-u|--user|-n|--netrc|-K|--config|--request)|authorization|bearer' "$TMP/argv" &&
  [ "$(grep -c '^-q ' "$TMP/argv")" -eq 3 ]; then ok; else bad "curl arguments: $(cat "$TMP/argv")"; fi

# --- secret names that cannot be read are never a pass ---

for status in 401 403 429 500 fail; do
  live
  answers secrets "$status" "$UNAUTH"
  run
  expect_run "secrets HTTP $status" 3 "secret names: NOT CHECKED" "secret names NOT CHECKED"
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
drifts "environment renamed" environments "$(env_with '.environments[0].name="prod"')" "environment production is missing"
drifts "extra environment" environments \
  "$(env_with '.total_count=2 | .environments += [{name:"staging"}]')" 'unexpected environment "staging"'
drifts "no branch policy" environments "$(env_with '.environments[0].deployment_branch_policy=null')" "custom branch policy"
drifts "protected branches" environments \
  "$(env_with '.environments[0].deployment_branch_policy={protected_branches:true,custom_branch_policies:false}')" \
  "custom branch policy"
drifts "reviewer added" environments \
  "$(env_with '.environments[0].protection_rules += [{type:"required_reviewers",reviewers:[{type:"User"}]}]')" \
  "has required reviewers"

policy='branch policy must be exactly the branch main'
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
expect_run "no names in deploy.yml" 1 "found no secret names"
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
answers environments 200 "$(env_with '.total_count=2')"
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
printf '%s' "$SECRETS_OK" >"$TMP/names.json"
run --secrets "$TMP/names.json"
expect_run "--secrets FILE" 0 "no drift" "secret names: checked (3)"
if ! grep -q '/secrets?' "$TMP/argv"; then ok; else bad "--secrets still asked GitHub"; fi
run --secrets - <"$TMP/names.json"
expect_run "--secrets -" 0 "no drift"
jq -c '.secrets |= .[1:] | .total_count=2' <<<"$SECRETS_OK" >"$TMP/names.json"
run --secrets - <"$TMP/names.json"
expect_run "--secrets with a missing name" 1 "is missing from production"
run --secrets - </dev/null
expect_run "--secrets with nothing on stdin" 1 "unexpected answer"
run --secrets "$TMP/absent.json"
expect_run "--secrets with no file" 1 "cannot read"

for args in "--secrets" "--other" "main"; do
  live
  run "$args"
  expect_run "usage: $args" 2 "Usage"
  if [ ! -s "$TMP/argv" ]; then ok; else bad "usage error still sent requests"; fi
done

echo "infra-drift-github.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
