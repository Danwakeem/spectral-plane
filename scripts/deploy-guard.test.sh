#!/usr/bin/env bash
# Each fixture is a copy of the real workflow and configs with one violation;
# the guard must pass the copy and fail every violation, naming it.
# GitHub expressions are matched literally.
# shellcheck disable=SC2016
set -u
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$HERE")
TMP=$(mktemp -d "${TMPDIR:-/tmp}/deploy-guard-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT

DEPLOY=.github/workflows/deploy.yml
CI=.github/workflows/work-check.yml
CONFIG=workers/api/wrangler.jsonc
BS=$(printf '%b' '\0134') # one backslash, for the escape fixtures
GATE="        if: steps.fresh.outputs.fresh == 'true'"
ROLLBACK_IF="        if: failure() && steps.deploy_start.outputs.started == 'true'"

passed=0
failed=0
out=''
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}

fixture() {
  rm -rf "$TMP/repo"
  mkdir -p "$TMP/repo/.github/workflows" "$TMP/repo/workers/api/src" "$TMP/repo/packages/core"
  cp "$ROOT/$DEPLOY" "$ROOT/$CI" "$TMP/repo/.github/workflows/"
  cp "$ROOT/$CONFIG" "$TMP/repo/$CONFIG"
  cp "$ROOT/package.json" "$ROOT/.gitignore" "$TMP/repo/"
  cp "$ROOT/packages/core/package.json" "$TMP/repo/packages/core/"
  cd "$TMP/repo" || exit 1
  git init --quiet
}

# replace FILE FROM TO: literal replacement of the first match. A fixture that
# changes nothing is itself a failure.
replace() {
  local content
  content=$(cat "$1")
  case $content in
    *"$2"*) printf '%s\n' "${content/"$2"/"$3"}" >"$1" ;;
    *) out='' && not_ok "fixture: '$2' not found in $1" ;;
  esac
}

# add_to_step ID LINE: insert a line right after a step's '- id:'.
add_to_step() { replace "$DEPLOY" "      - id: $1"$'\n' "      - id: $1"$'\n'"$2"$'\n'; }
# drop_gate ID: remove the freshness condition from one step.
drop_gate() { replace "$DEPLOY" "      - id: $1"$'\n'"$GATE"$'\n' "      - id: $1"$'\n'; }

passes() {
  if out=$("$BASH" "$HERE/deploy-guard" . 2>&1); then passed=$((passed + 1)); else not_ok "$1: should pass"; fi
}

# rejects LABEL MESSAGE: the guard fails and says MESSAGE.
rejects() {
  if out=$("$BASH" "$HERE/deploy-guard" . 2>&1); then
    not_ok "$1: guard passed a violation"
    return
  fi
  case $out in
    *"$2"*) passed=$((passed + 1)) ;;
    *) not_ok "$1: output lacks '$2'" ;;
  esac
}

fixture
passes "unmodified copy"

# --- deploy path in package.json (criterion 6) ---
for script in 'wrangler deploy' 'wrangler versions upload' 'wrangler rollback' 'wrangler secret put X' \
  'wrangler login' 'wrangler d1 migrations apply spectral-prod --remote' 'npx wrangler dev --remote' \
  'wrangler dev && wrangler delete' 'wrangler d1 execute spectral-prod' 'wrangler --config x deploy'; do
  fixture
  replace package.json '"test": "vitest run"' "\"test\": \"vitest run\", \"x\": \"$script\""
  rejects "script $script" "script 'x'"
done
fixture
replace package.json '"test": "vitest run"' '"test": "vitest run", "deploy": "true"'
rejects "script named deploy" "script 'deploy'"
fixture
replace packages/core/package.json '"private": true,' "\"private\": true, \"scripts\": {\"x\": \"wr${BS}u0061ngler deploy\"},"
grep -qF "wr${BS}u0061ngler" packages/core/package.json || not_ok "fixture: the escape was not written"
rejects "escaped script in a workspace" "script 'x'"

# --- environments and privileged triggers ---
fixture
replace "$CI" '    runs-on:' $'    environment: production\n    runs-on:'
rejects "environment in another workflow" "only deploy.yml may reference 'environment'"
fixture
replace "$DEPLOY" 'environment: production' 'environment: staging'
rejects "another environment" "differ from the required header"
fixture
replace "$DEPLOY" '    environment: production'$'\n' ''
rejects "no environment" "differ from the required header"
for trigger in pull_request_target workflow_run; do
  fixture
  replace "$CI" '  pull_request:' "  $trigger:"
  rejects "$trigger" "uses $trigger"
done
fixture
replace "$CI" '  pull_request:' '  "pull_request_t\x61rget":'
rejects "escaped trigger" "string escapes"
fixture
replace "$CI" 'run: scripts/ci-local --no-merge' 'run: npx wrangler deploy'
rejects "deploy from CI" "only deploy.yml may reference 'wrangler'"
fixture
replace "$CI" 'run: scripts/ci-local --no-merge' 'run: echo ${{ secrets.CLOUDFLARE_API_TOKEN }}'
rejects "secret in CI" "only deploy.yml may reference 'secrets'"

# --- deploy.yml triggers, concurrency, checkout ---
for extra in '  workflow_dispatch:' '  pull_request:' '  schedule: [{cron: "0 0 * * *"}]'; do
  fixture
  replace "$DEPLOY" 'on:'$'\n' "on:"$'\n'"$extra"$'\n'
  rejects "extra trigger $extra" "differ from the required header"
done
fixture
replace "$DEPLOY" 'branches: [main]' 'branches: [main, release]'
rejects "another branch" "differ from the required header"
fixture
replace "$DEPLOY" 'branches: [main]' 'tags: ["v*"]'
rejects "tag trigger" "differ from the required header"
fixture
replace "$DEPLOY" 'cancel-in-progress: false' 'cancel-in-progress: true'
rejects "cancelling concurrency" "differ from the required header"
fixture
replace "$DEPLOY" $'concurrency:\n  group: deploy\n  cancel-in-progress: false\n' ''
rejects "no concurrency" "differ from the required header"
fixture
replace "$DEPLOY" '          ref: ${{ github.sha }}' '          ref: main'
rejects "unpinned checkout" "checkout is not pinned to github.sha"
fixture
replace "$DEPLOY" '    steps:' $'    defaults:\n      run:\n        shell: bash {0} || true\n    steps:'
rejects "masking default shell" "differ from the required header"
fixture
replace "$DEPLOY" '    steps:' $'    continue-on-error: true\n    steps:'
rejects "job continue-on-error" "differ from the required header"
fixture
printf '  extra:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n' >>"$DEPLOY"
rejects "second job" "steps must be exactly"

# --- step ids, order and gating (criterion 12) ---
for id in fresh install checks record migrate deploy_start deploy smoke rollback; do
  fixture
  replace "$DEPLOY" "      - id: $id"$'\n' "      - id: not_$id"$'\n'
  rejects "missing id $id" "step '$id' is missing"
done
for id in setup-node install checks record migrate deploy_start deploy smoke; do
  fixture
  drop_gate "$id"
  rejects "ungated $id" "step '$id' lacks exactly"
done
fixture
replace "$DEPLOY" "      - id: deploy"$'\n'"$GATE" "      - id: deploy"$'\n'"        if: steps.fresh.outputs.fresh == 'true' || always()"
rejects "widened gate" "step 'deploy' lacks exactly"
fixture
start=$'      - id: deploy_start\n'"$GATE"$'\n        run: echo "started=true" >> "$GITHUB_OUTPUT"\n'
replace "$DEPLOY" "$start" ''
replace "$DEPLOY" '      - id: smoke' "$start      - id: smoke"
rejects "deploy_start after deploy" "steps must be exactly, in order"
fixture
replace "$DEPLOY" 'echo "started=true" >> "$GITHUB_OUTPUT"' 'echo ready'
rejects "no started marker" "does not write started=true"
fixture
replace "$DEPLOY" 'echo "started=true" >> "$GITHUB_OUTPUT"' 'echo "started=true" >> "$GITHUB_OUTPUT"; npx wrangler deploy'
rejects "wrangler in deploy_start" "step 'deploy_start' calls wrangler"
fixture
replace "$DEPLOY" '      - id: install' $'      - id: sneak\n        run: npx wrangler deploy\n      - id: install'
rejects "extra step" "steps must be exactly"
fixture
printf '      - run: echo unnamed\n' >>"$DEPLOY"
rejects "extra step without id" "steps must be exactly"

# --- rollback condition and body ---
for condition in "failure()" "always()" "steps.deploy_start.outputs.started == 'true'" \
  "failure() && steps.deploy.outputs.started == 'true'" "failure() && steps.deploy_start.outputs.started == 'true' && false"; do
  fixture
  replace "$DEPLOY" "$ROLLBACK_IF" "        if: $condition"
  rejects "rollback if $condition" "step 'rollback' lacks exactly"
done
fixture
replace "$DEPLOY" 'run: scripts/deploy-rollback rollback api=workers/api/wrangler.jsonc' 'run: echo skipped'
rejects "rollback without the script" "does not run scripts/deploy-rollback"
fixture
replace "$DEPLOY" 'run: scripts/deploy-rollback rollback api=workers/api/wrangler.jsonc' \
  'run: scripts/deploy-rollback rollback api=workers/api/wrangler.jsonc || true'
rejects "masked rollback" "step 'rollback' differs"

# --- suppressed failures (criterion 14) ---
for id in deploy smoke rollback migrate checks fresh record; do
  fixture
  add_to_step "$id" '        continue-on-error: true'
  rejects "continue-on-error on $id" "step '$id' has continue-on-error"
done
deploy_run='run: npx --no-install wrangler deploy --config workers/api/wrangler.jsonc'
for masked in "$deploy_run || true" "$deploy_run; true" "$deploy_run &" \
  $'run: |\n          set +e\n          npx --no-install wrangler deploy --config workers/api/wrangler.jsonc'; do
  fixture
  replace "$DEPLOY" "$deploy_run" "$masked"
  rejects "masked deploy: $masked" "step 'deploy' masks a failure"
done
for ignored in "$deploy_run | tee log" "run: if npx --no-install wrangler deploy --config workers/api/wrangler.jsonc; then echo; fi"; do
  fixture
  replace "$DEPLOY" "$deploy_run" "$ignored"
  rejects "ignored status: $ignored" "step 'deploy' differs"
done
fixture
add_to_step deploy '        shell: bash {0}'
rejects "custom shell on deploy" "step 'deploy' differs"
for status_function in 'always()' 'failure()'; do
  fixture
  replace "$DEPLOY" "      - id: smoke"$'\n'"$GATE" "      - id: smoke"$'\n'"        if: $status_function"
  rejects "$status_function outside rollback" "step 'smoke' uses always() or failure()"
done
fixture
replace "$DEPLOY" '      - id: install' $'      - id: install\n        env:\n          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}'
rejects "token exposed to npm ci" "step 'install' differs"
fixture
rm "$DEPLOY"
rejects "deploy.yml deleted" "missing"

# --- resource names and config refusals (criterion 8, §3.4) ---
for name in '"name": "spectral-api"' '"database_name": "spectral-prod"' '"bucket_name": "spectral-artifacts-prod"'; do
  fixture
  replace "$CONFIG" "$name" "${name/spectral-/other-}"
  rejects "unprefixed $name" "lacks the spectral- prefix"
done
fixture
replace "$CONFIG" ', "bucket_name": "spectral-artifacts-prod"' ''
rejects "R2 binding without a bucket name" "R2 bucket_name lacks"
fixture
replace "$CONFIG" '"workers_dev": true,' '"workers_dev": true, "env": {"x": {"name": "other", "r2_buckets": [{"bucket_name": "spectral-a"}]}},'
rejects "unprefixed env name" "env name lacks"
for setting in '"build": {"command": "x"}' '"routes": []' '"route": "a.example/*"' '"env": {"x": {"routes": [{"custom_domain": true}]}}'; do
  fixture
  replace "$CONFIG" '"workers_dev": true,' "\"workers_dev\": true, $setting,"
  rejects "config with $setting" "has a forbidden"
done
fixture
replace "$CONFIG" '"workers_dev": true,' '// comment'
rejects "unparseable config" "must be plain JSON"
fixture
printf 'name = "spectral-x"\n' >workers/api/wrangler.toml
rejects "TOML config" "TOML configs cannot be checked"
for file in .env workers/api/.dev.vars; do
  fixture
  echo 'A=1' >"$file"
  git add -f "$file"
  rejects "committed $file" "must not be committed"
done

# --- every wrangler config, however it is named or placed (B1) ---
# violate FILE KIND: write the real config with one violation to FILE.
VIOLATIONS='build routes route custom_domain name database_name bucket_name'
violate() {
  local file=$1 base="$ROOT/$CONFIG" filter
  case $2 in
    build) filter='.build = {command: "true"}' ;;
    routes) filter='.routes = []' ;;
    route) filter='.env.x.route = "a.example/*"' ;;
    custom_domain) filter='.triggers.custom_domain = true' ;;
    name) filter='.name = "other-worker"' ;;
    database_name) filter='.d1_databases[0].database_name = "other-db"' ;;
    bucket_name) filter='.r2_buckets[0].bucket_name = "other-bucket"' ;;
  esac
  mkdir -p "$(dirname "$file")"
  jq "$filter" "$base" >"$file"
}
message() {
  case $1 in
    build | routes | route | custom_domain) echo "has a forbidden \"$1\"" ;;
    name) echo 'name lacks the spectral- prefix' ;;
    database_name) echo 'D1 database_name lacks' ;;
    bucket_name) echo 'R2 bucket_name lacks' ;;
  esac
}

# Standard names at any depth.
for file in wrangler.json wrangler.jsonc workers/view/wrangler.jsonc experiments/a/b/c/wrangler.json; do
  for kind in $VIOLATIONS; do
    fixture
    violate "$file" "$kind"
    rejects "$file with $kind" "$file: $(message "$kind")"
  done
done
for file in wrangler.toml experiments/a/b/wrangler.toml; do
  fixture
  mkdir -p "$(dirname "$file")"
  echo 'name = "other"' >"$file"
  rejects "$file" "$file: use wrangler.jsonc"
done
fixture
violate node_modules/x/wrangler.jsonc name
passes "configs under node_modules are not ours"

# dev_script ARGS: add a package.json script running wrangler dev with ARGS.
dev_script() { replace package.json '"test": "vitest run"' "\"test\": \"vitest run\", \"x\": \"wrangler dev $1\""; }

# Configs under any other name, selected in package.json, in every spelling.
other=workers/api/local.jsonc
for form in "--config $other" "--config=$other" "-c $other" "-c$other" "-c=$other" \
  "--config $CONFIG --config $other" "--port 1 -c $other"; do
  for kind in $VIOLATIONS; do
    fixture
    violate "$other" "$kind"
    dev_script "$form"
    rejects "script $form with $kind" "$other: $(message "$kind")"
  done
done
fixture
cp "$CONFIG" "$other"
dev_script "--config $other"
passes "a selected config that satisfies the rules"
fixture
violate packages/core/other.json name
replace packages/core/package.json '"private": true,' '"private": true, "scripts": {"x": "wrangler dev -c ./other.json"},'
rejects "path relative to a workspace package" "packages/core/other.json: name lacks"
fixture
violate workers/api/types.jsonc build
replace package.json '"test": "vitest run"' "\"test\": \"vitest run\", \"x\": \"wrangler types -c workers/api/types.jsonc\""
rejects "config selected by wrangler types" 'workers/api/types.jsonc: has a forbidden "build"'

# Selected by deploy.yml: the workflow shape fails too, but the config is checked.
deploy_run='wrangler deploy --config workers/api/wrangler.jsonc'
for form in "--config $other" "--config=$other" "-c $other"; do
  for kind in $VIOLATIONS; do
    fixture
    violate "$other" "$kind"
    replace "$DEPLOY" "$deploy_run" "wrangler deploy $form"
    rejects "deploy.yml $form with $kind" "$other: $(message "$kind")"
  done
done
fixture
violate "$other" name
replace "$DEPLOY" 'record api=workers/api/wrangler.jsonc' "record api=$other"
rejects "deploy.yml deploy-rollback target" "$other: name lacks"

# Selections that cannot be checked are refused.
fixture
dev_script "--config workers/api/nope.jsonc"
rejects "missing selected config" "does not exist"
fixture
cp "$CONFIG" "$TMP/outside.jsonc"
dev_script "--config ../outside.jsonc"
rejects "config outside the repository" "not a repository file"
fixture
cp "$CONFIG" workers/api/ignored.jsonc
echo 'ignored.jsonc' >>.gitignore
dev_script "--config workers/api/ignored.jsonc"
rejects "ignored selected config" "not a repository file"
fixture
echo 'name = "other"' >workers/api/local.toml
dev_script "--config workers/api/local.toml"
rejects "selected TOML config" "must be .json or .jsonc"
fixture
dev_script "--config"
rejects "dangling --config" "--config without a path"
for flag in "--c $other" "--c=$other" "--name other" "--routes a.example" "--cwd workers" "-vc $other" "--env-file x"; do
  fixture
  cp "$CONFIG" "$other"
  dev_script "$flag"
  rejects "dev flag $flag" "script 'x'"
done
fixture
replace package.json '"test": "vitest run"' "\"test\": \"vitest run\", \"x\": \"wr''angler dev --config $other\""
rejects "quoted wrangler" "may only run"

# --- security-header module (§3.5, B2) ---
H=workers/api/src/headers.ts
DEFINE='export function withSecurityHeaders() {}'
module() { # module FILE LINE...
  mkdir -p "$(dirname "$1")"
  local file=$1
  shift
  printf '%s\n' "$@" >"$file"
}

# Every form of import, re-export and import(), in various layouts.
forms=(
  'import { flag } from "./flags";'
  $'import { flag } from\n  "./flags";'
  $'import {\n  flag,\n} from\n\n  \'./flags\';'
  $'import { flag }\nfrom /* why */\n"./flags";'
  $'/* don\'t "quote */ import { flag } from "./flags"; // it\'s here'
  $'const csp = "https://*"; import { flag } from "./flags"; /* x */'
  'import flag from "./flags.js";'
  'import * as f from "./flags";'
  'import type { Flag } from "./flags";'
  'import "./flags";'
  $'import\n"./flags";'
  'export * from "./flags";'
  $'export * as f from\n"./flags";'
  $'export {\n  flag\n} from\n  "./flags";'
  'const f = await import("./flags");'
  $'const f = await import(\n  "./flags"\n);'
  'const f = await import(`./flags`);'
  'const f = require("./flags");'
  'import { c } from "../src/flags/client";'
  'import { c } from "./feature-flag";'
  'import { c } from "./my flags/client";'
  $'import { OpenFeature } from\n"@openfeature/server-sdk";'
  'const p = await import("posthog-node");'
  'import { PostHogProvider } from "@posthog/openfeature-node-provider";'
  'export { c } from "@spectral/flags";'
)
for form in "${forms[@]}"; do
  fixture
  module "$H" "$form" "$DEFINE"
  rejects "header module: $form" "imports the flag client"
done
for form in 'const f = await import(name);' $'const f = await import(\n  base + name\n);' \
  'const f = await import(`./${name}`);' 'const f = require(name);' 'const f = await import(/* x */ name);'; do
  fixture
  module "$H" "$form" "$DEFINE"
  rejects "header module: $form" "computed import()"
done
fixture
module "$H" "import { f } from \"./fl${BS}u0061gs\";" "$DEFINE"
grep -qF "fl${BS}u0061gs" "$H" || not_ok "fixture: the escape was not written"
rejects "escaped specifier" "escaped import specifier"

# Through intermediate modules.
fixture
module "$H" 'import { f } from "./helper";' "$DEFINE"
module workers/api/src/helper.ts 'export { f } from' '  "./flags";'
rejects "one hop to a flag module" "imports the flag client"
fixture
module "$H" 'import { f } from "./a.js";' "$DEFINE"
module workers/api/src/a.ts 'export * from "./rollout";'
module workers/api/src/rollout/index.ts 'import { PostHog } from' '"posthog-node";'
rejects "two hops through a directory index to posthog" "imports the flag client"
fixture
module "$H" 'import { f } from "@spectral/core";' "$DEFINE"
module packages/core/src/index.ts 'export * from "./gate";'
module packages/core/src/gate.ts 'import { OpenFeature } from "@openfeature/server-sdk";'
rejects "through a workspace package" "imports the flag client"
fixture
module "$H" 'import { f } from "@spectral/core/gate";' "$DEFINE"
module packages/core/gate.ts 'await import("posthog-node");'
rejects "through a workspace subpath" "imports the flag client"

# The module is found however its definition is written.
for definition in $'export function\n  withSecurityHeaders() {}' $'export const\n  withSecurityHeaders = () => {};' \
  $'export async function\nwithSecurityHeaders() {}' $'function wrap() {}\nexport {\n  wrap as\n  withSecurityHeaders,\n};' \
  'handlers.withSecurityHeaders = () => {};'; do
  fixture
  module "$H" 'import { flag } from "./flags";' "$definition"
  rejects "definition: $definition" "imports the flag client"
done

# No false alarms.
fixture
module "$H" 'import { csp } from "./csp";' 'const s = "https://*.example/ flags are not used here";' "$DEFINE"
module workers/api/src/csp.ts 'import { f } from "./headers";' "export const csp = \"default-src 'none'\";" \
  'const m = await import("./headers");'
module workers/api/src/flags.ts 'import "posthog-node";'
module workers/api/src/index.ts 'import { withSecurityHeaders } from "./headers";' 'import { flag } from "./flags";'
passes "flags used elsewhere, a cycle, and a header module without them"

cd "$ROOT" || exit 1
echo "deploy-guard.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
