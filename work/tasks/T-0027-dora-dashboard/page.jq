# T-0027: the page, as static HTML (no script, nothing loaded from anywhere).
# Input: the output of metrics.jq. Run by build.sh.

def h: tostring | @html;
# Publishing refuses any text that names the UI package or its served path, so
# PR titles that do are shown in words.
def plain: gsub("@ui-sdk/web"; "the UI SDK") | gsub("/_sdk/"; "its own path");
def title: plain | h;
def pad2: tostring | if length < 2 then "0" + . else . end;
def dur:
  round
  | if . < 60 then "\(.) s"
    elif . < 3600 then "\(. / 60 | floor) min \(. % 60 | pad2) s"
    else (. / 60 | round) as $m | "\($m / 60 | floor) h \($m % 60 | pad2) min" end;
def mins: (. / 60 | round) as $m
  | if $m < 60 then "\($m) min" else "\($m / 60 | floor) h \($m % 60 | pad2) min" end;
def thousands: tostring | if length > 3 then .[:-3] + "," + .[-3:] else . end;
def date: fromdateiso8601 | gmtime | "\(.[2]) \(["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][.[1]])";
def moment: "\(date) \(.[0:4]), \(.[11:16]) UTC";
def pr: "<a href=\"https://github.com/Danwakeem/spectral-plane/pull/\(.)\">#\(.)</a>";
def pct(part; whole): part / whole * 100 | round;
def plural(n; word): "\(n) \(word)\(if n == 1 then "" else "s" end)";

def tile(value; name; note):
  "<div class=\"tile\"><div class=\"value\">\(value)</div><div class=\"label\">\(name)</div><p>\(note)</p></div>";
# The box can take keyboard focus and is named, because on a phone it scrolls sideways.
def table(name; head; rows):
  "<div class=\"scroll\" role=\"region\" tabindex=\"0\" aria-label=\"\(name), table\"><table><thead><tr>\(head | map("<th>\(.)</th>") | join(""))</tr></thead><tbody>"
  + (rows | map("<tr>" + (map("<td>\(.)</td>") | join("")) + "</tr>") | join("\n"))
  + "</tbody></table></div>";
def legend(items):
  "<ul class=\"legend\">" + (items | map("<li><i class=\"\(.[0])\"></i>\(.[1])</li>") | join("")) + "</ul>";
# columns: [{ tip, parts: [[class, value]] }], drawn against a fixed top value.
def chart(columns; top; unit; summary):
  "<figure class=\"chart\" role=\"img\" aria-label=\"\(summary | h)\"><div class=\"axis\"><span>\(unit[0])</span><span>\(unit[1])</span><span>0</span></div>"
  + "<div class=\"cols\">"
  + (columns | map(
      "<div class=\"col\(if .gap then " gap" else "" end)\" title=\"\(.tip | h)\">"
      + (.parts | map("<span class=\"\(.[0])\" style=\"height:\(.[1] / top * 1000 | round / 10)%\"></span>") | join(""))
      + "</div>") | join(""))
  + "</div></figure>";

. as $m
| .prs as $p
| .dora as $o
| .ci as $c
| $c.latest as $now
| ($c.latest_suites[0]) as $slowest
| ($c.series | map(.s) | max) as $max_s
| (($max_s / 120 | ceil) * 120) as $top_s
| (($c.series | map(.total_lines) | max) / 4000 | ceil * 4000) as $top_l
| ($c.series | "<p class=\"xaxis\"><span>\(.[0].at | date) · \(.[0].pr | pr)</span><span>each column is one merge to <code>main</code></span><span>\(.[-1].at | date) · \(.[-1].pr | pr)</span></p>") as $xaxis
| ($o.by_day | map(.n) | max) as $top_d
| ($now.total_lines - $now.lines.product) as $not_product

# What a chat shows for a shared link.
| "How Spectral Plane ships: review rounds, CI time and DORA" as $share_title
| ("A reviewed change goes through a median of \($p.rounds_median) review rounds. "
   + "On the main branch, the latest successful run of the automatic checks took \($now.s | dur) (as of \($m.as_of | date) \($m.as_of[0:4])).") as $share

| "<!doctype html>
<html lang=\"en\">
<head>
<meta charset=\"utf-8\">
<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">
<meta name=\"color-scheme\" content=\"light dark\">
<title>Spectral Plane delivery metrics</title>
<meta name=\"description\" content=\"\($share | h)\">
<meta property=\"og:title\" content=\"\($share_title | h)\">
<meta property=\"og:description\" content=\"\($share | h)\">
<meta property=\"og:type\" content=\"website\">
<meta name=\"twitter:card\" content=\"summary\">
<link rel=\"icon\" href=\"data:,\">
<style>
  :root { --bg: #fbfbfa; --card: #fff; --text: #1b1c1e; --dim: #5d6066; --line: #e2e2df; --a: #2f6fb2; --b: #d9822b; --c: #9a9ca1; --d: #4a9a72; --bad: #b3362c; --good: #2c7a4b; --link: #1f5d9c; }
  @media (prefers-color-scheme: dark) { :root { --bg: #141517; --card: #1d1f22; --text: #e9e9e6; --dim: #a3a6ad; --line: #33363b; --a: #6ba6e6; --b: #eca453; --c: #787b82; --d: #6cc096; --bad: #f08a80; --good: #7fd0a0; --link: #8fc0f0; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, sans-serif; overflow-wrap: break-word; }
  main { max-width: 56rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
  h1 { font-size: 1.7rem; line-height: 1.2; margin: 0 0 .25rem; }
  h2 { font-size: 1.3rem; margin: 2.75rem 0 .5rem; padding-top: 1.25rem; border-top: 1px solid var(--line); }
  h3 { font-size: 1rem; margin: 1.75rem 0 .5rem; }
  a { color: var(--link); }
  .dim, .xaxis, .tile p { color: var(--dim); }
  .answers { background: var(--card); border: 1px solid var(--line); border-radius: .6rem; padding: .25rem 1.1rem; margin-top: 1.25rem; }
  .answers li { margin: .6rem 0; }
  .answers ul { padding-left: 1.1rem; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr)); gap: .75rem; margin: 1rem 0; }
  .tile { background: var(--card); border: 1px solid var(--line); border-radius: .6rem; padding: .8rem .9rem; }
  .value { font-size: 1.65rem; font-weight: 650; line-height: 1.2; }
  .label { font-weight: 600; font-size: .9rem; }
  .tile p { font-size: .82rem; margin: .4rem 0 0; }
  .chart { display: flex; gap: .4rem; height: 12rem; margin: 1.25rem 0 0; }
  .axis { display: flex; flex-direction: column; justify-content: space-between; align-items: flex-end; width: 3.2rem; font-size: .72rem; color: var(--dim); line-height: 1; }
  .cols { flex: 1; display: flex; align-items: stretch; gap: 2px; border-bottom: 1px solid var(--line); border-top: 1px dashed var(--line); background: linear-gradient(var(--line), var(--line)) 0 50% / 100% 1px no-repeat; }
  .col { flex: 1; min-width: 0; display: flex; flex-direction: column-reverse; }
  .col span { display: block; }
  .xaxis { display: flex; justify-content: space-between; gap: .75rem; font-size: .75rem; margin: .3rem 0 0 3.6rem; }
  .a { background: var(--a); } .b { background: var(--b); } .c { background: var(--c); } .d { background: var(--d); }
  .legend { display: flex; flex-wrap: wrap; gap: .25rem 1rem; list-style: none; padding: 0; margin: .5rem 0; font-size: .82rem; }
  .legend i { display: inline-block; width: .75rem; height: .75rem; border-radius: 2px; margin-right: .35rem; }
  .bars { margin: .75rem 0; }
  .bar { display: grid; grid-template-columns: 5.5rem 1fr 4.5rem; align-items: center; gap: .6rem; font-size: .85rem; margin: .25rem 0; }
  .bar span { display: block; height: .9rem; border-radius: 2px; }
  /* A shadow at an edge shows that there is more to scroll to. */
  .scroll { overflow-x: auto; background: linear-gradient(to right, var(--bg) 40%, transparent) left / 3rem 100% no-repeat local, linear-gradient(to left, var(--bg) 40%, transparent) right / 3rem 100% no-repeat local, linear-gradient(to right, var(--line), transparent) left / 1rem 100% no-repeat scroll, linear-gradient(to left, var(--line), transparent) right / 1rem 100% no-repeat scroll; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  td { position: relative; }
  .col.gap { background: repeating-linear-gradient(45deg, transparent 0 3px, var(--c) 3px 4px); opacity: .6; }
  table { border-collapse: collapse; width: 100%; font-size: .85rem; }
  th, td { text-align: left; vertical-align: top; padding: .35rem .5rem; border-bottom: 1px solid var(--line); }
  th { font-size: .78rem; color: var(--dim); }
  .fail, .pass { font-weight: 700; margin-right: .15rem; }
  .fail { color: var(--bad); } .pass { color: var(--good); }
  details { margin: 1rem 0; }
  summary { cursor: pointer; font-weight: 600; }
  code { font-size: .9em; }
  @media (max-width: 30rem) { th, td { padding: .3rem .25rem; } .cols { gap: 1px; } .value { font-size: 1.45rem; } }
</style>
</head>
<body>
<main>
<h1>How Spectral Plane ships</h1>
<p class=\"dim\">Pull requests, CI and the four DORA measures, from \($m.since | date) to \($m.as_of | moment). A snapshot: it does not update.</p>

<section class=\"answers\" aria-label=\"Short answers\">
<ul>
<li><strong>Iterations:</strong> a pull request (PR, one proposed change) that gets reviewed typically goes through <strong>\($p.rounds_median) review rounds</strong> (the median; up to \($p.rounds_max)). Only \($p.first_pass) of \($p.reviewed) passed the first time.</li>
<li><strong>CI time</strong> (the automatic checks run on each change): a run on <code>main</code> took <strong>\($c.first.s | dur) at first and \($now.s | dur) now</strong>. <strong>These are not the same checks.</strong> At first CI checked the task records, ran one test file and linted the shell scripts. Now it also tests the product, drives a browser, validates infrastructure and runs \($c.shell_files.now) test files for the repository’s own tooling. The code grew from \($c.first.total_lines | thousands) to \($now.total_lines | thousands) lines.</li>
<li><strong>Where it goes:</strong> \(pct($now.shell; $now.s))% of the latest successful run on <code>main</code> is shell tests of repository tooling. One file, the <code>\($slowest.suite)</code> tests, is \(pct($slowest.s; $now.s))% of that run.</li>
<li><strong>Delivery</strong>, over the \($o.days) days from the first release attempt (\($o.window_start | moment)): \($o.per_day) releases a day that passed the smoke test (an automatic check of the live service); a median of \($o.lead.median | mins) from first commit to live; \($o.failed) failed release of \($o.attempts_released). Only failures that test saw are counted.</li>
</ul>
</section>

<h2 id=\"iterations\">Pull request iterations</h2>
<p>An <strong>iteration</strong> here is a <strong>review round</strong>: one verdict, fail or pass, that the independent reviewer posted on the PR. \($p.reviewed) merged PRs have at least one. The other \($p.unreviewed) merged PRs have none (mostly small rule and record changes).</p>
<div class=\"tiles\">
\(tile("\($p.first_pass) of \($p.reviewed)"; "passed first time"; "\(pct($p.first_pass; $p.reviewed))% of reviewed, merged PRs."))
\(tile($p.rounds_mean; "rounds on average"; "\($p.rounds_total) verdicts, \($p.fails) of them “fail”."))
\(tile($p.commits_median_reviewed; "commits, median"; "Reviewed PRs. Unreviewed ones: \($p.commits_median_unreviewed). Includes record-keeping commits (contract, result, verdict)."))
\(tile($p.pushes_after_open_median_reviewed; "pushes after opening, median"; "Reviewed PRs where CI recorded pushes (\($p.pushes_known_reviewed) of \($p.reviewed))."))
</div>
<h3>How many rounds PRs needed</h3>
<div class=\"bars\">
\($p.distribution | map(. as $row | "<div class=\"bar\"><div>\(plural($row.rounds; "round"))</div><div><span class=\"a\" style=\"width:\($row.prs / ([$p.distribution[].prs] | max) * 100 | round)%\"></span></div><div>\(plural($row.prs; "PR"))</div></div>") | join("\n"))
</div>
<h3>Each reviewed PR, newest first</h3>
<p class=\"dim\"><span class=\"fail\">✗</span> failed round, <span class=\"pass\">✓</span> passed (with or without notes). \($p.merged_on_fail | map(pr) | join(" and ")) merged although the last verdict was “fail”; the executive recorded why on the PR or in the task record.</p>
\(table("Reviewed pull requests"; ["PR", "Rounds", "Commits", "Pushes", "Open for"];
  [ $p.list | reverse[] | select(.verdicts | length > 0)
    | [ "\(.n | pr) \(.title | title)\(if .merged then "" else " <em>(still open)</em>" end)",
        "<span style=\"white-space:nowrap\">" + ([ .verdicts | to_entries[]
          | (if .value == "fail" then ["fail", "✗", "fail"] else ["pass", "✓", "pass"] end) as $v
          | "<span class=\"\($v[0])\" aria-hidden=\"true\">\($v[1])</span><span class=\"sr\">Round \(.key + 1): \($v[2]). </span>" ] | join("")) + "</span>",
        .commits, (.pushes // "—"),
        (if .merged then "\(.hours_open) h" else "—" end) ] ]))
<p class=\"dim\">“Open for” is from opening to merge, so it includes waiting for people and for model limits, not only work. Medians: \($p.seconds_open_median_reviewed | mins) for reviewed PRs, \($p.seconds_open_median_unreviewed | dur) for unreviewed ones.</p>

<h2 id=\"ci\">How long CI runs, and how it grew</h2>
<p>Time from start to finish of the Linux CI job on each merge to <code>main</code>, without queueing (median wait: \($c.queue_median) s). Only successful runs. <strong>CI does much more now than at the start</strong>, so do not read the rise as the same work getting slower: most of what runs now did not exist at the start (listed below the charts). \($c.missing | map("\(.pr | pr) is a hatched gap: GitHub started no CI job for it on <code>main</code>\(if .released then ", although it was released" else "" end).") | join(" "))</p>
\(legend([["a", "shell tests of <code>scripts/</code>"], ["b", "install, type check, product and browser tests"], ["c", "everything else (and runs before per-step logs)"]]))
\(chart([ ($c.series + $c.missing | sort_by(.pos))[]
    | if .s then { tip: "#\(.pr): \(.s | dur) — \(.title | plain)",
        parts: [ ["a", .shell], ["b", .node], ["c", ([.s - .shell - .node, 0] | max)] ] }
      else { tip: "#\(.pr): no CI job, so no time", gap: true, parts: [] } end ];
  $top_s; ["\($top_s / 60) min", "\($top_s / 120) min"];
  "CI time per merge to main, rising from \($c.first.s | dur) to \($now.s | dur)"))
\($xaxis)
<h3>Lines of code after the same merges</h3>
\(legend([["d", "product"], ["b", "product tests"], ["c", "scripts, CI and infrastructure"], ["a", "script tests"]]))
\(chart([ ($c.series + $c.missing | sort_by(.pos))[] | { tip: "#\(.pr): \(.total_lines | thousands) lines",
    parts: [ ["d", .lines.product], ["b", .lines.product_tests], ["c", .lines.scripts + .lines.infra], ["a", .lines.script_tests] ] } ];
  $top_l; ["\($top_l / 1000)k", "\($top_l / 2000)k"];
  "Lines of code per merge, rising to \($now.total_lines | thousands)"))
\($xaxis)
<p>Today the product is <strong>\($now.lines.product | thousands) lines</strong>. The other \($not_product | thousands) are its tests (\($now.lines.product_tests | thousands)), the scripts that guard and operate the repository (\($now.lines.scripts | thousands)), their tests (\($now.lines.script_tests | thousands)) and CI and infrastructure files (\($now.lines.infra)). The latest successful run on <code>main</code> made \($now.checks | thousands) checks.</p>

<h3>What was added to CI</h3>
<p>The first measured run (\($c.first.pr | pr)) checked the task records, ran one test file for that checker and linted the shell scripts. The table shows, from the first run with per-step logs onwards, which merges added kinds of work or test files. Existing test files also gained checks along the way.</p>
\(table("Work added to CI"; ["Merge", "Added"];
  [ $c.added | to_entries[] | .key as $i | .value
    | [ (.pr | pr),
        ([ (if $i == 0 then "baseline, much of it already running (first per-step log): " else empty end),
           ([ (.steps[] | sub("^[0-9]+ "; "") | "step “\(h)”"),
              (.vitest[] | "\(.n) \(.kind)"),
              (if (.files | length) > 0 then "test file\(if (.files | length) > 1 then "s" else "" end) \(.files | map("<code>\(h)</code>") | join(", "))" else empty end) ]
            | join("; ")) ] | join("")) ] ]))

<h3>Slower than the merge before</h3>
<p>Every measured merge whose run took at least a minute longer than the previous measured one. These are observed differences between two runs, not time that the merge is known to have added: the same files can take different times. The largest difference seen between runs of unchanged files was between \($c.variation.prs | map(pr) | join(" and ")), which left the measured folders unchanged and ran in \($c.variation.max | dur) and \($c.variation.min | dur). That is one observation, not a limit. A rise can also be a return from an unusually fast run.</p>
\(table("Runs at least a minute slower than the one before"; ["Merge", "CI time", "Change in lines", "Difference in <code>deploy-guard</code> tests", "Difference in product and browser tests"];
  [ $c.jumps[] | [ "\(.pr | pr) \(.title | title)\(if .within_variation then " <em>(no larger than the \($c.variation.max - $c.variation.min) s seen with unchanged files)</em>" else "" end)",
      "\(.from | dur) → \(.to | dur)", (.lines | thousands),
      "\(if .guard >= 0 then "+" else "" end)\(.guard) s", "\(if .node > 0 then "+\(.node)" elif .node < 0 then .node else 0 end) s" ] ]))

<h3>Slowest shell test files in the latest successful run on <code>main</code></h3>
\(table("Slowest shell test files"; ["Test file", "Now", "Checks now", "First measured"];
  [ $c.latest_suites[0:6][] | [ "<code>\(.suite | h)</code>", "\(.s) s", .checks, "\(.first_s) s, \(.first_checks) checks" ] ]))
<p class=\"dim\">The product tests (\($c.latest_vitest[0]) tests plus \($c.latest_vitest[1]) in a browser) take \($now.node | dur) of that run on <code>main</code>, including installing packages. Time per file is the gap between the lines each file prints in the log, so it is close rather than exact.</p>
<p>In total, \($c.jobs) CI jobs used about \($c.runner_minutes | thousands) minutes of GitHub’s machines. Of those, \($c.pull_request_minutes) minutes were spent on jobs triggered by pull requests; the rest on jobs triggered by pushes. \($c.jobs_failed) jobs failed (\($c.jobs_failed_on_abandoned) of them on a PR opened to fail on purpose). The minutes leave out \($c.cancelled) cancelled macOS jobs that never really ran.</p>

<h2 id=\"dora\">The four DORA measures</h2>
<p>DORA is a common set of four measures of how well software gets delivered. <strong>All four cover one window: \($o.days) days, from the first release attempt (\($o.window_start | moment)) to the snapshot (\($m.as_of | moment)).</strong> That is too little to rank against industry benchmarks, and this page does not try.</p>
<div class=\"tiles\">
\(tile("\($o.per_day) / day"; "Deployment frequency"; "\($o.releases_ok) release attempts passed the smoke test in \($o.days) days (\($o.distinct_commits) different commits). Documentation and tooling changes release too: only \($o.releases_with_worker_changes) of the \($o.releases_ok) changed what the product runs."))
\(tile($o.lead.median | mins; "Lead time for changes"; "Median of the \($o.lead.n) PRs merged since the release workflow was introduced (including the one that introduced it), all live in the window: first commit on the PR to a passing release that holds it. For the \($o.lead.workers_n) that changed the product: \($o.lead.workers_median | mins)."))
\(tile("\($o.failure_rate)%"; "Change failure rate"; "\($o.failed) of the \($o.attempts_released) release attempts in the window failed its smoke test. Problems the smoke test missed are not counted."))
\(tile("\($o.recovery[0].job_seconds) s"; "Failed release recovery"; "One case only. This is the whole job: release, failed test and automatic rollback. The change itself went live \($o.recovery[0].until_next_good | mins) later."))
</div>
<h3>Where lead time goes (medians)</h3>
<div class=\"bars\">
\([ ["to open PR", $o.lead.to_open_median, "a"], ["open → merge", $o.lead.to_merge_median, "b"], ["merge → live", $o.lead.to_live_median, "d"] ]
  | (map(.[1]) | max) as $longest
  | map("<div class=\"bar\"><div>\(.[0])</div><div><span class=\"\(.[2])\" style=\"width:\([.[1] / $longest * 100, 1] | max | round)%\"></span></div><div>\(.[1] | if . < 60 then dur else mins end)</div></div>") | join("\n"))
</div>
<p class=\"dim\">Each stage has its own median, so they do not add up to the total. The longest lead time was \($o.lead.longest.total | mins) (\($o.lead.longest.n | pr)).</p>
<h3>Good releases per day (UTC)</h3>
\(legend([["a", "changed the product"], ["c", "did not (docs, tooling, records)"]]))
<div class=\"bars\">
\($o.by_day | map(. as $day | ($o.releases_with_worker_changes_by_day[$day.day] // 0) as $w
  | (if $day.failed > 0 then ", \($day.failed) failed" else "" end) as $failed
  | "<div class=\"bar\"><div>\($day.day + "T00:00:00Z" | date)</div><div style=\"display:flex\"><span class=\"a\" style=\"width:\($w / $top_d * 100)%\"></span><span class=\"c\" style=\"width:\(($day.n - $w) / $top_d * 100)%\"></span></div><div>\($day.n) (\($w))\($failed)</div></div>") | join("\n"))
</div>
<p class=\"dim\">The number in brackets is how many changed the product. The first and last days are only partly covered.</p>
<h3>Trouble the failure rate does not count</h3>
<ul>
<li>\($o.invalid_workflow_runs) runs of the release workflow started no job because the workflow file was invalid, including the first merge that should have released (\(25 | pr)). \(28 | pr) fixed it. \(if $o.invalid_workflow_runs_before_window == $o.invalid_workflow_runs then "All" else $o.invalid_workflow_runs_before_window end) of these runs were before the window above.</li>
<li>\($o.stopped_before_release) re-run, inside the window, stopped at a pre-release check and changed nothing in production.</li>
<li>When this snapshot was taken, \(44 | pr) was still open to stop Cloudflare altering published pages on <code>speck.page</code>. The release smoke test had not caught it.</li>
</ul>
<p class=\"dim\">The last item and the PR numbers in this list were picked by hand from the PR records. The counts are computed.</p>

<h2 id=\"limits\">What this data cannot show</h2>
<ul>
<li><strong>Work before a verdict is posted.</strong> Agents edit, test and redo things locally; none of that is recorded. Reviews done before a PR opened are missed too: the first verdict on \(6 | pr) is already about revision 3.</li>
<li><strong>Whether a round was worth it.</strong> A “fail” counts the same for a serious hole and a one-line test fix.</li>
<li><strong>Real incidents.</strong> There is no production monitoring or incident log in this data, so change failure rate and recovery see only what the release job saw.</li>
<li><strong>Effort and cost.</strong> Elapsed time is not working time, and model usage is not in git or GitHub.</li>
<li><strong>A trend you can extrapolate.</strong> A few days, one project, mostly built from nothing.</li>
</ul>

<details>
<summary>Exact definitions</summary>
<ul>
<li><strong>Review round:</strong> a PR comment whose first line starts with “Independent”, “Round”, “Final”, “Verdict”, “Verification” or a task number, and says “fail” or “pass”.</li>
<li><strong>Left out of PR numbers:</strong> \(plural($p.abandoned; "PR")) closed without merging. The \($p.open) still open is listed but not in the medians or counts of merged PRs.</li>
<li><strong>Push:</strong> a distinct commit on the PR branch that CI ran on. “After opening” means its run started more than a minute after the PR opened.</li>
<li><strong>Release:</strong> an attempt of the production job that got as far as releasing. <strong>Good</strong> if its smoke test passed, <strong>failed</strong> if not. Re-runs count separately.</li>
<li><strong>Changed the product:</strong> since the previous good release, a commit changed product source, a Worker’s configuration, the package lock or the bundled UI files.</li>
<li><strong>DORA window:</strong> from the start of the first release attempt to the snapshot, for all four measures.</li>
<li><strong>Lead time:</strong> PRs merged once the release workflow existed and live within the window, from the author date of their first commit (usually the task contract) to the end of the first good release that includes the merge.</li>
<li><strong>PR titles:</strong> where a title names the UI package or the path it is served from, this page says it in words.</li>
<li><strong>Lines:</strong> all lines, blank and comment lines included, under <code>workers/</code>, <code>packages/</code>, <code>scripts/</code>, <code>infra/*.tf</code> and the workflow files. Vendored and generated SDK files, docs, task records and experiments are left out.</li>
</ul>
</details>
<details>
<summary>All \($c.series | length) CI runs in the charts</summary>
\(table("All CI runs"; ["Merge", "Date", "CI time", "Lines", "Checks"];
  [ ($c.series + $c.missing | sort_by(.pos))[] | [ (.pr | pr), (.at | if . then date else "—" end), (.s | if . then dur else "no CI job" end), (.total_lines | thousands), (.checks // "—") ] ]))
</details>
<p class=\"dim\">Made from public git history and GitHub records. The script, the data snapshot and the calculations are in <a href=\"https://github.com/Danwakeem/spectral-plane/tree/main/work/tasks/T-0027-dora-dashboard\"><code>work/tasks/T-0027-dora-dashboard/</code></a>.</p>
</main>
</body>
</html>"
