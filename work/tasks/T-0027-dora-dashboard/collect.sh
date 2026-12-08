#!/usr/bin/env bash
# T-0027: write data.json, the snapshot behind dashboard.html.
#
# Reads only: GitHub through scripts/agent-gh (GET requests) and this
# repository's history. Everything is cut off at --as-of, so a later run gives
# the same snapshot for as long as GitHub still holds the records (job logs
# expire, 90 days by default). Comment bodies, logs and e-mail addresses are
# parsed here and not stored.
#
#   collect.sh [--as-of 2026-12-08T00:40:00Z] [--cache DIR] > data.json
#
# --cache keeps raw API answers in DIR and reuses them. Without it, they go to a
# new directory under $TMPDIR/spectral-plane/T-0027/, left for later cleanup.
set -euo pipefail
export LC_ALL=C

as_of=2026-12-08T00:40:00Z
cache=''
while [ $# -gt 0 ]; do
  case $1 in
    --as-of) as_of=$2 ;;
    --cache) cache=$2 ;;
    *) echo "usage: collect.sh [--as-of TIME] [--cache DIR]" >&2; exit 2 ;;
  esac
  shift 2
done

root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$root"
gh_get() { "$root/scripts/agent-gh" api --method GET "$@"; }
api=repos/Danwakeem/spectral-plane

if [ -z "$cache" ]; then
  mkdir -p "${TMPDIR:-/tmp}/spectral-plane/T-0027"
  cache=$(mktemp -d "${TMPDIR:-/tmp}/spectral-plane/T-0027/collect.XXXXXX")
fi
mkdir -p "$cache"

# fetch NAME ARGS...: one GET, kept as $cache/NAME. A failure stops the script.
fetch() {
  local name=$1
  shift
  [ -s "$cache/$name" ] && return 0
  gh_get "$@" >"$cache/$name.part" || { echo "collect: GitHub call failed: $*" >&2; exit 1; }
  mv "$cache/$name.part" "$cache/$name"
}

# --- pull requests, their commits and comments ---
fetch pulls.json --paginate "$api/pulls?state=all&per_page=100"
fetch comments.json --paginate "$api/issues/comments?per_page=100"
numbers=$(jq -r --arg t "$as_of" '.[] | select(.created_at <= $t) | .number' "$cache/pulls.json" | sort -n)
for n in $numbers; do
  fetch "commits-$n.json" --paginate "$api/pulls/$n/commits?per_page=100"
done

# A reviewer's verdict is a PR comment whose first line starts like a review and
# says fail or pass. Author notes ("Revision 2 pushed", "Executive: ...") don't.
jq -s --arg t "$as_of" '
  [ add[] | select(.created_at <= $t)
    | (.body | split("\n")[0] | gsub("[*`#]"; "") | sub("^\\s+"; "")) as $first
    | select($first | test("^(independent|round|final|verdict|verification|T-[0-9]{4})"; "i"))
    | ([ $first | scan("\\b(fail|pass[ -]with[ -]notes|pass)\\b"; "i") ] | .[0][0]) as $word
    | select($word != null)
    | { pr: (.issue_url | split("/") | last | tonumber), at: .created_at, id,
        verdict: ($word | ascii_downcase | gsub(" "; "-")) } ]
  | sort_by(.at, .id)' "$cache/comments.json" >"$cache/verdicts.out"

for n in $numbers; do
  jq -s --arg t "$as_of" --argjson n "$n" '
    { n: $n, commits: [ add[] | select(.commit.committer.date <= $t)
        | { at: .commit.author.date, merge: ((.parents | length) > 1) } ] }' "$cache/commits-$n.json"
done | jq -s . >"$cache/prcommits.out"

jq -s --arg t "$as_of" --slurpfile c "$cache/prcommits.out" --slurpfile v "$cache/verdicts.out" '
  ($c[0] | INDEX(.n | tostring)) as $commits
  | [ add[] | select(.created_at <= $t)
      | (if .merged_at != null and .merged_at <= $t then .merged_at else null end) as $merged
      | { n: .number, title, branch: .head.ref,
          by: (if .user.type == "Bot" then "agent-bot" else "owner-account" end),
          created: .created_at, merged: $merged,
          closed: (if .closed_at != null and .closed_at <= $t then .closed_at else null end),
          merge_sha: (if $merged then .merge_commit_sha else null end),
          commits: $commits[.number | tostring].commits,
          verdicts: [ .number as $n | $v[0][] | select(.pr == $n) | { at, verdict, comment: .id } ] } ]
  | sort_by(.n)' "$cache/pulls.json" >"$cache/prs.out"

# --- workflow runs and jobs ---
fetch runs.json --paginate "$api/actions/runs?per_page=100"
runs=$(jq -r --arg t "$as_of" '.workflow_runs[] | select(.created_at <= $t) | .id' "$cache/runs.json" | sort -n)
for id in $runs; do
  fetch "jobs-$id.json" "$api/actions/runs/$id/jobs?filter=all&per_page=100"
done

jq -s --arg t "$as_of" '
  [ .[].workflow_runs[] | select(.created_at <= $t)
    | { id, workflow: .path, event, branch: .head_branch, sha: .head_sha, created: .created_at } ]
  | sort_by(.id)' "$cache/runs.json" >"$cache/runlist.out"

# Jobs finished by the cutoff. For the deploy job, three facts from its steps:
# did it start releasing, did the smoke test pass, did it roll back.
for id in $runs; do cat "$cache/jobs-$id.json"; done | jq -s --arg t "$as_of" '
  def ok(re): any(.steps[]?; (.name | test(re)) and .conclusion == "success");
  [ .[].jobs[] | select(.completed_at != null and .completed_at <= $t)
    | { id, run: .run_id, attempt: .run_attempt, name, conclusion,
        created: .created_at, started: .started_at, completed: .completed_at }
      + (if .name == "deploy-prod" then
          { released: ok("started=true"), smoke_ok: ok("scripts/smoke"),
            rolled_back: ok("deploy-rollback rollback") }
         else {} end) ]
  | sort_by(.id)' >"$cache/jobs.out"

# --- logs of the CI runs on main: time per step and per test suite ---
main_jobs=$(jq -r --slurpfile r "$cache/runlist.out" '
  ($r[0] | map(select(.workflow == ".github/workflows/work-check.yml" and .branch == "main" and .event == "push"))
   | INDEX(.id | tostring)) as $main
  | .[] | select($main[.run | tostring] and .name == "work-check (ubuntu-latest)" and .conclusion == "success") | .id' "$cache/jobs.out")
for job in $main_jobs; do
  fetch "log-$job.txt" --allow-escape-sequences "$api/actions/jobs/$job/logs"
done

# One TSV line per marker: job, kind, label, time or value.
for job in $main_jobs; do
  sed -e $'s/\x1b\\[[0-9;]*m//g' -e $'s/\r$//' "$cache/log-$job.txt" | awk -v job="$job" '
    function out(kind, label, value) { printf "%s\t%s\t%s\t%s\n", job, kind, label, value }
    { at = $1; sub(/^\xef\xbb\xbf/, "", at); line = substr($0, length($1) + 2) }
    line == "== ci-local ==" { inside = 1 }
    !inside { next }
    line ~ /^== [0-9]+ .* ==$/ { l = line; gsub(/^== | ==$/, "", l); step = l; out("start", l, at); next }
    line ~ /^-- (PASS|FAIL): [0-9]+ / { l = line; sub(/^-- (PASS|FAIL): /, "", l); out("end", l, at); step = ""; next }
    step ~ /^2 / && line ~ /^[a-z0-9-]+(\.test:| tests \(bash .*\):) [0-9]+ (checks )?passed, [0-9]+ failed$/ {
      suite = line; sub(/(\.test:| tests \().*/, "", suite)
      count = line; sub(/^.*(\.test|\)): /, "", count); sub(/ .*/, "", count)
      out("suite", suite, at); out("checks", suite, count); next
    }
    step ~ /^7 / && line ~ /^ *Tests +[0-9]+ passed/ { split(line, f, " "); out("vitest", ++v, f[2]) }
    step ~ /^7 / && line ~ /^ *Duration +[0-9.]+(s|ms)/ { split(line, f, " "); out("vitest_time", ++d, f[2]) }
  '
done >"$cache/markers.tsv"

jq -Rn '
  def epoch: sub("\\.[0-9]+Z$"; "Z") as $s | ($s | fromdateiso8601)
    + (capture("\\.(?<f>[0-9]+)Z$") // {f: "0"} | "0." + .f | tonumber);
  def tenth: . * 10 | round / 10;
  [ inputs | split("\t") ] | group_by(.[0]) | map(
    . as $m
    | def times(k): $m | map(select(.[1] == k) | { key: .[2], value: (.[3] | epoch) }) | from_entries;
      times("start") as $start | times("end") as $end
    | ($m | map(select(.[1] == "suite") | { suite: .[2], at: (.[3] | epoch) }) | sort_by(.at)) as $s
    | ($start | to_entries | map(select(.key | startswith("2 "))) | .[0].value) as $tests_start
    | { key: $m[0][0], value: {
        steps: [ $end | to_entries[] | select($start[.key])
                 | { step: .key, s: (.value - $start[.key] | tenth) } ]
               | sort_by(.step | split(" ")[0] | tonumber),
        suites: [ range($s | length) as $i
                  | { suite: $s[$i].suite,
                      s: ($s[$i].at - (if $i == 0 then $tests_start else $s[$i - 1].at end) | tenth),
                      checks: ($m | map(select(.[1] == "checks" and .[2] == $s[$i].suite) | .[3] | tonumber) | add) } ],
        vitest: [ $m[] | select(.[1] == "vitest") | .[3] | tonumber ],
        vitest_time: [ $m[] | select(.[1] == "vitest_time") | .[3] ]
      } })
  | from_entries' "$cache/markers.tsv" >"$cache/logs.out"

# Every test file at that commit must have been read from its log. Otherwise its
# time would silently count towards the next one.
for job in $main_jobs; do
  parsed=$(jq --arg j "$job" '.[$j].suites // empty | length' "$cache/logs.out")
  [ -n "$parsed" ] || continue # a run from before scripts/ci-local: no markers
  sha=$(jq -r --arg j "$job" --slurpfile r "$cache/runlist.out" '
    (.[] | select(.id == ($j | tonumber)) | .run) as $run | $r[0][] | select(.id == $run) | .sha' "$cache/jobs.out")
  files=$(git ls-tree --name-only "$sha" scripts/ | grep -c '\.test\.sh$')
  [ "$parsed" -eq "$files" ] || {
    echo "collect: job $job: read $parsed test summaries, but commit $sha has $files test files" >&2
    exit 1
  }
done

# --- main history up to the cutoff: size of the code after each commit ---
head_sha=$(jq -r '[.[] | select(.merged) ] | max_by(.merged) | .merge_sha' "$cache/prs.out")
git cat-file -e "$head_sha^{commit}" 2>/dev/null || {
  echo "collect: commit $head_sha is not in this clone; run scripts/agent-git fetch origin" >&2
  exit 1
}
# Category of a path; vendored files, docs, task records and experiments are not code.
categorize='
  function category(p) {
    if (p ~ /^workers\/view\/assets\// || p == "packages/core/src/sdk-files.ts") return ""
    if (p ~ /^(workers|packages)\// && p ~ /\/(test|browser-test|smoke-test)\//) return "product_tests"
    if (p ~ /^(workers|packages)\// && p ~ /\.(ts|mjs|js|sql)$/) return "product"
    if (p ~ /^scripts\/.*\.test\.sh$/) return "script_tests"
    if (p ~ /^scripts\//) return "scripts"
    if (p ~ /^infra\/.*\.tf$/ || p ~ /^\.github\/workflows\//) return "infra"
    return ""
  }'
git log --first-parent --reverse --format='%H %ct' "$head_sha" | while read -r sha ct; do
  # grep exits 1 for a commit with no matching file.
  { git grep -c -I -e '' "$sha" -- workers packages scripts infra .github/workflows || [ $? -eq 1 ]; } |
    awk -F: -v sha="$sha" -v ct="$ct" "$categorize"'
      { c = category($2); if (c != "") n[c] += $3 }
      END { printf "%s %s %d %d %d %d %d", sha, ct, n["product"], n["product_tests"], n["scripts"], n["script_tests"], n["infra"] }'
  # A fingerprint of the measured folders: equal means none of their files changed.
  printf ' %s\n' "$(git ls-tree -r "$sha" -- workers packages scripts infra .github/workflows | git hash-object --stdin)"
done >"$cache/loc.txt"

# Did the commit change anything the two Workers are built from?
git log --first-parent --diff-merges=first-parent --reverse --format='@ %H' --name-only "$head_sha" |
  awk "$categorize"'
    /^@ / { if (sha != "") print sha, hit; sha = $2; hit = 0; next }
    category($0) == "product" || $0 == "package-lock.json" || $0 ~ /^workers\/.*\/wrangler\.jsonc$/ ||
      $0 ~ /^workers\/view\/assets\// || $0 == "packages/core/src/sdk-files.ts" { hit = 1 }
    END { print sha, hit }' >"$cache/worker.txt"

jq -Rn --rawfile w "$cache/worker.txt" '
  ($w | split("\n") | map(select(length > 0) | split(" ") | { key: .[0], value: (.[1] == "1") }) | from_entries) as $worker
  | [ inputs | split(" ")
      | { sha: .[0], at: (.[1] | tonumber | todateiso8601), changes_workers: $worker[.[0]],
          lines: { product: (.[2] | tonumber), product_tests: (.[3] | tonumber), scripts: (.[4] | tonumber),
                   script_tests: (.[5] | tonumber), infra: (.[6] | tonumber) }, files_id: .[7] } ]' "$cache/loc.txt" >"$cache/main.out"

jq -n --arg as_of "$as_of" \
  --slurpfile prs "$cache/prs.out" --slurpfile runs "$cache/runlist.out" --slurpfile jobs "$cache/jobs.out" \
  --slurpfile logs "$cache/logs.out" --slurpfile main "$cache/main.out" '
  { repository: "Danwakeem/spectral-plane", as_of: $as_of,
    prs: $prs[0], runs: $runs[0], jobs: $jobs[0], ci_logs: $logs[0], main: $main[0] }'
