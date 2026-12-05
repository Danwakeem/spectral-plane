#!/usr/bin/env bash
# Tests for scripts/infra-guard, its use by deploy-guard, infra-preflight and
# infra-install-tofu. Each fixture is a copy of the real infra/ and workflows
# with one violation; the guard must pass the copy and fail every violation.
# GitHub expressions are matched literally.
# shellcheck disable=SC2016
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$HERE")
GUARD=${INFRA_GUARD:-$HERE/infra-guard}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/infra-guard-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT

WF=.github/workflows/infra.yml
OTHER=.github/workflows/work-check.yml
INV=infra/inventory.json
TF=infra/workers.tf
VERSIONS=infra/versions.tf
LOCK=infra/.terraform.lock.hcl
ACCT=$(jq -r '."cloudflare_worker.api".identity.account_id' "$ROOT/$INV")

passed=0
failed=0
out=''
good() { passed=$((passed + 1)); }
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}

fixture() {
  cd "$TMP" || exit 1
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo/.github/workflows" "$TMP/repo/infra"
  cp "$ROOT/$WF" "$ROOT/$OTHER" "$ROOT/.github/workflows/deploy.yml" "$TMP/repo/.github/workflows/"
  cp "$ROOT/$INV" "$ROOT/$TF" "$ROOT/$VERSIONS" "$ROOT/$LOCK" "$ROOT/infra/MANUAL.md" "$TMP/repo/infra/"
  cd "$TMP/repo" || exit 1
  git init --quiet
}

# replace FILE FROM TO: literal replacement of the first match; a fixture that
# changes nothing is itself a failure.
replace() {
  local content
  content=$(cat "$1")
  case $content in
    *"$2"*) printf '%s\n' "${content/"$2"/"$3"}" >"$1" ;;
    *) out='' && not_ok "fixture: '$2' not found in $1" ;;
  esac
}
# regenerate: rewrite workers.tf from the (changed) inventory.
regenerate() { "$BASH" "$GUARD" --workers "$INV" >"$TF"; }
inventory() {
  local new
  new=$(jq "$1" "$INV") && printf '%s\n' "$new" >"$INV"
}

passes() {
  if out=$("$BASH" "$GUARD" . 2>&1); then good; else not_ok "$1: should pass"; fi
}
# rejects LABEL MESSAGE
rejects() {
  if out=$("$BASH" "$GUARD" . 2>&1); then
    not_ok "$1: guard passed a violation"
  elif [[ $out == *"$2"* ]]; then
    good
  else
    not_ok "$1: output lacks '$2'"
  fi
}

fixture
passes "unmodified copy"
mkdir -p infra/.terraform/providers && echo x >infra/.terraform/providers/binary
passes "an initialised working directory"
git add -f infra/.terraform
rejects "a committed .terraform file" "must not be committed"

# --- a second workflow that runs OpenTofu ---
for run in 'tofu -chdir=infra apply -auto-approve' 'tofu plan' 'terraform apply' 'TOFU_X=1 /usr/bin/tofu state rm x' \
  'scripts/infra-install-tofu && tofu apply' 'tofu validate'; do
  fixture
  replace "$OTHER" 'run: scripts/ci-local --no-merge' "run: $run"
  rejects "another workflow runs: $run" "only .github/workflows/infra.yml may run tofu"
done
fixture
cp "$WF" .github/workflows/infra2.yml
rejects "a copy of infra.yml" ".github/workflows/infra2.yml: only"
fixture
replace .github/workflows/deploy.yml 'run: scripts/smoke' 'run: tofu apply'
rejects "deploy.yml runs tofu" "deploy.yml: only"
fixture
rm "$WF"
rejects "no infra workflow" "$WF: missing"

# --- the infra workflow's shape ---
# workflow LABEL FROM TO
workflow() {
  fixture
  replace "$WF" "$2" "$3"
  rejects "workflow: $1" "$WF: differs from its required content"
}
workflow "workflow_dispatch" 'on:'$'\n' 'on:'$'\n''  workflow_dispatch:'$'\n'
workflow "pull_request trigger" 'on:'$'\n' 'on:'$'\n''  pull_request:'$'\n'
workflow "another branch" 'branches: [main]' 'branches: [main, dev]'
workflow "another environment" 'environment: infra' 'environment: production'
workflow "cancel in progress" 'cancel-in-progress: false' 'cancel-in-progress: true'
workflow "unpinned action" '@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1' '@v7'
workflow "persisted credentials" 'persist-credentials: false' 'persist-credentials: true'
workflow "apply without the plan file" 'apply -input=false -no-color "$RUNNER_TEMP/plan.tfplan"' 'apply -input=false -auto-approve'
workflow "apply on failure" '      - id: apply'$'\n'"        if: steps.fresh.outputs.fresh == 'true'" '      - id: apply'$'\n''        if: always()'
workflow "gate failure masked" '|| status=$?' '|| status=0'
workflow "gate allowed to fail" '      - id: gate'$'\n' '      - id: gate'$'\n''        continue-on-error: true'$'\n'
workflow "override flag" '"$RUNNER_TEMP/listing.json" >"$RUNNER_TEMP/gate.md"' '"$RUNNER_TEMP/listing.json" --allow-replace=cloudflare_worker.api:x >"$RUNNER_TEMP/gate.md"'
workflow "plan output logged" ' >/dev/null' ''
workflow "plan uploaded" '      - id: gate' '      - id: upload'$'\n''        uses: actions/upload-artifact@v4'$'\n''      - id: gate'
workflow "no lock file check" ' -lockfile=readonly' ''
workflow "repository secret" 'secrets.INFRA_CLOUDFLARE_API_TOKEN }}' 'secrets.CLOUDFLARE_API_TOKEN }}'
workflow "no preflight" '          scripts/infra-preflight'$'\n' ''
fixture
replace "$WF" 'name: infra' $'# a comment\nname: infra'
passes "comments in the workflow"

# --- backend and encryption ---
fixture
replace "$VERSIONS" 'backend "s3" {' 'backend "local" {'
rejects "a local backend" "the backend must be s3"
fixture
replace "$VERSIONS" 'key                         = "spectral-plane/infra.tfstate"' 'endpoints = { s3 = "https://example.invalid" }'
rejects "an endpoint in the repository" "$VERSIONS: differs"
fixture
replace "$VERSIONS" 'enforced = true' 'enforced = false'
rejects "state encryption not enforced" "must both be enforced"
fixture
replace "$VERSIONS" '      enforced = true' '      # enforced = true'
rejects "enforced commented out" "must both be enforced"
fixture
replace "$VERSIONS" '    plan {' '    plan {'$'\n''      fallback {}'
rejects "an unencrypted fallback" "$VERSIONS: differs"
fixture
replace "$VERSIONS" 'key_provider "pbkdf2" "state" {}' 'key_provider "pbkdf2" "state" { passphrase = "0123456789abcdef0123" }'
rejects "a passphrase in the repository" "$VERSIONS: differs"
fixture
replace "$VERSIONS" 'provider "cloudflare" {}' 'provider "cloudflare" { api_token = "x" }'
rejects "a token in the provider block" "$VERSIONS: differs"
fixture
replace "$VERSIONS" 'version = "~> 5.29"' 'version = ">= 5"'
rejects "an unpinned provider" "$VERSIONS: differs"
fixture
replace "$VERSIONS" 'source  = "cloudflare/cloudflare"' 'source  = "evil/cloudflare"'
rejects "another provider source" "$VERSIONS: differs"

# --- resource types ---
for block in 'resource "cloudflare_r2_bucket" "state" {' 'resource "cloudflare_d1_database" "x" {' \
  'resource "cloudflare_dns_record" "x" {' 'resource "cloudflare_workers_script" "x" {' \
  'data "external" "x" {' 'data "cloudflare_workers" "all" {' 'module "x" {'; do
  fixture
  printf '\n%s\n}\n' "$block" >>"$TF"
  rejects "$block" "not allowed (only cloudflare_worker)"
done
fixture
replace "$TF" '    prevent_destroy = true' '    prevent_destroy = true'$'\n''  }'$'\n''  provisioner "local-exec" {'
rejects "a provisioner" "$TF: differs"

# --- Worker rules ---
fixture
replace "$TF" '    ignore_changes  = [subdomain, observability, logpush, tags, tail_consumers, previews_base_config]'$'\n' ''
rejects "no ignore_changes" "needs the full ignore_changes list"
fixture
replace "$TF" 'subdomain, observability' 'observability'
rejects "short ignore_changes" "needs the full ignore_changes list"
fixture
replace "$TF" '    prevent_destroy = true'$'\n' ''
rejects "no prevent_destroy" "$TF: differs"
for name in sst-state unrelated-worker-a unrelated-worker-b unrelated-worker-c unrelated-worker-d; do
  fixture
  replace "$TF" 'name       = "spectral-api"' "name       = \"$name\""
  rejects "config manages $name" "lacks the spectral- prefix"
  fixture
  inventory ".\"cloudflare_worker.api\".identity.name = \"$name\""
  regenerate
  rejects "inventory and config manage $name" "lacks the spectral- prefix"
  fixture
  replace "$TF" "id = \"$ACCT/" "id = \"$ACCT/$name"
  rejects "import block for $name" "import id differs from the inventory import_id"
done

# --- config and inventory mismatch ---
fixture
inventory 'del(."cloudflare_worker.view")'
rejects "config address without inventory entry" "which is not in the inventory"
fixture
inventory '."cloudflare_worker.extra" = {pending: true, identity: {account_id: ."cloudflare_worker.api".identity.account_id, name: "spectral-extra"}}'
rejects "inventory entry without config" "$TF: differs"
regenerate
passes "a pending Worker with its generated block"
fixture
replace "$TF" "id = \"$ACCT/" "id = \"$ACCT/0"
rejects "import block differing from the inventory" "import id differs"

# --- inventory and config changed together: the approved list decides ---
OTHER_ID=11111111111111111111111111111111
fixture
inventory ".\"cloudflare_worker.api\" |= (.state_id = \"$OTHER_ID\" | .import_id = \"$ACCT/$OTHER_ID\")"
regenerate
rejects "a coordinated change of Worker id" "[approved] cloudflare_worker.api: import_id is not on the approved list"
if out=$("$BASH" "$HERE/infra-gate" r0a "$INV" infra 2>&1) || [[ $out != *"[approved]"* ]]; then
  not_ok "R0a rejects the coordinated change"
else
  good
fi
fixture
inventory ".[] |= (.identity.account_id = \"$OTHER_ID\" | .import_id = \"$OTHER_ID/\(.state_id)\")"
regenerate
rejects "a coordinated change of account" "account_id is not the approved account"
fixture
fixture
replace "$TF" 'name       = "spectral-api"' 'name       = "spectral-apj"'
rejects "name differing from the inventory" "$TF: differs"
fixture
printf '\nimport {\n  to = cloudflare_worker.api\n  id = "%s/sst-state"\n}\n' "$ACCT" >>"$TF"
rejects "a second import block" "import id differs"
fixture
inventory '."cloudflare_dns_record.spf" = {pending: true, identity: {zone_id: "000000000000000000000000000020e1", name: "speck.page", type: "TXT"}}'
rejects "a DNS record before its task" "resource type not allowed yet"

# --- files ---
for extra in extra.tf main.tofu override.tf.json terraform.tfvars x.auto.tfvars sub/main.tf; do
  fixture
  mkdir -p "infra/${extra%/*}" 2>/dev/null
  [[ $extra == */* ]] || rmdir "infra/$extra"
  echo '{}' >"infra/$extra"
  rejects "extra file $extra" "infra/ holds only"
done
fixture
rm "$VERSIONS" && ln -s "$ROOT/$VERSIONS" "$VERSIONS"
rejects "a symlinked file" "infra/ holds only"
fixture
rm "$LOCK"
rejects "no lock file" "$LOCK: missing"
fixture
replace "$LOCK" 'version     = "5.29.0"' 'version     = "5.30.0"'
rejects "a provider bump" "must lock version 5.29.0"
fixture
replace "$LOCK" 'constraints = "~> 5.29"' 'constraints = "5.29.0"'
rejects "lock out of sync" "out of sync"
fixture
printf '\nprovider "registry.opentofu.org/hashicorp/external" {\n}\n' >>"$LOCK"
rejects "a second locked provider" "must lock exactly the provider"

# --- deploy-guard uses the same workflow rules ---
deploy_guard() { # deploy_guard FILE: infra-related lines of a deploy-guard run
  out=$("$BASH" "$HERE/deploy-guard" . 2>&1 | grep -F "$1:")
}
fixture
deploy_guard "$WF"
if [ -z "$out" ]; then good; else not_ok "deploy-guard accepts the real infra.yml"; fi
deploy_guard "$OTHER"
if [ -z "$out" ]; then good; else not_ok "deploy-guard accepts the install step in work-check.yml"; fi
fixture
replace "$OTHER" 'run: scripts/ci-local --no-merge' 'run: tofu apply'
deploy_guard "$OTHER"
if [[ $out == *"only .github/workflows/infra.yml may run tofu"* ]]; then good; else not_ok "deploy-guard rejects tofu elsewhere"; fi
fixture
replace "$WF" 'environment: infra' 'environment: production'
deploy_guard "$WF"
if [[ $out == *"differs from its required content"* ]]; then good; else not_ok "deploy-guard holds infra.yml to its shape"; fi

# --- infra-preflight ---
SECRETS='INFRA_CLOUDFLARE_API_TOKEN INFRA_STATE_ACCESS_KEY_ID INFRA_STATE_SECRET_ACCESS_KEY INFRA_STATE_BUCKET INFRA_STATE_ENDPOINT INFRA_STATE_PASSPHRASE'
preflight() { # preflight VALUE_FOR_ALL [OVERRIDE...]
  local value=$1 s args=()
  shift
  for s in $SECRETS; do args+=("HAVE_$s=$value"); done
  out=$(env "${args[@]}" "$@" "$BASH" "$HERE/infra-preflight" 2>&1)
}
if preflight true; then good; else not_ok "preflight: all present"; fi
if ! preflight false && [ "$(grep -c '^FAIL:' <<<"$out")" = 6 ]; then good; else not_ok "preflight: all missing"; fi
for s in $SECRETS; do
  if ! preflight true "HAVE_$s=false" && [[ $out == *"secret $s is missing"* ]] && [ "$(grep -c '^FAIL:' <<<"$out")" = 1 ]; then
    good
  else
    not_ok "preflight: names the missing $s"
  fi
  if grep -qF "HAVE_$s: \${{ secrets.$s != '' }}" "$ROOT/$WF"; then good; else not_ok "infra.yml passes HAVE_$s"; fi
done
if ! out=$(env -u HAVE_INFRA_STATE_BUCKET "$BASH" "$HERE/infra-preflight" 2>&1); then good; else not_ok "preflight: unset flags fail"; fi

# --- infra-install-tofu: a stub curl on a stub-only PATH ---
mkdir "$TMP/bin" "$TMP/runner"
for tool in bash mkdir tar gzip sha256sum; do ln -s "$(command -v "$tool")" "$TMP/bin/$tool"; done
printf '#!/usr/bin/env bash\nwhile [ $# -gt 1 ]; do [ "$1" != --output ] || echo tampered >"$2"; shift; done\n' >"$TMP/bin/curl"
chmod +x "$TMP/bin/curl"
: >"$TMP/path"
if ! out=$(PATH="$TMP/bin" RUNNER_TEMP="$TMP/runner" GITHUB_PATH="$TMP/path" "$TMP/bin/bash" "$HERE/infra-install-tofu" 2>&1) &&
  [[ $out == *"checksum mismatch"* ]] && [ ! -s "$TMP/path" ] && [ ! -e "$TMP/runner/tofu-1.13.11" ]; then
  good
else
  not_ok "install: a wrong checksum installs nothing"
fi
version=$(sed -n 's/^VERSION=//p' "$HERE/infra-install-tofu")
if grep -qxF "  required_version = \"$version\"" "$ROOT/$VERSIONS"; then good; else not_ok "installer and versions.tf agree on $version"; fi

# --- the committed repository ---
if out=$("$BASH" "$HERE/infra-guard" "$ROOT" 2>&1); then good; else not_ok "the repository passes"; fi

echo "infra-guard.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
