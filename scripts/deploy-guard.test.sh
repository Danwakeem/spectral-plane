#!/usr/bin/env bash
# Each fixture is a copy of the real workflow and configs with one violation;
# the guard must pass the copy and fail every violation, naming it.
#
# The guard runs take most of the time, so they run in parallel (T-0030). First,
# in order, each case builds its own fixture and 'passes' or 'rejects' queues
# it. Then the workers run the guard on the queue and only record what it did.
# Last, this shell judges every queued case in order: each needs exactly one
# well-formed result whose checksum matches, and the total must be
# EXPECTED_CHECKS. This catches results that are lost, damaged or misfiled by
# accident, not ones forged to be consistent.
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
RERUN=.github/workflows/rerun.yml
CONFIG=workers/api/wrangler.jsonc
VIEW_CONFIG=workers/view/wrangler.jsonc
ASSETS=workers/view/assets
SDK_DIR=$ASSETS/_sdk/@ui-sdk/web@1.0.0
BS=$(printf '%b' '\0134') # one backslash, for the escape fixtures
GATE="        if: steps.fresh.outputs.fresh == 'true'"
ROLLBACK_IF="        if: failure() && steps.deploy_start.outputs.started == 'true'"
# Raise or lower this with the cases: it fails a run that silently skips some.
EXPECTED_CHECKS=723
MAX_WORKERS=8

passed=0
failed=0
out=''
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}

# The unmodified copy, built once; every fixture starts as a copy of it.
build_template() {
  local t=$TMP/template
  mkdir -p "$t/.github/workflows" "$t/workers/api/src" "$t/packages/core"
  cp "$ROOT/$DEPLOY" "$ROOT/$CI" "$ROOT/$RERUN" "$t/.github/workflows/"
  cp "$ROOT/$CONFIG" "$t/$CONFIG"
  mkdir -p "$t/workers/view/src"
  cp "$ROOT/$VIEW_CONFIG" "$t/$VIEW_CONFIG"
  cp "$ROOT"/workers/view/src/*.ts "$t/workers/view/src/"
  # The real _headers, with a small stand-in for the vendored tree.
  mkdir -p "$t/$SDK_DIR/browser"
  cp "$ROOT/$ASSETS/_headers" "$t/$ASSETS/"
  echo 'export {};' >"$t/$SDK_DIR/browser/web.js"
  echo licence >"$t/$SDK_DIR/LICENSE"
  echo notice >"$t/$SDK_DIR/NOTICE"
  cp "$ROOT/workers/api/src/index.ts" "$t/workers/api/src/"
  cp "$ROOT/package.json" "$ROOT/.gitignore" "$t/"
  cp "$ROOT/packages/core/package.json" "$t/packages/core/"
  git init --quiet "$t"
}
build_template || exit 1
mkdir "$TMP/queued" "$TMP/out" "$TMP/reports" || exit 1

# A new repository for the next case. Earlier ones stay: they have yet to run.
fixtures=0
repo=''
fixture() {
  fixtures=$((fixtures + 1))
  repo=$TMP/$fixtures/repo
  mkdir "$TMP/$fixtures" && cp -R "$TMP/template" "$repo" && cd "$repo" || exit 1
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

kinds=()
labels=()
entries=()
wanted=()
unwanted=()
# The guard runs later, on the fixture as it is now. Leaving it keeps later
# commands from changing a queued case.
queue() { # queue KIND LABEL [MESSAGE [ABSENT]]
  kinds+=("$1")
  labels+=("$2")
  entries+=("${#entries[@]}:$repo") # unique, also when cases share a fixture
  wanted+=("${3-}")
  unwanted+=("${4-}")
  cd "$TMP/queued" || exit 1
}

passes() { queue passes "$1"; }

# rejects LABEL MESSAGE [ABSENT]: the guard fails, says MESSAGE and not ABSENT.
rejects() { queue rejects "$@"; }

# checksum STATUS ENTRY <OUTPUT: what a worker records about the queue entry it
# ran, and the parent recomputes for the case it judges, so that a result filed
# under another case does not match.
checksum() { { printf '%s\n%s\n' "$1" "$2"; cat; } | cksum; }

# run_worker N: every workers-th case from N. It judges nothing. 125 means the
# guard was never started. Its record is 'INDEX STATUS CRC SIZE'.
run_worker() {
  local i entry status output
  for ((i = $1; i < ${#labels[@]}; i += workers)); do
    entry=${entries[i]}
    output=$({ cd "${entry#*:}" || exit 125; exec "$BASH" "$HERE/deploy-guard" .; } 2>&1)
    status=$?
    printf '%s' "$output" >"$TMP/out/$i"
    echo "$i $status $(printf '%s' "$output" | checksum "$status" "$entry")" >>"$TMP/reports/$1"
  done
}

# An exit status from 0 to 124: the guard ran to its own end.
COMPLETED='^([0-9]|[1-9][0-9]|1[01][0-9]|12[0-4])$'

# judge I STATUS: the verdict on one case. STATUS is compared only as text, so
# no failed comparison can lead to a pass.
judge() {
  local label=${labels[$1]} want=${wanted[$1]} absent=${unwanted[$1]}
  if [[ ! $2 =~ $COMPLETED ]]; then
    not_ok "$label: the guard did not run to completion (exit $2)"
  elif [ "${kinds[$1]}" = passes ]; then
    if [ "$2" = 0 ]; then passed=$((passed + 1)); else not_ok "$label: should pass"; fi
  elif [ "$2" = 0 ]; then
    not_ok "$label: guard passed a violation"
  elif [[ $out != *"$want"* ]]; then
    not_ok "$label: output lacks '$want'"
  elif [[ -n $absent && $out == *"$absent"* ]]; then
    not_ok "$label: output has '$absent'"
  else
    passed=$((passed + 1))
  fi
}

run_queued() {
  local cpus w i status line report pids=() reports=() statuses=() sums=()
  # A whole record: a case number, an exit status from 0 to 255 and cksum's two
  # numbers, none zero-padded.
  local number='(0|[1-9][0-9]{0,9})'
  local record="^(0|[1-9][0-9]{0,3}) ([0-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5]) ($number $number)\$"
  cpus=$(getconf _NPROCESSORS_ONLN 2>/dev/null)
  [[ $cpus =~ ^[1-9][0-9]{0,3}$ ]] || cpus=1
  workers=$((cpus < MAX_WORKERS ? cpus : MAX_WORKERS))
  echo "deploy-guard.test: running ${#labels[@]} cases, $workers at a time ($cpus CPUs)"
  trap 'kill "${pids[@]}" 2>/dev/null; exit 130' HUP INT TERM
  for ((w = 0; w < workers; w++)); do
    run_worker "$w" &
    pids+=("$!")
  done
  for w in "${!pids[@]}"; do
    wait "${pids[w]}"
    status=$?
    out=''
    [ "$status" -eq 0 ] || not_ok "worker $w stopped early (exit $status)"
  done
  trap - HUP INT TERM

  for w in "${!pids[@]}"; do
    report=$TMP/reports/$w
    [ -f "$report" ] || continue
    # As bytes first: 'read' drops NULs, and a cut record has no newline.
    out=''
    # shellcheck disable=SC2094 # both sides only read the report
    if ! LC_ALL=C tr -cd '0-9 \n' <"$report" | cmp -s - "$report"; then
      not_ok "worker $w's report has bytes that no record has"
      continue
    elif [ -s "$report" ] && ! [ "$(tail -c 1 "$report" | wc -l)" -eq 1 ]; then
      not_ok "worker $w left an unfinished record"
      continue
    fi
    while IFS= read -r line; do
      if [[ $line =~ $record ]]; then
        i=${BASH_REMATCH[1]}
        reports[i]=$((${reports[i]-0} + 1))
        statuses[i]=${BASH_REMATCH[2]}
        sums[i]=${BASH_REMATCH[3]}
      else
        out=$line
        not_ok "worker $w wrote a malformed record"
      fi
    done <"$report"
  done
  for i in "${!reports[@]}"; do
    out=''
    [ -n "${labels[i]+set}" ] || not_ok "a result for case $i, which does not exist"
  done
  for i in "${!labels[@]}"; do
    out=''
    [ ! -f "$TMP/out/$i" ] || out=$(<"$TMP/out/$i")
    if [ "${reports[i]-0}" != 1 ]; then
      not_ok "${labels[i]}: ${reports[i]-0} results, expected 1"
    elif [ ! -f "$TMP/out/$i" ]; then
      not_ok "${labels[i]}: its output is missing"
    elif [ "$(checksum "${statuses[i]}" "${entries[i]}" <"$TMP/out/$i")" != "${sums[i]}" ]; then
      not_ok "${labels[i]}: its result differs from what the worker recorded, or is another case's"
    else
      judge "$i" "${statuses[i]}"
    fi
  done
}

fixture
passes "unmodified copy"

# What a YAML parser sees matches the guarded shape: the guard compares text, so
# this checks the text means what it looks like.
parsed=$(ruby -ryaml -e '
  YAML.safe_load(File.read(ARGV[0]))["jobs"]["deploy-prod"]["steps"].each do |step|
    puts [step["id"], step["if"] || "-"].join(" | ")
  end' "$ROOT/$DEPLOY" 2>&1)
fresh="steps.fresh.outputs.fresh == 'true'"
expected="checkout | -
fresh | -
skipped-note | steps.fresh.outputs.fresh != 'true'
setup-node | $fresh
install | $fresh
build | $fresh
checks | $fresh
record | $fresh
migrate | $fresh
deploy_start | $fresh
deploy | $fresh
smoke | $fresh
rollback | failure() && steps.deploy_start.outputs.started == 'true'"
if [ "$parsed" = "$expected" ]; then
  passed=$((passed + 1))
else
  out=$parsed
  not_ok "parsed deploy.yml: step ids and conditions"
fi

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
replace "$CI" 'run: scripts/work-check lint' 'run: npx wrangler deploy'
rejects "deploy from CI" "only deploy.yml may reference 'wrangler'"
fixture
replace "$CI" 'run: scripts/work-check lint' 'run: echo ${{ secrets.CLOUDFLARE_API_TOKEN }}'
rejects "secret in CI" "only deploy.yml may reference 'secrets'"

# --- the re-run workflow, and no other writer of Actions (T-0259) ---
SHAPE="$RERUN: differs from its required content"
# Each line: what is replaced in rerun.yml, and with what.
rerun_case() { # rerun_case LABEL FROM TO [MESSAGE]
  fixture
  replace "$RERUN" "$2" "$3"
  rejects "rerun.yml: $1" "${4-$SHAPE}"
}
rerun_case "a further permission" '  actions: write' $'  actions: write\n  issues: write'
rerun_case "contents: write" 'contents: read' 'contents: write'
rerun_case "write-all" $'permissions:\n  actions: write\n  contents: read\n  pull-requests: read' 'permissions: write-all'
rerun_case "job permissions" '    timeout-minutes: 5' $'    timeout-minutes: 5\n    permissions: write-all'
rerun_case "pull_request_target" '  issue_comment:' '  pull_request_target:' "$RERUN: uses pull_request_target"
rerun_case "another trigger" 'on:'$'\n' $'on:\n  workflow_dispatch:\n'
rerun_case "edited comments" 'types: [created]' 'types: [created, edited]'
rerun_case "anyone's comment" " && github.event.comment.author_association == 'OWNER'" ''
rerun_case "a ref from the event" '          persist-credentials: false' $'          persist-credentials: false\n          ref: refs/pull/${{ github.event.issue.number }}/head'
rerun_case "the comment in a shell line" 'run: scripts/rerun-failed' 'run: scripts/rerun-failed ${{ github.event.comment.body }}'

# Each replaces work-check.yml's permissions block.
CI_PERMISSIONS=$'permissions:\n  contents: read'
for block in $'permissions:\n  contents: read\n  actions: write' $'permissions:\n  "actions": \'write\'' \
  'permissions: {contents: read, actions: write}' 'permissions: write-all' $'permissions:\n  actions:\n    write' \
  $'permissions:\n  contents: read\n  actions: &w write' 'permissions: {"actions":write}' \
  'permissions: {"contents":read,"actions":"write"}'; do
  fixture
  replace "$CI" "$CI_PERMISSIONS" "$block"
  rejects "work-check.yml with $block" "$CI: only $RERUN may hold actions: write"
done
fixture
replace "$CI" '    timeout-minutes: 15' $'    timeout-minutes: 15\n    permissions:\n      actions: write'
rejects "actions: write on a job of another workflow" "$CI: only $RERUN may hold actions: write"
fixture
replace "$CI" "$CI_PERMISSIONS"$'\n' ''
rejects "another workflow without a permissions block" "$CI: needs a top-level permissions block"
fixture
replace "$CI" "$CI_PERMISSIONS" "$CI_PERMISSIONS"$'\n  actions: read'
passes "actions: read in another workflow"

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
for id in fresh install build checks record migrate deploy_start deploy smoke rollback; do
  fixture
  replace "$DEPLOY" "      - id: $id"$'\n' "      - id: not_$id"$'\n'
  rejects "missing id $id" "step '$id' is missing"
done
for id in setup-node install build checks record migrate deploy_start deploy smoke; do
  fixture
  drop_gate "$id"
  rejects "ungated $id" "step '$id' lacks exactly"
done
fixture
replace "$DEPLOY" "      - id: deploy"$'\n'"$GATE" "      - id: deploy"$'\n'"        if: steps.fresh.outputs.fresh == 'true' || always()"
rejects "widened gate" "step 'deploy' lacks exactly"
fixture
start=$'      - id: deploy_start\n'"$GATE"$'\n        timeout-minutes: 1\n        run: echo "started=true" >> "$GITHUB_OUTPUT"\n'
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
ROLLBACK_RUN='run: scripts/deploy-rollback rollback view=workers/view/wrangler.jsonc api=workers/api/wrangler.jsonc'
replace "$DEPLOY" "$ROLLBACK_RUN" 'run: echo skipped'
rejects "rollback without the script" "does not run scripts/deploy-rollback"
fixture
replace "$DEPLOY" "$ROLLBACK_RUN" "$ROLLBACK_RUN || true"
rejects "masked rollback" "step 'rollback' differs"

# --- both Workers are recorded, deployed and rolled back (Task B) ---
for run in 'run: scripts/deploy-rollback rollback api=workers/api/wrangler.jsonc' \
  'run: scripts/deploy-rollback rollback view=workers/view/wrangler.jsonc' \
  'run: scripts/deploy-rollback rollback api=workers/api/wrangler.jsonc view=workers/view/wrangler.jsonc'; do
  fixture
  replace "$DEPLOY" "$ROLLBACK_RUN" "$run"
  rejects "rollback targets: $run" "step 'rollback' differs"
done
for output in api view; do
  fixture
  name=$(printf '%s' "$output" | tr '[:lower:]' '[:upper:]')_VERSION
  replace "$DEPLOY" "          $name: \${{ steps.record.outputs.${output}_version }}"$'\n' ''
  rejects "rollback without $name" "step 'rollback' differs"
done
fixture
replace "$DEPLOY" 'steps.record.outputs.view_version' 'steps.record.outputs.api_version'
rejects "view rolled back to the api's version" "step 'rollback' differs"
RECORD_RUN='run: scripts/deploy-rollback record api=workers/api/wrangler.jsonc view=workers/view/wrangler.jsonc'
for run in 'run: scripts/deploy-rollback record api=workers/api/wrangler.jsonc' \
  'run: scripts/deploy-rollback record view=workers/view/wrangler.jsonc' "$RECORD_RUN || true"; do
  fixture
  replace "$DEPLOY" "$RECORD_RUN" "$run"
  rejects "record: $run" "step 'record' differs"
done
API_DEPLOY='          npx --no-install wrangler deploy --config workers/api/wrangler.jsonc'
VIEW_DEPLOY='          npx --no-install wrangler deploy --config workers/view/wrangler.jsonc'
for line in "$API_DEPLOY" "$VIEW_DEPLOY"; do
  fixture
  replace "$DEPLOY" "$line"$'\n' ''
  rejects "deploy without: $line" "step 'deploy' differs"
  fixture
  replace "$DEPLOY" "$line" "$line || true"
  rejects "masked: $line" "step 'deploy' masks a failure"
done
fixture
replace "$DEPLOY" "$API_DEPLOY"$'\n'"$VIEW_DEPLOY" "$VIEW_DEPLOY"$'\n'"$API_DEPLOY"
rejects "viewer deployed before the api it binds to" "step 'deploy' differs"

# --- suppressed failures (criterion 14) ---
for id in deploy smoke rollback migrate checks fresh record; do
  fixture
  add_to_step "$id" '        continue-on-error: true'
  rejects "continue-on-error on $id" "step '$id' has continue-on-error"
done
deploy_run='          npx --no-install wrangler deploy --config workers/api/wrangler.jsonc'
for masked in "$deploy_run || true" "$deploy_run; true" "$deploy_run &" "          set +e"$'\n'"$deploy_run"; do
  fixture
  replace "$DEPLOY" "$deploy_run" "$masked"
  rejects "masked deploy: $masked" "step 'deploy' masks a failure"
done
for ignored in "$deploy_run | tee log" "          if npx --no-install wrangler deploy --config workers/api/wrangler.jsonc; then echo; fi"; do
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
  # A copy of the API config without its assets: only the two real configs may serve them.
  jq "del(.assets) | $filter" "$base" >"$file"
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
jq 'del(.assets, .durable_objects, .migrations, .ai)' "$CONFIG" >"$other"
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
cp "$CONFIG" ../outside.jsonc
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
  jq 'del(.assets)' "$CONFIG" >"$other"
  dev_script "$flag"
  rejects "dev flag $flag" "script 'x'"
done
fixture
replace package.json '"test": "vitest run"' "\"test\": \"vitest run\", \"x\": \"wr''angler dev --config $other\""
rejects "quoted wrangler" "may only run"

# --- time budget: every step capped, rollback window reserved ---
# cap ID: the timeout line of one step, with its neighbours.
cap_of() { grep -A2 "^      - id: $1\$" "$DEPLOY" | grep -m1 'timeout-minutes'; }
for id in checkout fresh skipped-note setup-node install build checks record migrate deploy_start deploy smoke rollback; do
  fixture
  block=$(awk -v id="$id" '/^      - /{on = ($0 == "      - id: " id)} on' "$DEPLOY")
  line=$(cap_of "$id")
  replace "$DEPLOY" "$block" "${block/"$line"$'\n'/}"
  rejects "no timeout on $id" "step '$id' has no timeout-minutes"
done
fixture
replace "$DEPLOY" '        timeout-minutes: 2' '        timeout-minutes: ${{ vars.T }}'
rejects "computed step cap" "step 'checkout' has no timeout-minutes"
# Steps through smoke are capped at 33 and rollback at 5; margin 2.
for job in 39 38 20; do
  fixture
  replace "$DEPLOY" '    timeout-minutes: 40' "    timeout-minutes: $job"
  rejects "job limit $job" "time budget: steps through smoke plus rollback cap 38 min, plus 2 min margin, exceeds the job's $job min"
done
fixture
replace "$DEPLOY" '    timeout-minutes: 40' '    timeout-minutes: 41'
rejects "job limit 41 differs from the required header" "differ from the required header"
rejects "job limit 41 is within budget" "differ from the required header" "time budget"
fixture
replace "$DEPLOY" $'        timeout-minutes: 5\n        run: npm ci' $'        timeout-minutes: 9\n        run: npm ci'
rejects "a step cap that breaks the budget" "time budget: steps through smoke plus rollback cap 42 min"
fixture
replace "$DEPLOY" $'      - id: rollback\n        if: failure() && steps.deploy_start.outputs.started == \'true\'\n        timeout-minutes: 5' \
  $'      - id: rollback\n        if: failure() && steps.deploy_start.outputs.started == \'true\'\n        timeout-minutes: 9'
rejects "a rollback cap that breaks the budget" "time budget: steps through smoke plus rollback cap 42 min"
fixture
replace "$DEPLOY" '    timeout-minutes: 40'$'\n' ''
rejects "no job limit" "the job needs one timeout-minutes"

# --- security-header module: allowlist (§3.5) ---
H=workers/view/src/security-headers.ts
C=workers/view/src/header-constants.ts
module() { # module FILE LINE...
  mkdir -p "$(dirname "$1")"
  local file=$1
  shift
  printf '%s\n' "$@" >"$file"
}
# The layout the viewer's header module must take: the real module and constants (their page policy is pinned too,
# T-0128), with the extra lines after the module's one import.
headers() { # headers EXTRA_LINE...
  { head -n 4 "$ROOT/$H"; printf '%s\n' "$@"; tail -n +5 "$ROOT/$H"; } >"$H.new" && mv "$H.new" "$H"
  cp "$ROOT/$C" "$C"
}

fixture
headers
replace workers/view/src/index.ts 'import "@spectral/core/log-guard";' 'import "@spectral/core/log-guard";'$'\n''import { other } from "./other";'
module workers/view/src/other.ts 'import "some-package";'
passes "header module, its constants, and a caller that also imports other modules"

fixture
headers 'const f = await import("./o" + "ther.mjs");'
module workers/view/src/other.mjs 'export const enabled = true;'
rejects "concatenated import()" "line uses import, require or from"

fixture
headers "import f from \"${BS}u0073ome-package\";"
grep -qF "${BS}u0073ome" "$H" || not_ok "fixture: the escape was not written"
rejects "Unicode-escaped specifier" "backslashes (escape sequences) are not allowed"

fixture
headers 'import { x } from "./other";'
module workers/view/src/other.ts 'export const x = 1;'
rejects "import outside the allowlist" "'./other' is not on the import allowlist"

# The constants depend on nothing at all, not even themselves.
for form in 'import { CSP as again } from "./header-constants";' 'export { CSP as again } from "./header-constants";'; do
  fixture
  headers
  printf '%s\n' "$form" >>"$C"
  rejects "constants: $form" "$C: header module closure: this file may not depend on any module"
done

# The viewer cannot lose or move its header module.
fixture
rm "$H"
rejects "no header module" "$H: missing"
fixture
mv "$H" workers/view/src/headers.ts
rejects "moved header module" "$H: missing"

fixture
headers
printf 'import { x } from "./other";\n' >>"$C"
rejects "transitive import outside the allowlist" "$C: header module closure: './other' is not on the import allowlist"
fixture
headers
printf 'export { x } from "../../api/src/x";\n' >>"$C"
rejects "transitive re-export outside the allowlist" "is not on the import allowlist"
fixture
headers
printf 'export const load = () => import("./header-constants");\n' >>"$C"
rejects "transitive dynamic import" "$C: header module closure: line uses"

# Everything that is not the canonical static form fails, whatever it names.
for form in 'const f = await import("./header-constants");' 'const f = await import(name);' \
  'const f = require("./header-constants");' 'import "./header-constants";' 'import * as c from "./header-constants";' \
  'import c from "./header-constants";' 'export * from "./header-constants";' $'import {\n  CSP as c\n} from "./header-constants";' \
  $'import { CSP as c } from\n  "./header-constants";' 'import { x } from "some-package";' 'import { x } from "node:fs";' \
  'import { x } from "@spectral/core";' $'/*\n// */ const f = await import("./header-constants");' \
  $'/*\n// **/ const f = await import("./header-constants");'; do
  fixture
  headers "$form"
  rejects "header module: $form" "line uses import, require or from"
done
for form in 'import { x } from "./other";' 'import { x } from "../src/other";' 'import { y } from "../../api/src/other";'; do
  fixture
  headers "$form"
  rejects "header module: $form" "is not on the import allowlist"
done
fixture
headers 'const t = `x`;'
rejects "template literal" "template literals are not allowed"
for bytes in '\0342\0200\0250' '\015' '\0303\0251'; do
  fixture
  headers "// note$(printf '%b' "$bytes")const x = 1;"
  rejects "non-ASCII or CR bytes $bytes" "only printable ASCII"
done
fixture
headers
module workers/view/src/header-constants.js 'import "some-package";'
rejects "a second file answering the specifier" "$C: header module closure: ambiguous"
fixture
headers
module workers/view/src/security-headers.tsx 'export const x = 1;'
rejects "a second file answering for the header module" "$H: header module closure: ambiguous"
fixture
headers
module workers/view/src/header-constants.test.ts 'import { expect } from "vitest";'
passes "an adjacent test file is not ambiguous"
fixture
headers
rm "$C"
ln -s ../../api/src/x.ts "$C"
rejects "symlinked constants" "not a regular file"

# The function cannot be defined anywhere else, however it is written.
for definition in 'export function withSecurityHeaders() {}' 'export const h = { withSecurityHeaders() {} };' \
  $'export const\n  withSecurityHeaders = 1;' 'import { withSecurityHeaders } from "./elsewhere";'; do
  fixture
  module workers/api/src/headers.ts "$definition"
  rejects "defined or taken from elsewhere: $definition" "must be defined in workers/view/src/security-headers.ts"
done

# --- the viewer's page policy (T-0128): the settled CSP, the two favicon addresses, every page answer through the function ---
PAGE_SRC=workers/view/src/index.ts
PAGE_POLICY="page policy:"
fixture
passes "the page policy as settled"
for change in "\"img-src data: blob: {sdk} {images}\"|\"img-src data: blob: {sdk} {images} https://x.example\"" \
  "\"img-src data: blob: {sdk} {images}\"|\"img-src data: blob: {sdk} {images} *\"" \
  "\"img-src data: blob: {sdk} {images}\"|\"img-src data: blob: {sdk} {images} https:\"" \
  "\"connect-src {state}\"|\"connect-src {state} https://x.example\"" \
  "\"script-src 'unsafe-inline' {sdk}\"|\"script-src 'unsafe-inline' 'unsafe-eval' {sdk}\"" \
  "  \"object-src 'none'\",|" \
  "  \"sandbox allow-scripts\",|" \
  "\"default-src 'none'\"|\"default-src *\""; do
  fixture
  replace "$C" "${change%%|*}" "${change#*|}"
  rejects "CSP changed: ${change#*|}" "$C: $PAGE_POLICY the CSP directives differ"
done
fixture
replace "$C" ' + " " + FAVICON_SVG_SOURCE);' ' + " " + FAVICON_SVG_SOURCE + " {sdk}");'
rejects "PAGE_CSP widened" "$C: $PAGE_POLICY the page policy (img-src"
fixture
replace "$C" 'export const PAGE_CSP = CSP.replace' 'export const PAGE_CSP = CSP.replaceAll("{sdk}", "*").replace'
rejects "PAGE_CSP rewritten" "$C: $PAGE_POLICY the page policy (img-src"
for expansion in 'SDK_SOURCE, sources("/_sdk/")|SDK_SOURCE, "*"|the sdk expansion' \
  'STATE_SOURCE, sources("/s/")|STATE_SOURCE, "*"|the state expansion' \
  'IMAGE_SOURCE, sources("/i/")|IMAGE_SOURCE, sources("/")|the image expansion' \
  '" " + siteOrigin + path|" " + siteOrigin + "/"|the origins a source names'; do
  fixture
  replace workers/view/src/security-headers.ts "${expansion%%|*}" "$(cut -d'|' -f2 <<<"$expansion")"
  rejects "$(cut -d'|' -f3 <<<"$expansion") widened" "$H: $PAGE_POLICY $(cut -d'|' -f3 <<<"$expansion")"
done
fixture
replace "$C" 'export const IMAGE_SOURCE = "{images}";' 'export const IMAGE_SOURCE = "{images} *";'
rejects "the image placeholder widened" "$C: $PAGE_POLICY the image placeholder"
fixture
replace workers/view/src/security-headers.ts 'return secure(response, artifactOrigin, PAGE_CSP);' 'return secure(response, artifactOrigin, CSP);'
rejects "live-page function uses the plain policy" "$H: $PAGE_POLICY the live-page function"
fixture
replace "$PAGE_SRC" '(livePage ? withPageSecurityHeaders : withSecurityHeaders)(response' 'withSecurityHeaders(response'
rejects "a page answer that skips withPageSecurityHeaders" "$PAGE_SRC: $PAGE_POLICY every page answer going through withPageSecurityHeaders"
fixture
replace "$PAGE_SRC" 'const secured = site' 'const secured = response; void site'
rejects "a page answer that skips both functions" "$PAGE_SRC: $PAGE_POLICY the two header sets"
fixture
replace "$PAGE_SRC" 'origin: "https://" + found.hostname' 'origin: url.origin'
rejects "a domain's origin taken from the request" "$PAGE_SRC: $PAGE_POLICY a domain's origin"
fixture
replace "$PAGE_SRC" 'if (!own && !site) response = notFound();' 'if (!own && !site) response = await route(request, env);'
rejects "a host that is neither own nor a domain is served" "$PAGE_SRC: $PAGE_POLICY the host rule"
fixture
replace "$PAGE_SRC" '    return secured;' '    return response;'
rejects "the handler returns an unsecured answer" "$PAGE_SRC: $PAGE_POLICY the viewer's handler may return only"

# --- one way to log: console only in packages/core/src/log.ts ---
LOG=packages/core/src/log-guard.ts
fixture
module "$LOG" 'console.log("x"); console.error("y");'
module packages/core/src/inert-console.ts 'export default globalThis.console;'
module workers/view/test/x.test.mjs 'console.log(1);'
passes "console in the log module and in tests"
# shellcheck disable=SC2016 # literal source text
for form in 'console.log(request.url);' 'console . error(e);' 'const c = console; c.log(e);' 'const { warn } = console;' \
  'globalThis["console"].log(e);' 'globalThis.console?.info(e);' 'console[level](e);'; do
  for file in workers/view/src/index.ts workers/api/src/deep/x.ts packages/core/src/ids.ts workers/api/src/y.mjs; do
    fixture
    module "$file" "$form"
    rejects "$file: $form" "$file: only $LOG may use console"
  done
done
for form in "${BS}u0063onsole.log(e);" "globalThis[\"${BS}x63onsole\"].log(e);"; do
  fixture
  module workers/api/src/x.ts "$form"
  rejects "escaped: $form" "unicode and hex escapes are not allowed"
done
fixture
module packages/core/src/other-log.ts 'console.log(1);'
rejects "a second log module" "only $LOG may use console"

# --- the runtime control's footing: guard first in each entry, node:console aliased ---
FIRST='import "@spectral/core/log-guard";'
for entry in workers/api/src/index.ts workers/view/src/index.ts; do
  fixture
  replace "$entry" "$FIRST"$'\n' ''
  rejects "$entry without the guard" "$entry: the first import must be"
  for before in 'import { x } from "./x";' 'export * from "./x";' 'const x = 1;' $'/*\n// */ import "./x";'; do
    fixture
    replace "$entry" "$FIRST" "$before"$'\n'"$FIRST"
    rejects "$entry with code before the guard: $before" "$entry: the first import must be"
  done
  fixture
  replace "$entry" "$FIRST" "// $FIRST"
  rejects "$entry with the guard commented out" "$entry: the first import must be"
  fixture
  rm "$entry"
  rejects "no $entry" "$entry: the first import must be"
done
for config in "$CONFIG" "$VIEW_CONFIG"; do
  for filter in 'del(.alias)' 'del(.alias["node:console"])' 'del(.alias.console)' '.alias.console = "./x.ts"' '.main = "src/other.ts"'; do
    fixture
    jq "$filter" "$ROOT/$config" >"$config"
    rejects "$config: $filter" "$config: needs main src/index.ts"
  done
done

# --- the viewer's static assets (T-0019) ---
fixture
for name in a.mjs a.css a.woff2 a.js.map; do echo x >"$SDK_DIR/browser/$name"; done
passes "every allowed file type"

for name in index.html page.HTML a.htm icon.svg a.xhtml a.xml a.json a.wasm a.txt a.js.html a.JS README LICENSE.html \
  license noext .env.html .assetsignore; do
  fixture
  echo x >"$SDK_DIR/browser/$name"
  rejects "asset $name" "$SDK_DIR/browser/$name: only .js"
done
# Ignored files are uploaded all the same.
fixture
echo '*.html' >>.gitignore
echo x >"$SDK_DIR/ignored.html"
rejects "an ignored .html asset" "$SDK_DIR/ignored.html: only .js"
for name in index.html robots.txt favicon.js _redirects _worker.js .assetsignore; do
  fixture
  echo x >"$ASSETS/$name"
  rejects "outside _sdk/: $name" "$ASSETS/$name: the asset directory holds only _headers and _sdk/"
done
fixture
mkdir "$ASSETS/a" && echo x >"$ASSETS/a/x.js"
rejects "a directory beside _sdk/" "$ASSETS/a: the asset directory holds only"
fixture
ln -s LICENSE "$SDK_DIR/link.js"
rejects "a symlinked asset" "symlinks are not allowed in the asset directory"
fixture
mv "$ASSETS" workers/view/real && ln -s real "$ASSETS"
rejects "a symlinked asset directory" "$ASSETS: must be a directory"
fixture
rm -r "$ASSETS"
rejects "no asset directory" "$ASSETS: must be a directory"
fixture
rm "$ASSETS/_headers"
rejects "no _headers" "$ASSETS/_headers: differs"

HEADERS_DIFFER="$ASSETS/_headers: differs from the required /_sdk/* block"
# header_edit LABEL FROM TO
header_edit() {
  fixture
  replace "$ASSETS/_headers" "$2" "$3"
  rejects "_headers: $1" "$HEADERS_DIFFER"
}
header_edit "no ACAO" '  Access-Control-Allow-Origin: *'$'\n' ''
header_edit "no sandbox" 'sandbox; ' ''
header_edit "a looser sandbox" 'sandbox;' 'sandbox allow-scripts;'
header_edit "a looser default-src" "'none'" "'self'"
header_edit "no CORP" '  Cross-Origin-Resource-Policy: cross-origin'$'\n' ''
header_edit "no nosniff" $'\n''  X-Content-Type-Options: nosniff' ''
header_edit "another cache lifetime" '31536000' '60'
header_edit "a wider path" '/_sdk/*' '/*'
header_edit "an extra header" '  Cross-Origin' '  Set-Cookie: a=1'$'\n''  Cross-Origin'
header_edit "ACAO on /a/*" 'nosniff' $'nosniff\n/a/*\n  Access-Control-Allow-Origin: *'
header_edit "a detach rule" 'nosniff' $'nosniff\n/_sdk/x/*\n  ! Content-Security-Policy'
fixture
printf '\n' >>"$ASSETS/_headers"
rejects "_headers: an extra blank line" "$HEADERS_DIFFER"

for filter in '.assets.html_handling = "auto-trailing-slash"' '.assets.html_handling = "drop-trailing-slash"' \
  'del(.assets.html_handling)' '.assets.run_worker_first = false' '.assets.run_worker_first = ["/_sdk/*"]' \
  'del(.assets.run_worker_first)' '.assets.directory = "."' '.assets.directory = "src"' '.assets.binding = "FILES"' \
  '.assets.not_found_handling = "single-page-application"' 'del(.assets)' '.env.x.assets = .assets' '.site = {"bucket": "src"}'; do
  fixture
  jq "$filter" "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "viewer config: $filter" "$VIEW_CONFIG: assets must be exactly"
done
for filter in '.assets = {"directory": "src"}' '.site = {"bucket": "src"}' '.env.x.assets = {"directory": "src"}' \
  '.assets.html_handling = "auto-trailing-slash"' '.assets.run_worker_first = false' '.assets.directory = "."' \
  '.assets.binding = "FILES"' '.assets.not_found_handling = "single-page-application"' 'del(.assets)'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$CONFIG: assets must be exactly"
done
# The browser binding is the one that can cost money (T-0110): only exactly {"binding":"BROWSER"}, and never on the viewer.
for filter in '.browser = {"binding": "OTHER"}' '.browser = {"binding": "BROWSER", "remote": true}' '.browser = {}' \
  '.env.x.browser = {"binding": "SOMETHING"}' '.browser = "BROWSER"'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$CONFIG: browser must be exactly"
done
for filter in '.browser = {"binding": "BROWSER"}' '.env.x.browser = {"binding": "BROWSER"}'; do
  fixture
  jq "$filter" "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "viewer config: $filter" "$VIEW_CONFIG: browser must be exactly"
done
fixture
jq 'del(.browser)' "$ROOT/$CONFIG" >"$CONFIG"
passes "API config without the browser binding"
# Workers AI (T-0257): only exactly {"binding":"AI"}, only the API Worker's own, and no AI Gateway named in a config.
for filter in '.ai = {"binding": "OTHER"}' '.ai = {"binding": "AI", "remote": true}' '.ai = {"binding": "AI", "staging": true}' \
  '.env.x.ai = {"binding": "AI"}'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$CONFIG: ai must be exactly"
done
for filter in '.ai = {"binding": "AI"}' '.env.x.ai = {"binding": "AI"}'; do
  fixture
  jq "$filter" "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "viewer config: $filter" "$VIEW_CONFIG: ai must be exactly"
done
for filter in '.ai.gateway = {"id": "default"}' '.vars.AI_GATEWAY_ID = "x"' '.vars.MODEL_URL = "https://gateway.ai.cloudflare.com/v1"'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$CONFIG: names a gateway"
done
fixture
jq 'del(.ai)' "$ROOT/$CONFIG" >"$CONFIG"
passes "API config without the ai binding"

# The one Durable Object (T-0251): SQLite-backed, on the API Worker only. The unmodified copy passes (above).
for filter in 'del(.durable_objects)' 'del(.migrations)' \
  '.migrations[0] |= {tag, new_classes: .new_sqlite_classes}' '.migrations += [{"tag": "v2", "new_classes": ["X"]}]' \
  '.durable_objects.bindings += [{"name": "OTHER", "class_name": "Other"}]' '.migrations[0].new_sqlite_classes += ["Other"]' \
  '.durable_objects.bindings[0].script_name = "spectral-other"' \
  '.migrations += [{"tag": "v2", "deleted_classes": ["AgentChat"]}]' \
  '.migrations += [{"tag": "v2", "renamed_classes": [{"from": "AgentChat", "to": "Chat"}]}]' \
  '.exports = {"Other": {"type": "durable-object", "storage": "sqlite"}}' '.env.x.durable_objects = .durable_objects'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$CONFIG: Durable Objects must be exactly"
done
for filter in '.durable_objects = {"bindings": [{"name": "AGENT_CHAT", "class_name": "AgentChat", "script_name": "spectral-api"}]}' \
  '.migrations = [{"tag": "v1", "new_sqlite_classes": ["X"]}]' '.exports = {"X": {"type": "durable-object", "storage": "sqlite"}}'; do
  fixture
  jq "$filter" "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "viewer config: $filter" "$VIEW_CONFIG: only $CONFIG may declare Durable Objects"
done
# The built app is never committed (T-0107).
fixture
mkdir -p workers/api/app-dist
echo x >workers/api/app-dist/index.html
git add -f workers/api/app-dist/index.html
rejects "committed app build" "workers/api/app-dist: built output must not be committed"

# --- SDK-only headers appear in no Worker source ---
for line in 'h.set("Cross-Origin-Resource-Policy", "cross-origin");' 'const h = { "cross-origin-resource-policy": "x" };' \
  'h.set("Access-Control-Allow-Origin", "*");' 'h.set("Cache-Control", "public, max-age=31536000, immutable");' \
  "h.set(\"x\", \"sandbox; default-src 'none'\");"; do
  for file in workers/api/src/http.ts workers/view/src/index.ts packages/core/src/x.ts; do
    fixture
    mkdir -p "$(dirname "$file")"
    printf '%s\n' "$line" >>"$file"
    rejects "$file sets $line" "$file: names an SDK-only header or value"
  done
done
fixture
module workers/api/src/x.ts 'h.set("Cache-Control", "no-store"); h.set("X-Content-Type-Options", "nosniff");'
passes "headers both sets share"

# Access-Control-Allow-Origin is the viewer's /s/ header: its constants module may name it, no other file may.
fixture
headers
printf '%s\n' 'export const STATE_CORS: [string, string] = ["Access-Control-Allow-Origin", "*"];' >>"$C"
passes "header-constants.ts names Access-Control-Allow-Origin"
fixture
headers
printf '%s\n' 'export const STATE_CORS = "Access-Control-Allow-Origin";' >workers/view/src/state.ts
rejects "another viewer file names Access-Control-Allow-Origin" "workers/view/src/state.ts: names an SDK-only header or value"

# --- the artifact origin in both Workers (T-0022) ---
# The unmodified copy passes (above) with both vars on the production origin.
BAD_API="$CONFIG: vars.VIEW_BASE must be exactly \"https://speck.page\""
BAD_VIEW="$VIEW_CONFIG: vars.ARTIFACT_ORIGIN must be exactly \"https://speck.page\""
# set_origin CONFIG VAR FILTER: apply a jq filter to one var of one config.
set_origin() { jq ".vars.$2 $3" "$ROOT/$1" >"$1"; }

# Every other value is refused on the viewer only, the API only and both (where
# the two are equal, so only the comparison with the literal can refuse it).
for value in '= "https://speck.page\n"' '= "https://speck.page\r\n"' '= "\nhttps://speck.page"' '= " https://speck.page"' \
  '= "https://speck.page "' '= "https://speck.page\t"' '= "https://speck\n.page"' '= "https://speck.page\nhttps://speck.page"' \
  '= "https://speck.page\u0000"' '= "https://speck.page/"' '= "https://speck.page/a"' '= "https://speck.page:443"' \
  '= "HTTPS://SPECK.PAGE"' '= "http://speck.page"' '= "speck.page"' '= ""' \
  '= "https://256.0.0.1"' '= "https://127.1"' '= "https://example.org"' '= "https://www.speck.page"' \
  '= "https://spectral-view.spectral-plane.workers.dev"' \
  '= 1' '= true' '= null' '= ["https://speck.page"]' '= {"origin": "https://speck.page"}' '|= empty'; do
  fixture
  set_origin "$VIEW_CONFIG" ARTIFACT_ORIGIN "$value"
  rejects "viewer only $value" "$BAD_VIEW"
  fixture
  set_origin "$CONFIG" VIEW_BASE "$value"
  rejects "API only $value" "$BAD_API"
  fixture
  set_origin "$VIEW_CONFIG" ARTIFACT_ORIGIN "$value"
  set_origin "$CONFIG" VIEW_BASE "$value"
  rejects "both, viewer $value" "$BAD_VIEW"
  rejects "both, API $value" "$BAD_API"
done

# The app's origin, on both Workers (T-0143): the viewer's must be the API's, and both exactly the production app.
BAD_APP_VIEW="$VIEW_CONFIG: vars.APP_ORIGIN must be exactly \"https://app.speck.page\""
BAD_APP_API="$CONFIG: vars.APP_ORIGIN must be exactly \"https://app.speck.page\""
for value in '= "https://example.org"' '= "https://app.speck.page/"' '= "https://speck.page"' '|= empty'; do
  fixture
  set_origin "$VIEW_CONFIG" APP_ORIGIN "$value"
  rejects "viewer app origin $value" "$BAD_APP_VIEW"
  fixture
  set_origin "$CONFIG" APP_ORIGIN "$value"
  rejects "API app origin $value" "$BAD_APP_API"
done

# A publish key must never sit under vars: a KEY_ name there would be public in the repository.
BAD_KEY_VAR="vars holds KEY_AGENT_CLAUDE_CODE_DESK: a publish key under vars would be public"
fixture
jq '.vars.KEY_AGENT_CLAUDE_CODE_DESK = "made-up-not-a-key"' "$ROOT/$CONFIG" >"$CONFIG"
rejects "a KEY_ var in the API config" "$CONFIG: $BAD_KEY_VAR"
# Nor the token of the custom hostnames (T-0260).
fixture
jq '.vars.CF_HOSTNAMES_TOKEN = "made-up-not-a-token"' "$ROOT/$CONFIG" >"$CONFIG"
rejects "the hostnames token under vars" "$CONFIG: vars holds CF_HOSTNAMES_TOKEN: an API token under vars would be public"
fixture
jq '.env.staging.vars.KEY_AGENT_CLAUDE_CODE_DESK = "made-up-not-a-key"' "$ROOT/$CONFIG" >"$CONFIG"
rejects "a KEY_ var in an environment of the API config" "$CONFIG: $BAD_KEY_VAR"
fixture
jq '.vars.VIEW_BASE_KEY = "x" | .vars.MONKEY_X = "x"' "$ROOT/$CONFIG" >"$CONFIG"
passes "vars with KEY inside a name, not at its start"

# A second JSON document, in either Worker's config or any other.
ONE_OBJECT='must be plain JSON, exactly one object'
for config in "$CONFIG" "$VIEW_CONFIG"; do
  for second in "$(cat "$ROOT/$config")" "$(jq '.vars.VIEW_BASE = "https://example.org"' "$ROOT/$config")" '{}' '1'; do
    fixture
    printf '%s\n' "$second" >>"$config"
    rejects "$config with a second document" "$config: $ONE_OBJECT"
  done
done
fixture
mkdir -p experiments
printf '%s\n%s\n' '{"name": "spectral-x"}' '{"name": "spectral-y"}' >experiments/wrangler.json
rejects "another config with a second document" "experiments/wrangler.json: $ONE_OBJECT"

# The API Worker keeps the flag that makes its fetch public (T-0088).
STRICT_MISSING="$CONFIG: compatibility_flags must include \"global_fetch_strictly_public\""
fixture
jq '.compatibility_flags = []' "$ROOT/$CONFIG" >"$CONFIG"
rejects "the API config without global_fetch_strictly_public" "$STRICT_MISSING"
fixture
jq 'del(.compatibility_flags)' "$ROOT/$CONFIG" >"$CONFIG"
rejects "the API config with no compatibility flags" "$STRICT_MISSING"

# No other flag on either Worker (T-0255).
API_PINNED="$CONFIG: compatibility_flags must be exactly [\"global_fetch_strictly_public\"] (any other flag is refused)"
VIEW_PINNED="$VIEW_CONFIG: compatibility_flags must be exactly [] (any other flag is refused)"
for flag in nodejs_compat no_nodejs_compat nodejs_als global_fetch_strictly_public; do
  fixture
  jq --arg f "$flag" '.compatibility_flags += [$f]' "$ROOT/$CONFIG" >"$CONFIG"
  rejects "the API config with a further flag: $flag" "$API_PINNED"
  fixture
  jq --arg f "$flag" '.compatibility_flags = [$f]' "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "the viewer config with a flag: $flag" "$VIEW_PINNED"
done
fixture
jq '.env.x.compatibility_flags = ["nodejs_compat"]' "$ROOT/$CONFIG" >"$CONFIG"
rejects "a flag under env in the API config" "$API_PINNED"
fixture
jq '.env.x.compatibility_flags = ["nodejs_compat"]' "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
rejects "a flag under env in the viewer config" "$VIEW_PINNED"

# No export of a Worker's logs, and no `unsafe` (T-0256): on both Workers, at the top level and under env.
TAIL='[{"service": "spectral-tail"}]'
for config in "$CONFIG" "$VIEW_CONFIG"; do
  for at in '' '.env.x'; do
    for filter in "tail_consumers = $TAIL" 'tail_consumers = []' "streaming_tail_consumers = $TAIL" \
      'unsafe = {"bindings": [{"name": "X", "type": "plain_text", "text": "x"}]}'; do
      fixture
      jq "$at.$filter" "$ROOT/$config" >"$config"
      rejects "$config: $at.$filter" "$config: has a forbidden \"${filter%% *}\" setting"
    done
    for value in true '"false"' null; do
      fixture
      jq "$at.logpush = $value" "$ROOT/$config" >"$config"
      rejects "$config: $at.logpush = $value" "$config: has a forbidden \"logpush\" setting"
    done
    fixture
    jq "$at.logpush = false" "$ROOT/$config" >"$config"
    passes "$config: $at.logpush = false"
  done
done

# `observability` is pinned (T-0256): it can name export destinations.
API_LOGS="$CONFIG: observability must be exactly {\"enabled\":true,\"logs\":{\"invocation_logs\":false}}"
VIEW_LOGS="$VIEW_CONFIG: observability must be exactly {\"enabled\":false}"
for filter in '.observability.logs.destinations = ["x"]' '.observability.logs.invocation_logs = true' \
  '.observability.traces = {"enabled": true, "destinations": ["x"]}' 'del(.observability)' \
  '.env.x.observability = {"enabled": true}'; do
  fixture
  jq "$filter" "$ROOT/$CONFIG" >"$CONFIG"
  rejects "API config: $filter" "$API_LOGS"
done
for filter in '.observability.enabled = true' '.observability.logs = {"enabled": true, "destinations": ["x"]}' \
  'del(.observability)' '.env.x.observability = {"enabled": true}'; do
  fixture
  jq "$filter" "$ROOT/$VIEW_CONFIG" >"$VIEW_CONFIG"
  rejects "viewer config: $filter" "$VIEW_LOGS"
done

# Nor an `otlp` binding or `logfwdr` (T-0261): at the top level, under env, and in the previews block.
for config in "$CONFIG" "$VIEW_CONFIG"; do
  for at in '' '.env.x'; do
    for filter in 'otlp = {"binding": "OTLP"}' 'logfwdr = {"bindings": [{"name": "X", "destination": "x"}]}'; do
      fixture
      jq "$at.$filter" "$ROOT/$config" >"$config"
      rejects "$config: $at.$filter" "$config: has a forbidden \"${filter%% *}\" setting"
    done
  done
  fixture
  jq '.previews.otlp = {"binding": "OTLP"}' "$ROOT/$config" >"$config"
  rejects "$config: .previews.otlp" "$config: has a forbidden \"otlp\" setting"
done

# The refusal of a changed `observability` names the value to edit (T-0261).
for pair in "$CONFIG API_OBSERVABILITY" "$VIEW_CONFIG VIEW_OBSERVABILITY"; do
  config=${pair% *}
  fixture
  jq 'del(.observability)' "$ROOT/$config" >"$config"
  rejects "$config: the refusal names ${pair#* }" "the expected value is ${pair#* } in scripts/deploy-guard"
done

# The compatibility date's floor (T-0256).
for config in "$CONFIG" "$VIEW_CONFIG"; do
  bad_date="$config: compatibility_date must be a date (YYYY-MM-DD), 2026-08-04 or later"
  for filter in '.compatibility_date = "2026-08-03"' 'del(.compatibility_date)' '.compatibility_date = "2026-9-1"' \
    '.compatibility_date = "2027-02-30"' '.compatibility_date = "2026-11-01\n"' '.compatibility_date = "latest"' \
    '.compatibility_date = 20261101'; do
    fixture
    jq "$filter" "$ROOT/$config" >"$config"
    rejects "$config: $filter" "$bad_date"
  done
  for date in 2026-08-03 2026-12-01; do
    fixture
    jq --arg d "$date" '.env.x.compatibility_date = $d' "$ROOT/$config" >"$config"
    rejects "$config: compatibility_date $date under env" "$config: compatibility_date must not differ under env"
  done
  for filter in '.compatibility_date = "2026-08-04"' '.compatibility_date = "2027-01-15"' \
    '.env.x.compatibility_date = .compatibility_date'; do
    fixture
    jq "$filter" "$ROOT/$config" >"$config"
    passes "$config: $filter"
  done
done

# The guard and the smoke each write the origin out; they must say the same.
guard_origin=$(sed -n 's/^PRODUCTION_ORIGIN=//p' "$HERE/deploy-guard")
smoke_origin=$(sed -n 's/^view_origin=//p' "$HERE/smoke")
if [ -n "$guard_origin" ] && [ "$guard_origin" = "$smoke_origin" ]; then
  passed=$((passed + 1))
else
  out="deploy-guard: $guard_origin"$'\n'"smoke: $smoke_origin"
  not_ok "deploy-guard and smoke name the same origin"
fi

run_queued

cd "$ROOT" || exit 1
if [ $((passed + failed)) -ne "$EXPECTED_CHECKS" ]; then
  out=''
  not_ok "$((passed + failed)) checks ran, expected $EXPECTED_CHECKS (EXPECTED_CHECKS)"
fi
echo "deploy-guard.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
