# T-0027: every number on dashboard.html, computed from data.json.
#   jq -f metrics.jq data.json

def secs(a; b): (b | fromdateiso8601) - (a | fromdateiso8601);
def median: sort | if length == 0 then null
  elif length % 2 == 1 then .[(length - 1) / 2]
  else (.[length / 2 - 1] + .[length / 2]) / 2 end;
def round1: . * 10 | round / 10;

. as $d
| ($d.main | to_entries | map({ key: .value.sha, value: .key }) | from_entries) as $pos
| ($d.runs | INDEX(.id | tostring)) as $run
| ($d.prs | map(select(.merge_sha) | { key: .merge_sha, value: . }) | from_entries) as $pr_of
| ".github/workflows/work-check.yml" as $ci
| ".github/workflows/deploy.yml" as $deploy

# --- pull requests ---
# Left out of the PR numbers: PRs closed without merging.
| [ $d.prs[] | select(.merged or (.closed | not)) as $p
    | [ $d.runs[] | select(.workflow == $ci and .event == "push" and .branch == $p.branch) ] as $pushes
    | { n: .n, title, merged: (.merged != null),
        verdicts: [ .verdicts[].verdict ],
        commits: (.commits | length),
        # null: the branch had no CI run (CI did not exist yet), so pushes are unknown.
        pushes: (if ($pushes | length) == 0 then null else $pushes | map(.sha) | unique | length end),
        # GitHub starts the opening push's run within seconds of the PR; later runs are later pushes.
        pushes_after_open: (if ($pushes | length) == 0 then null else
          $pushes | group_by(.sha) | map(map(.created) | min) | map(select(secs($p.created; .) > 60)) | length end),
        hours_open: (if .merged then (secs(.created; .merged) / 3600 | round1) else null end) } ] as $prs
| ($prs | map(select(.merged))) as $merged
| ($merged | map(select(.verdicts | length > 0))) as $reviewed
| ($merged | map(select(.verdicts | length == 0))) as $unreviewed
| ($reviewed | map(.verdicts | length)) as $rounds

# --- deployments ---
| [ $d.jobs[] | select(.name == "deploy-prod") | . + { sha: $run[.run | tostring].sha } ]
  | sort_by(.completed) as $deploy_jobs
| ($deploy_jobs | map(select(.released))) as $releases
| ($releases | map(select(.smoke_ok))) as $good
| ($releases | map(select(.smoke_ok | not))) as $bad
| ([ $d.runs[] | select(.workflow == $deploy and .branch == "main") ] | min_by(.created)) as $first_main_deploy
| $pos[$first_main_deploy.sha] as $pipeline_from
# A release shipped Worker changes if some commit since the last good release touched them.
| (reduce $good[] as $r ({ at: -1, out: [] };
     $pos[$r.sha] as $i
     | .at as $last
     | (if $last < 0 then true
        else any($d.main[range($last + 1; $i + 1)]; .changes_workers) end) as $changed
     | .out += [ { at: $r.completed, changed: $changed } ]
     | .at = ([ .at, $i ] | max))
   | .out) as $shipped
# Lead time: PRs merged once the pipeline existed, to the first good release holding them.
| [ $d.prs[] | select(.merge_sha) | $pos[.merge_sha] as $i | select($i >= $pipeline_from)
    | . as $p
    | ([ $good[] | select($pos[.sha] >= $i) ] | .[0]) as $r
    | select($r)
    | { n, workers: $d.main[$i].changes_workers,
        total: secs($p.commits[0].at; $r.completed),
        to_open: secs($p.commits[0].at; $p.created),
        to_merge: secs($p.created; $p.merged),
        to_live: secs($p.merged; $r.completed) } ] as $lead
# One window for all four DORA measures: from the start of the first release
# attempt to the snapshot. Every release, failure and lead time falls inside it.
| $releases[0].started as $from
| (secs($from; $d.as_of) / 86400) as $deploy_days

# --- CI ---
| [ $d.jobs[] | . + { r: $run[.run | tostring] } | select(.r.workflow == $ci) ] as $ci_jobs
| [ $ci_jobs[] | select(.name == "work-check (ubuntu-latest)" and .conclusion == "success"
                        and .r.branch == "main" and .r.event == "push")
    | $d.ci_logs[.id | tostring] as $log
    | $d.main[$pos[.r.sha]] as $m
    | ($pr_of[.r.sha]) as $p
    | ([ $log.steps[]? | select(.step | startswith("2 ")) | .s ] | add // 0) as $shell
    | ([ $log.steps[]? | select(.step | startswith("7 ")) | .s ] | add // 0) as $node
    | { at: .started, s: secs(.started; .completed), pr: $p.n, title: $p.title,
        logged: ($log != null), shell: $shell, node: $node,
        guard: ([ $log.suites[]? | select(.suite == "deploy-guard") | .s ] | add // 0),
        checks: (if $log then ([ $log.suites[].checks ] | add // 0) + ($log.vitest | add // 0) else null end),
        lines: $m.lines, total_lines: ([ $m.lines[] ] | add),
        pos: $pos[.r.sha], files_id: $m.files_id,
        steps: [ $log.steps[]?.step ], files: [ $log.suites[]?.suite ], vitest: ($log.vitest // []) } ]
  | sort_by(.pos) as $series
# Merges since the first measured one that have no successful CI job on main.
| [ $d.main | to_entries[] | .key as $i | .value as $v | $pr_of[$v.sha] as $p
    | select($p and $i >= $series[0].pos and (any($series[]; .pos == $i) | not))
    | { pos: $i, pr: $p.n, lines: $v.lines, total_lines: ([ $v.lines[] ] | add),
        released: any($good[]; .sha == $v.sha),
        jobs: ([ $ci_jobs[] | select(.r.sha == $v.sha and .r.branch == "main") ] | length) } ] as $missing
# What each measured run did that no earlier one had done.
| (reduce ($series[] | select(.logged)) as $x ({ steps: [], files: [], kinds: 0, out: [] };
     ($x.steps - .steps) as $steps
     | ($x.files - .files) as $files
     | .kinds as $had
     | (if ($steps + $files | length) > 0 or ($x.vitest | length) > $had then
          .out += [ { pr: $x.pr, steps: $steps, files: $files,
                      vitest: [ range($had; $x.vitest | length) as $k
                                | { kind: ["product tests", "browser tests"][$k], n: $x.vitest[$k] } ] } ]
        else . end)
     | .steps += $steps | .files += $files | .kinds = ([ $had, ($x.vitest | length) ] | max))
   | .out) as $added
| $series[-1] as $now
| ($d.ci_logs[([ $ci_jobs[] | select(.r.branch == "main" and .r.event == "push" and $d.ci_logs[.id | tostring]) ]
               | max_by(.started) | .id | tostring)]) as $last_log
# Observed variation: neighbouring measured merges whose measured files are identical.
| (reduce $series[] as $x ([];
     if length > 0 and .[-1][-1].files_id == $x.files_id then .[-1] += [ $x ] else . + [ [ $x ] ] end)
   | map(select(length > 1)
         | { prs: map(.pr), min: (map(.s) | min), max: (map(.s) | max) })
   | max_by(.max - .min)) as $variation

| {
  as_of: $d.as_of,
  since: ([ $d.prs[].created ] | min),
  prs: {
    opened: ($d.prs | length),
    merged: ($merged | length),
    open: ($prs | map(select(.merged | not)) | length),
    abandoned: ($d.prs | map(select((.merged | not) and .closed)) | length),
    reviewed: ($reviewed | length),
    unreviewed: ($unreviewed | length),
    first_pass: ($reviewed | map(select(.verdicts[0] | startswith("pass"))) | length),
    rounds_median: ($rounds | median),
    rounds_mean: (($rounds | add) / ($rounds | length) | round1),
    rounds_max: ($rounds | max),
    rounds_total: ($rounds | add),
    fails: ([ $reviewed[].verdicts[] | select(. == "fail") ] | length),
    distribution: [ range(1; ($rounds | max) + 1) as $k | { rounds: $k, prs: ($rounds | map(select(. == $k)) | length) } ],
    merged_on_fail: ($reviewed | map(select(.verdicts[-1] == "fail") | .n)),
    commits_median_reviewed: ($reviewed | map(.commits) | median),
    commits_median_unreviewed: ($unreviewed | map(.commits) | median),
    pushes_after_open_median_reviewed: ($reviewed | map(.pushes_after_open | values) | median),
    pushes_known_reviewed: ($reviewed | map(.pushes_after_open | values) | length),
    seconds_open_median_reviewed: ([ $d.prs[] | .n as $n | select(any($reviewed[]; .n == $n))
      | secs(.created; .merged) ] | median),
    seconds_open_median_unreviewed: ([ $d.prs[] | .n as $n | select(any($unreviewed[]; .n == $n))
      | secs(.created; .merged) ] | median),
    list: $prs
  },
  dora: {
    window_start: $from,
    distinct_commits: ($good | map(.sha) | unique | length),
    days: ($deploy_days | round1),
    releases_ok: ($good | length),
    per_day: (($good | length) / $deploy_days | round1),
    releases_with_worker_changes: ($shipped | map(select(.changed)) | length),
    by_day: [ range(($from[0:10] + "T00:00:00Z" | fromdateiso8601);
                    ($d.as_of | fromdateiso8601); 86400) | todateiso8601[0:10] as $day
      | { day: $day, n: ($good | map(select(.completed[0:10] == $day)) | length),
          failed: ($bad | map(select(.completed[0:10] == $day)) | length) } ],
    releases_with_worker_changes_by_day: ($shipped | map(select(.changed)) | group_by(.at[0:10])
             | map({ key: .[0].at[0:10], value: length }) | from_entries),
    lead: {
      n: ($lead | length),
      median: ($lead | map(.total) | median),
      longest: ($lead | max_by(.total) | { n, total }),
      to_open_median: ($lead | map(.to_open) | median),
      to_merge_median: ($lead | map(.to_merge) | median),
      to_live_median: ($lead | map(.to_live) | median),
      workers_n: ($lead | map(select(.workers)) | length),
      workers_median: ($lead | map(select(.workers) | .total) | median)
    },
    attempts_released: ($releases | length),
    failed: ($bad | length),
    failure_rate: (($bad | length) / ($releases | length) * 100 | round),
    recovery: [ $bad[] | . as $f
      | ([ $good[] | select(.completed > $f.completed) ] | .[0]) as $next
      | { rolled_back, job_seconds: secs(.started; .completed),
          until_next_good: secs($f.completed; $next.completed) } ],
    stopped_before_release: ($deploy_jobs | map(select(.released | not)) | length),
    invalid_workflow_runs: ([ $d.runs[] | select(.workflow == $deploy) | .id as $id
                              | select(any($d.jobs[]; .run == $id) | not) ] | length),
    invalid_workflow_runs_before_window: ([ $d.runs[] | select(.workflow == $deploy and .created < $from) | .id as $id
                              | select(any($d.jobs[]; .run == $id) | not) ] | length)
  },
  ci: {
    series: $series,
    first: ($series[0] | { s, pr, total_lines }),
    first_with_product: ([ $series[] | select(.lines.product > 0) ] | .[0] | { s, pr, total_lines }),
    latest: ($now | { s, pr, total_lines, lines, checks, shell, node }),
    latest_suites: [ $last_log.suites | sort_by(-.s)[] | .suite as $name
      | ([ $d.ci_logs | to_entries | sort_by(.key | tonumber)[] | .value.suites[] | select(.suite == $name) ] | .[0]) as $first
      | . + { first_s: $first.s, first_checks: $first.checks } ],
    latest_vitest: $last_log.vitest,
    variation: $variation,
    missing: $missing,
    added: $added,
    shell_files: { first: ($added[0].files | length), now: ($now.files | length) },
    jumps: [ range(1; $series | length) as $i | $series[$i - 1] as $a | $series[$i] as $b
             | select($b.s - $a.s >= 60)
             | { pr: $b.pr, title: $b.title, from: $a.s, to: $b.s,
                 lines: ($b.total_lines - $a.total_lines),
                 guard: ($b.guard - $a.guard | round), node: ($b.node - $a.node | round),
                 within_variation: (($b.s - $a.s) <= ($variation.max - $variation.min)) } ],
    jobs: ($ci_jobs | length),
    jobs_failed: ($ci_jobs | map(select(.conclusion == "failure")) | length),
    jobs_failed_on_abandoned: ([ $d.prs[] | select((.merged | not) and .closed) | .branch ] as $gone
      | $ci_jobs | map(select(.conclusion == "failure" and (.r.branch | IN($gone[])))) | length),
    # Cancelled jobs are left out: they are macOS jobs that waited 15 minutes for a runner.
    cancelled: ($ci_jobs | map(select(.conclusion == "cancelled")) | length),
    runner_minutes: ($ci_jobs | map(select(.conclusion != "cancelled")) | map(secs(.started; .completed)) | add / 60 | round),
    pull_request_minutes: ($ci_jobs | map(select(.r.event == "pull_request" and .conclusion != "cancelled") | secs(.started; .completed)) | add / 60 | round),
    queue_median: ($ci_jobs | map(select(.conclusion != "cancelled")) | map(secs(.created; .started)) | median)
  }
}
