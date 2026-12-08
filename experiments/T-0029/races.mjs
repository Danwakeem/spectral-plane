// T-0029: runs the SQL proposed in R-0005 through every ordering of competing requests.
//   node experiments/T-0029/races.mjs        (Node version in .nvmrc; no packages, no network)
// A model, not product code. SQLite in memory stands in for D1 and a Map for R2. Each D1 call or batch is
// one step, because D1 "processes queries one at a time" and a batch is one transaction; each R2 put is one step.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const INIT = readFileSync(new URL("../../workers/api/migrations/0001_init.sql", import.meta.url), "utf8");
// R-0005 §3.1, §6.2 and §7.3.
const EXPAND = `
ALTER TABLE versions ADD COLUMN title TEXT;
CREATE TABLE takedowns (id INTEGER PRIMARY KEY AUTOINCREMENT,
                        artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
                        created_at TEXT NOT NULL, created_by TEXT NOT NULL, undone_at TEXT, undone_by TEXT);
CREATE INDEX takedowns_artifact ON takedowns (artifact_id, id);
CREATE TABLE images (id_hash TEXT PRIMARY KEY, artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
                     r2_key TEXT NOT NULL, content_type TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
                     created_at TEXT NOT NULL, created_by TEXT NOT NULL);
CREATE INDEX images_artifact ON images (artifact_id);`;

const sha = (text) => createHash("sha256").update(text).digest("hex");

function world() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = on");
  db.exec(INIT);
  // Published by increment 1's code before the migration, with increment 1's key and columns.
  db.exec(`INSERT INTO artifacts VALUES ('a', 'One', 1, 't0', 'agent:a');
           INSERT INTO versions VALUES ('a', 1, 'artifacts/a/v1.html', '${sha("one")}', 3, 't0', 'agent:a');
           INSERT INTO links (link_hash, artifact_id, created_at) VALUES ('link', 'a', 't0');`);
  db.exec(EXPAND);
  return { db, r2: new Map([["artifacts/a/v1.html", "one"]]), puts: 0 };
}

/** One transaction. Gives each statement's returned rows if it has RETURNING, else its number of changes. */
const batch = (w, statements) => {
  w.db.exec("BEGIN");
  const results = statements.map(([sql, params]) => {
    const statement = w.db.prepare(sql);
    return /\bRETURNING\b/.test(sql) ? statement.all(params) : statement.run(params).changes;
  });
  w.db.exec("COMMIT");
  return results;
};

// --- the proposed statements ---

const REVISE = [
  // Increment 1 wrote no title on the version row, and the artifact's title is about to change.
  `UPDATE versions SET title = (SELECT title FROM artifacts WHERE id = :id)
    WHERE artifact_id = :id AND version = :base AND title IS NULL
      AND EXISTS (SELECT 1 FROM artifacts WHERE id = :id AND current_version = :base)`,
  `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title)
   SELECT id, :base + 1, :key, :sha, :bytes, :at, :by, COALESCE(:title, title)
     FROM artifacts WHERE id = :id AND current_version = :base`,
  `UPDATE artifacts SET current_version = :base + 1, title = COALESCE(:title, title)
    WHERE id = :id AND current_version = :base`,
];
const pick = (sql, all) => Object.fromEntries(Object.entries(all).filter(([k]) => new RegExp(`:${k}\\b`).test(sql)));

// The one the retry is compared with: same bytes, same author, same title.
const REPLAY = `SELECT 1 FROM versions saved JOIN versions base
    ON base.artifact_id = saved.artifact_id AND base.version = :base
 WHERE saved.artifact_id = :id AND saved.version = :base + 1
   AND saved.sha256 = :sha AND saved.created_by = :by AND saved.title = COALESCE(:title, base.title)`;

const TAKE_DOWN = [
  "INSERT INTO takedowns (artifact_id, created_at, created_by) VALUES (:id, :at, :by) RETURNING id",
  "UPDATE links SET revoked_at = :at WHERE artifact_id = :id",
];
const LATEST = "(SELECT MAX(id) FROM takedowns WHERE artifact_id = :id)";
const PUT_BACK = [
  `UPDATE takedowns SET undone_at = :at, undone_by = :by WHERE id = :takedown AND undone_at IS NULL AND id = ${LATEST}`,
  `UPDATE links SET revoked_at = NULL WHERE artifact_id = :id AND :takedown = ${LATEST}`,
];
const run = (w, sqls, params) => batch(w, sqls.map((sql) => [sql, pick(sql, params)]));

// Increment 1's own viewer query, unchanged: what a guest gets, also after a Worker rollback.
const VIEW = `SELECT v.r2_key FROM links l JOIN artifacts a ON a.id = l.artifact_id
    JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
   WHERE l.link_hash = 'link' AND l.revoked_at IS NULL`;
const view = (w) => {
  const row = w.db.prepare(VIEW).get();
  return row ? w.r2.get(row.r2_key) : null;
};

// --- requests, one generator step per storage call ---

function* revise(w, log, { html, by, base = 1, title = null, sharedKey = false }) {
  const p = { id: "a", base, sha: sha(html), bytes: html.length, at: "t1", by, title };
  const { current_version } = w.db.prepare("SELECT current_version FROM artifacts WHERE id = 'a'").get();
  yield;
  if (current_version === base) {
    p.key = sharedKey ? `artifacts/a/v${base + 1}.html` : `artifacts/a/v${base + 1}-${++w.puts}.html`;
    w.r2.set(p.key, html);
    yield;
    if (run(w, REVISE, p)[2] === 1) {
      log.push({ html, by, saved: base + 1 });
      return;
    }
    yield;
  }
  log.push({ html, by, ...(w.db.prepare(REPLAY).get(pick(REPLAY, p)) ? { replay: base + 1 } : { conflict: true }) });
}
function* takeDown(w, log, { by, at, lateMax = false }) {
  const [[own]] = run(w, TAKE_DOWN, { id: "a", at, by });
  log.push({ down: by });
  yield; // the receipt is on its way, and others can act
  return lateMax ? w.db.prepare("SELECT MAX(id) AS id FROM takedowns WHERE artifact_id = 'a'").get().id : own.id;
}
function* putBack(w, log, { by, takedown }) {
  const restored = run(w, PUT_BACK, { id: "a", at: "t9", by, takedown })[1] > 0;
  log.push({ putBack: takedown, by, answer: restored ? "ok" : "conflict" });
}
/** Takes the page down, waits for the receipt, then undoes the take-down the receipt names. */
function* takeDownThenUndo(w, log, options) {
  const takedown = yield* takeDown(w, log, options);
  log.push({ receipt: takedown, by: options.by });
  yield;
  yield* putBack(w, log, { by: options.by, takedown });
}

/** Runs `check` on the end state of every ordering of the requests' steps. */
function everyOrder(requests, check, setUp = () => {}) {
  let orders = 0;
  const explore = (prefix) => {
    const w = world();
    setUp(w);
    const log = [];
    const live = requests.map(([request, options]) => request(w, log, options));
    const done = live.map(() => false);
    for (const i of prefix) done[i] = live[i].next().done;
    if (done.every(Boolean)) {
      orders++;
      check(w, log);
      return;
    }
    done.forEach((finished, i) => finished || explore([...prefix, i]));
  };
  explore([]);
  return orders;
}
const versions = (w) => w.db.prepare("SELECT * FROM versions ORDER BY version").all();
const wholeHistory = (w) =>
  versions(w).forEach((v, i) => {
    assert.equal(v.version, i + 1);
    assert.equal(sha(w.r2.get(v.r2_key)), v.sha256, `v${v.version} holds other bytes than its row says`);
  });

// 1. Two agents revise version 1: exactly one is saved, the other is told, and every stored version is intact.
let n = everyOrder(
  [[revise, { html: "from A", by: "agent:a", title: "A" }], [revise, { html: "from B", by: "agent:b" }]],
  (w, log) => {
    assert.equal(log.filter((r) => r.saved).length, 1);
    assert.equal(log.filter((r) => r.conflict).length, 1);
    wholeHistory(w);
    assert.equal(versions(w).length, 2);
    assert.equal(versions(w)[0].title, "One");
    assert.equal(view(w), log.find((r) => r.saved).html);
  },
);
console.log(`ok 1: two revisers, ${n} orderings: one saved, one refused, history intact`);

// 2. A request and its retry overlap, with another agent in between: never two copies, never a false success.
n = everyOrder(
  [
    [revise, { html: "from A", by: "agent:a" }],
    [revise, { html: "from A", by: "agent:a" }],
    [revise, { html: "from B", by: "agent:b" }],
  ],
  (w, log) => {
    wholeHistory(w);
    assert.equal(versions(w).length, 2);
    const saved = versions(w)[1].created_by;
    for (const r of log) assert.equal(Boolean(r.conflict), r.by !== saved);
  },
);
console.log(`ok 2: a retry and a rival, ${n} orderings: one copy, each told the truth`);

// 3. The control: increment 1's key scheme (v2.html for both) loses a revision in some ordering.
let broken = 0;
n = everyOrder(
  [
    [revise, { html: "from A", by: "agent:a", sharedKey: true }],
    [revise, { html: "from B", by: "agent:b", sharedKey: true }],
  ],
  (w, log) => {
    if (view(w) !== log.find((r) => r.saved).html) broken++;
  },
);
assert.ok(broken > 0);
console.log(`ok 3: control with increment 1's file names: ${broken} of ${n} orderings show the refused agent's page`);

// 4. A revision never brings back a page that was taken down.
n = everyOrder([[revise, { html: "from A", by: "agent:a" }], [takeDown, { by: "agent:b", at: "t2" }]], (w) => {
  assert.equal(view(w), null);
  assert.equal(versions(w).length, 2);
});
console.log(`ok 4: revise against take-down, ${n} orderings: the page stays down, the revision is kept`);

// 5. Undoing take-down 1 (sent twice) never undoes take-down 2, even with equal clocks.
n = everyOrder(
  [
    [putBack, { by: "agent:a", takedown: 1 }],
    [putBack, { by: "agent:a", takedown: 1 }],
    [takeDown, { by: "agent:b", at: "t1" }],
  ],
  (w, log) => {
    assert.equal(view(w), null);
    const second = log.findIndex((r) => r.down);
    log.forEach((r, i) => r.putBack && assert.equal(r.answer, i < second ? "ok" : "conflict"));
  },
  (w) => run(w, TAKE_DOWN, { id: "a", at: "t1", by: "agent:a" }),
);
const w = world();
run(w, TAKE_DOWN, { id: "a", at: "t1", by: "agent:a" });
run(w, PUT_BACK, { id: "a", at: "t2", by: "agent:a", takedown: 1 });
assert.equal(view(w), "one");
console.log(`ok 5: put back against a second take-down, ${n} orderings: stays down; alone, it comes back`);

// 6. After a Worker rollback, increment 1's nightly clean-up still works with the new tables filled.
run(w, ["UPDATE artifacts SET created_by = 'e2e' WHERE id = :id"], { id: "a" });
w.db.exec("INSERT INTO images VALUES ('i', 'a', 'k', 'image/png', 's', 1, 't', 'e2e')");
for (const table of ["links", "versions"]) w.db.exec(`DELETE FROM ${table} WHERE artifact_id = 'a'`);
w.db.exec("DELETE FROM artifacts WHERE id = 'a'");
for (const table of ["images", "takedowns"]) assert.equal(w.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0);
console.log("ok 6: increment 1's clean-up deletes an artifact that has take-downs and images");

// 7. A's receipt arrives late, and B takes the page down at any moment. The receipt names A's own take-down, so if B's
// came after it and before A's undo, the undo is a conflict and the page stays hidden.
const lateReceipt = (lateMax, check) =>
  everyOrder([[takeDownThenUndo, { by: "agent:a", at: "t1", lateMax }], [takeDown, { by: "agent:b", at: "t1" }]], (w, log) => {
    const at = (test) => log.findIndex(test);
    const undo = log.find((r) => r.putBack);
    const a = at((r) => r.down === "agent:a");
    const b = at((r) => r.down === "agent:b");
    check(w, log, { undo, bFirst: b < a, stale: a < b && b < log.indexOf(undo) });
  });
let stale = 0;
n = lateReceipt(false, (w, log, { undo, bFirst, stale: isStale }) => {
  const { receipt } = log.find((r) => r.receipt);
  assert.equal(w.db.prepare("SELECT created_by FROM takedowns WHERE id = ?").get(receipt).created_by, "agent:a");
  assert.equal(undo.answer, isStale ? "conflict" : "ok");
  // Only when A's take-down is the latest of all does its undo show the page.
  assert.equal(view(w), bFirst ? "one" : null);
  if (isStale) stale++;
});
assert.ok(stale > 0);
console.log(`ok 7: late receipt, ${n} orderings: in the ${stale} where B's take-down came between, conflict and still hidden`);

// 8. The control: a receipt read afterwards with MAX(id) can name B's take-down, and A's undo then shows the page.
let exposed = 0;
n = lateReceipt(true, (w, _log, { stale: isStale }) => {
  if (isStale && view(w) !== null) exposed++;
});
assert.ok(exposed > 0);
console.log(`ok 8: control with a later MAX(id): ${exposed} of ${n} orderings show a page that B had taken down`);
