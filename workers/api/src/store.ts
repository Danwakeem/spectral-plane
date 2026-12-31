import type {
  ArtifactRecord,
  ArtifactStore,
  StoredAbuseCount,
  StoredAbuseNotice,
  CommentOutcome,
  CommentWrite,
  FolderRow,
  ImageType,
  LimitName,
  ListedArtifact,
  MyListedPage,
  PageGrantRole,
  PageSpace,
  ScreenshotTarget,
  SpaceRole,
  StoredChange,
  StoredComment,
  StoredCommentThread,
  StoredDomain,
  StoredSlot,
  StoredVersion,
  Takedown,
  VersionSummary,
  WriteGuard, ChatRow
} from "@spectral/core";
import type { Env } from "./env";

/**
 * Whether the page's owner is suspended (R-0010 S2). Every read a stranger's link can reach asks it, so that a
 * suspended account's links answer as links that never existed, and restoring needs no row to be undone.
 * `artifactId` is an SQL expression. A page with no owner is never suspended.
 */
const suspended = (artifactId: string) =>
  `(EXISTS (SELECT 1 FROM artifacts sa JOIN accounts sc ON sc.id = sa.owner WHERE sa.id = ${artifactId} AND sc.suspended_at IS NOT NULL)` +
  // A page of a shared space is not served while the space's creator is suspended (R-0026 §3, T-0209); a suspended member's pages in another person's space stay.
  ` OR EXISTS (SELECT 1 FROM artifacts sb JOIN spaces sp ON sp.id = sb.owner JOIN accounts sd ON sd.id = sp.created_by WHERE sb.id = ${artifactId} AND sd.suspended_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)))`;

/**
 * Whether account `by` (an SQL expression) may share the page `a` (an alias of `artifacts`) with a person (T-0210): it owns the page, or the page belongs to a shared space `by` is an admin
 * of. Read in the statement that writes. Never a Contributor or a Viewer, and a `spaces` row that is also an account's id counts for nothing.
 */
const mayShare = (a: string, by: string) =>
  `(${a}.owner = ${by} OR EXISTS (SELECT 1 FROM space_members sm WHERE sm.space_id = ${a}.owner AND sm.account_id = ${by} AND sm.role = 'admin' AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sm.space_id)))`;

/**
 * The role of the caller's own grant on the page, as SQL: 'view' or 'edit', or NULL. `account` is an SQL expression (an account id or NULL);
 * the row is read by its whole key, so one row at most (R-0024 I1, R-0020 §5.1). Only `grantee_kind = 'account'` is read.
 */
const grantOf = (artifactId: string, account: string) =>
  `(SELECT pg.role FROM page_grants pg WHERE pg.artifact_id = ${artifactId} AND pg.grantee_kind = 'account' AND pg.grantee_id = ${account})`;
/**
 * The shared space that owns the page, as two SQL columns (R-0026 §2, T-0209): `space_public` (NULL: the page's owner is not a shared space; else its `public_pages`) and
 * `space_role` (the caller's own row of `space_members` for that space, or NULL). Read by the space's own key, so the role is never one of another space. `a` is the artifacts
 * alias, `account` an SQL expression (an account id or NULL).
 */
const spaceOf = (a: string, account: string) =>
  `(SELECT sp.public_pages FROM spaces sp WHERE sp.id = ${a}.owner AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)) AS space_public,
                (SELECT sm.role FROM space_members sm WHERE sm.space_id = ${a}.owner AND sm.account_id = ${account}
                    AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sm.space_id)) AS space_role`;
/**
 * True (as SQL) when `account` is a live account (not suspended, not absorbed) with an admin row in shared space `space` (T-0217): a `spaces` row whose id is no account's. Both are SQL
 * expressions. Read in the statement that writes, so a member removed a moment ago can no longer invite, remove, or change the setting.
 */
const spaceAdminSql = (space: string, account: string) =>
  `(EXISTS (SELECT 1 FROM space_members am JOIN spaces asp ON asp.id = am.space_id
             WHERE am.space_id = ${space} AND am.account_id = ${account} AND am.role = 'admin'
               AND NOT EXISTS (SELECT 1 FROM accounts aa WHERE aa.id = asp.id)
               AND EXISTS (SELECT 1 FROM accounts me WHERE me.id = am.account_id AND me.suspended_at IS NULL AND me.absorbed_into IS NULL)))`;
/** True (as SQL) when shared space `space` has a live admin (not suspended, not absorbed) other than `account` (both SQL expressions): the last-Admin rule counts only these (T-0221). */
const otherLiveAdminSql = (space: string, account: string) =>
  `EXISTS (SELECT 1 FROM space_members oa JOIN accounts oac ON oac.id = oa.account_id
            WHERE oa.space_id = ${space} AND oa.role = 'admin' AND oa.account_id <> ${account} AND oac.suspended_at IS NULL AND oac.absorbed_into IS NULL)`;
/** True (as SQL) when the creator of shared space `space` is suspended: the space is not served, so nothing joins it. */
const creatorSuspendedSql = (space: string) => `EXISTS (SELECT 1 FROM spaces cs JOIN accounts cc ON cc.id = cs.created_by WHERE cs.id = ${space} AND cc.suspended_at IS NOT NULL)`;
const DOMAIN_COLUMNS = "id, owner, hostname, token, state, held, cf_id AS cfId, held_at AS heldAt, reason, list_all AS listAll";
type DomainRow = Omit<StoredDomain, "held" | "listAll"> & { held: number; listAll: number };
const domainRow = (row: DomainRow): StoredDomain => ({ ...row, held: row.held === 1, listAll: row.listAll === 1 });
/** A space role's rank as SQL (`role` is an SQL expression): admin 3, contributor 2, viewer 1, anything else 0. */
const roleRank = (role: string) => `(CASE ${role} WHEN 'admin' THEN 3 WHEN 'contributor' THEN 2 WHEN 'viewer' THEN 1 ELSE 0 END)`;
const spaceRole = (value: unknown): SpaceRole | null => (value === "viewer" || value === "contributor" || value === "admin" ? value : null);
/** The columns of `spaceOf` as the core knows them. A role this code does not know gives no access. */
const spaceFacts = (row: { space_public?: unknown; space_role?: unknown }): PageSpace | null =>
  row.space_public === null || row.space_public === undefined ? null : { role: spaceRole(row.space_role), publicPages: row.space_public === 1 };
/** A stored grant role as the core knows it; anything else (a role a later task writes) gives no access. */
const grantRole = (value: unknown): PageGrantRole | null => (value === "view" || value === "edit" ? value : null);

/** True (as SQL) when the page is public: `visibility` NULL (R-0020 §5.1). A restricted page is served only in the app and the chat view, never by the viewer. */
const isPublic = (artifactId: string) => `(SELECT pv.visibility FROM artifacts pv WHERE pv.id = ${artifactId}) IS NULL`;
/**
 * The one rule for what the viewer may show of a page by its link (aliases `l` of links and `a` of artifacts): a link that is not revoked (a take-down revokes
 * them), a public page, and neither its owner nor its space's creator suspended. Every public read and listing uses it.
 */
const servable = (l: string, a: string) => `${l}.revoked_at IS NULL AND ${a}.visibility IS NULL AND NOT ${suspended(`${a}.id`)}`;
/** The one live link of a page a short name shows (`a` is the artifacts alias): the oldest, if it has several. */
const nameLink = (a: string) => `(SELECT nl.link_hash FROM links nl WHERE nl.artifact_id = ${a}.id AND nl.revoked_at IS NULL ORDER BY nl.created_at, nl.link_hash LIMIT 1)`;
/** The oldest live link of a page whose id is stored (0009), so that the page's address can be written (T-0289). Links made before that keep only their hash. */
const addressableLink = (a: string) =>
  `(SELECT al.link_hash FROM links al WHERE al.artifact_id = ${a}.id AND al.revoked_at IS NULL AND al.link_id IS NOT NULL ORDER BY al.created_at, al.link_hash LIMIT 1)`;
/**
 * On a connected domain (T-0236), `owner` (an SQL parameter) holds the domain's owner and the page must be a public page of theirs; on the viewer's own
 * host it is NULL and this adds nothing. `artifactId` is an SQL expression.
 */
const onSiteSql = (artifactId: string, owner: string) =>
  `(${owner} IS NULL OR EXISTS (SELECT 1 FROM artifacts os WHERE os.id = ${artifactId} AND os.owner = ${owner} AND os.visibility IS NULL))`;
/** True (as SQL) when the owner let visitors change the page's data: `visitor_edits` is 'on' (T-0148). NULL, and anything else, is off. */
const visitorsMayEdit = (artifactId: string) => `(SELECT ve.visitor_edits FROM artifacts ve WHERE ve.id = ${artifactId}) = 'on'`;

/** What the comments of the account's pages take, in bytes (R-0016 §11): counted with its pages and pictures. `owner` is an SQL expression. */
const commentBytes = (owner: string) =>
  `(SELECT COALESCE(SUM(cc.bytes), 0) FROM comment_changes cc JOIN artifacts x ON x.id = cc.artifact_id WHERE x.owner = ${owner})`;

/**
 * True (as SQL) when `account` may publish into the space `space` right now (T-0213): a live account (not suspended, not absorbed) with a Contributor or Admin row in a `spaces` row whose id is
 * no account's; a Contributor only while the space's creator is not suspended (an Admin keeps manage, as `roleOf` gives it). Both are SQL expressions.
 */
const spaceWriterSql = (account: string, space: string) =>
  `(EXISTS (SELECT 1 FROM space_members sm JOIN spaces sp ON sp.id = sm.space_id
             WHERE sm.space_id = ${space} AND sm.account_id = ${account}
               AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)
               AND EXISTS (SELECT 1 FROM accounts me WHERE me.id = sm.account_id AND me.suspended_at IS NULL AND me.absorbed_into IS NULL)
               AND (sm.role = 'admin' OR (sm.role = 'contributor' AND NOT EXISTS (SELECT 1 FROM accounts cr WHERE cr.id = sp.created_by AND cr.suspended_at IS NOT NULL)))))`;

/**
 * The limits of one account's write, as SQL conditions over twelve parameters that start after `at`:
 * owner, bytes added, the day's start, the three default limits, whether a page is added, whether a version
 * is, and for a picture: whether it is one, its page and the two counts of pictures. Each is counted in the
 * statement that writes, so two requests at once cannot both pass.
 */
const guardBinds = (g: WriteGuard) => [
  g.owner, g.addBytes, g.since, g.maxBytes, g.maxPages, g.maxWrites, g.newPage ? 1 : 0, g.newVersion ? 1 : 0,
  g.picture ? 1 : 0, g.picture?.artifactId ?? "", g.picture?.maxPerPage ?? 0, g.picture?.maxPerDay ?? 0,
];
function guardSql(at: number) {
  const at_ = (n: number) => `?${at + n}`;
  const [owner, add, since, maxBytes, maxPages, maxWrites, newPage, newVersion] = [at_(1), at_(2), at_(3), at_(4), at_(5), at_(6), at_(7), at_(8)];
  const [picture, pictureOf, maxOnPage, maxInDay] = [at_(9), at_(10), at_(11), at_(12)];
  // The owner's own limit: an account's row, or a shared space's (T-0209), else the default. A page's owner is one or the other.
  const own = (column: string, fallback: string) =>
    `COALESCE((SELECT ${column} FROM accounts WHERE id = ${owner}), (SELECT ${column} FROM spaces WHERE id = ${owner} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id)), ${fallback})`;
  const storage =
    `((SELECT COALESCE(SUM(v.bytes), 0) FROM versions v JOIN artifacts x ON x.id = v.artifact_id WHERE x.owner = ${owner})` +
    ` + (SELECT COALESCE(SUM(i.bytes), 0) FROM images i JOIN artifacts x ON x.id = i.artifact_id WHERE x.owner = ${owner})` +
    ` + ${commentBytes(owner)}` +
    ` + ${add} <= ${own("limit_bytes", maxBytes)})`;
  const pages = `(${newPage} = 0 OR (SELECT COUNT(*) FROM artifacts WHERE owner = ${owner}) < ${own("limit_pages", maxPages)})`;
  const writes =
    `(${newVersion} = 0 OR (SELECT COUNT(*) FROM versions v JOIN artifacts x ON x.id = v.artifact_id` +
    ` WHERE x.owner = ${owner} AND v.created_at >= ${since}) < ${own("limit_per_day", maxWrites)})`;
  // Pictures count their rows: on the page, and the account's own since the day began.
  const pagePictures = `(${picture} = 0 OR (SELECT COUNT(*) FROM images WHERE artifact_id = ${pictureOf}) < ${maxOnPage})`;
  const dayPictures =
    `(${picture} = 0 OR (SELECT COUNT(*) FROM images i JOIN artifacts x ON x.id = i.artifact_id` +
    ` WHERE x.owner = ${owner} AND i.created_at >= ${since}) < ${maxInDay})`;
  return { storage, pages, writes, pagePictures, dayPictures, all: `${storage} AND ${pages} AND ${writes} AND ${pagePictures} AND ${dayPictures}` };
}

/**
 * SQL for the picture an earlier version of a page left (T-0126): the number of the newest earlier version that has a
 * stored screenshot (`what` "version"), or its R2 key ("key"). Only for the page's CURRENT version, only while it has no
 * screenshot of its own and was saved less than 24 hours ago, and only from the same artifact. The caller has already
 * limited the row to a live, public page, so a taken-down or restricted page never reaches this.
 */
function earlierPictureSql(artifact: string, version: string, what: "version" | "key" = "version"): string {
  const pick = what === "version" ? "p.version" : "p.screenshot_key";
  return `(CASE WHEN ${version}.screenshot_key IS NULL AND ${version}.version = ${artifact}.current_version
                 AND ${version}.created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${PICTURE_KEPT_HOURS} hours')
            THEN (SELECT ${pick} FROM versions p
                   WHERE p.artifact_id = ${artifact}.id AND p.version < ${version}.version AND p.screenshot_key IS NOT NULL
                   ORDER BY p.version DESC LIMIT 1)
            END)`;
}
const PICTURE_KEPT_HOURS = 24;

/** Whether a thread (`t`, an SQL alias) is resolved: its latest resolve or reopen is a resolve. */
const RESOLVED = (t: string) =>
  `(CASE COALESCE((SELECT cr.kind FROM comment_changes cr WHERE cr.thread_id = ${t}.id AND cr.kind IN ('resolve', 'reopen') ORDER BY cr.seq DESC LIMIT 1), 'reopen') WHEN 'resolve' THEN 1 ELSE 0 END)`;

/** The page is shown: a link that is not revoked, and an account that is not suspended. `a` is the artifacts alias. */
const SHOWN = (a: string) =>
  `(EXISTS (SELECT 1 FROM links lk WHERE lk.artifact_id = ${a}.id AND lk.revoked_at IS NULL) AND NOT ${suspended(`${a}.id`)})`;

/**
 * The account's limits for one comment write, as an SQL condition over `?o` (owner), `?s` (since), `?m` (default
 * storage limit), `?w` (writes a day), `?b` (bytes added) and `?g` (1 if the caller is limited). Counted in the
 * statement that writes, so two requests at once cannot both pass.
 */
const commentLimitsSql = (o: string, s: string, m: string, w: string, b: string, g: string) =>
  `(${g} = 0 OR (` +
  `(SELECT COUNT(*) FROM comment_changes cw JOIN artifacts xw ON xw.id = cw.artifact_id WHERE xw.owner = ${o} AND cw.created_at >= ${s}) < ${w}` +
  ` AND (SELECT COALESCE(SUM(v.bytes), 0) FROM versions v JOIN artifacts x ON x.id = v.artifact_id WHERE x.owner = ${o})` +
  ` + (SELECT COALESCE(SUM(i.bytes), 0) FROM images i JOIN artifacts x ON x.id = i.artifact_id WHERE x.owner = ${o})` +
  ` + ${commentBytes(o)} + ${b} <= COALESCE((SELECT limit_bytes FROM accounts WHERE id = ${o}), (SELECT limit_bytes FROM spaces WHERE id = ${o} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id)), ${m})))`;

async function writeComment(env: Env, w: CommentWrite): Promise<CommentOutcome> {
  const g = w.guard;
  // 3 to 8 of every statement: owner, since, default storage limit, writes a day, bytes added, limited.
  const limits = (first: number) => commentLimitsSql(`?${first}`, `?${first + 1}`, `?${first + 2}`, `?${first + 3}`, `?${first + 4}`, `?${first + 5}`);
  const limitBinds = [g?.owner ?? "", g?.since ?? "", g?.maxBytes ?? 0, g?.maxWrites ?? 0, w.bytes, g ? 1 : 0];
  let statements: D1PreparedStatement[];
  if (w.kind === "thread") {
    // ?1 thread id, ?2 artifact, ?3 version, ?4 anchor, ?5 at, ?6 most threads, ?7.. the limits.
    statements = [
      env.DB.prepare(
        `INSERT INTO comment_threads (id, artifact_id, number, version, anchor, created_at)
         SELECT ?1, a.id, COALESCE((SELECT MAX(t.number) FROM comment_threads t WHERE t.artifact_id = a.id), 0) + 1, ?3, ?4, ?5
           FROM artifacts a
          WHERE a.id = ?2 AND a.current_version = ?3 AND ${SHOWN("a")}
            AND (SELECT COUNT(*) FROM comment_threads t WHERE t.artifact_id = a.id) < ?6
            AND ${limits(7)}`,
      ).bind(w.threadId, w.artifactId, w.version, w.anchor, w.at, w.maxThreads, ...limitBinds),
      // The thread's first comment, only if the thread was just made (a fresh random id: nothing else makes it).
      env.DB.prepare(
        `INSERT INTO comments (id, thread_id, artifact_id, body, label, via, via_name, typed, version, created_at)
         SELECT ?1, t.id, t.artifact_id, ?3, ?4, ?5, ?6, ?8, t.version, ?7 FROM comment_threads t
          WHERE t.id = ?2 AND NOT EXISTS (SELECT 1 FROM comments WHERE thread_id = t.id)`,
      ).bind(w.commentId, w.threadId, w.body, w.label, w.via, w.viaName, w.at, w.typed),
    ];
  } else if (w.kind === "reply") {
    // ?1 comment id, ?2 thread id, ?3 artifact, ?4 body, ?5 label, ?6 via, ?7 via name, ?8 at, ?9 most comments, ?10 to ?15 the limits, ?16 typed.
    statements = [
      env.DB.prepare(
        `INSERT INTO comments (id, thread_id, artifact_id, body, label, via, via_name, typed, version, created_at)
         SELECT ?1, t.id, t.artifact_id, ?4, ?5, ?6, ?7, ?16, a.current_version, ?8
           FROM comment_threads t JOIN artifacts a ON a.id = t.artifact_id
          WHERE t.id = ?2 AND t.artifact_id = ?3 AND ${SHOWN("a")}
            AND (SELECT COUNT(*) FROM comments WHERE thread_id = t.id) < ?9
            AND ${limits(10)}`,
      ).bind(w.commentId, w.threadId, w.artifactId, w.body, w.label, w.via, w.viaName, w.at, w.maxComments, ...limitBinds, w.typed),
    ];
  } else {
    // ?1 thread id, ?2 artifact, ?3 kind, ?4 wanted state (1 resolved), ?5 label, ?6 via, ?7 via name, ?8 at, ?9.. the limits.
    statements = [
      env.DB.prepare(
        `INSERT INTO comment_changes (artifact_id, seq, thread_id, kind, comment_id, label, via, via_name, bytes, created_at)
         SELECT t.artifact_id, COALESCE((SELECT MAX(n.seq) FROM comment_changes n WHERE n.artifact_id = t.artifact_id), 0) + 1,
                t.id, ?3, NULL, ?5, ?6, ?7, 0, ?8
           FROM comment_threads t JOIN artifacts a ON a.id = t.artifact_id
          WHERE t.id = ?1 AND t.artifact_id = ?2 AND ${SHOWN("a")} AND ${RESOLVED("t")} <> ?4
            AND ${limits(9)}
         RETURNING seq`,
      ).bind(w.threadId, w.artifactId, w.kind, w.kind === "resolve" ? 1 : 0, w.label, w.via, w.viaName, w.at, ...limitBinds),
    ];
  }
  if (w.kind === "thread" || w.kind === "reply") {
    // The change row of a new comment, only if the comment exists and has none yet: the change number and the bytes
    // that count toward the account's storage.
    statements.push(
      env.DB.prepare(
        `INSERT INTO comment_changes (artifact_id, seq, thread_id, kind, comment_id, label, via, via_name, bytes, created_at)
         SELECT c.artifact_id, COALESCE((SELECT MAX(n.seq) FROM comment_changes n WHERE n.artifact_id = c.artifact_id), 0) + 1,
                c.thread_id, 'comment', c.id, c.label, c.via, c.via_name, ?2, c.created_at
           FROM comments c WHERE c.id = ?1 AND NOT EXISTS (SELECT 1 FROM comment_changes WHERE comment_id = c.id)
         RETURNING seq`,
      ).bind(w.commentId, w.bytes),
      env.DB.prepare("SELECT number FROM comment_threads WHERE id = ?").bind(w.threadId),
    );
  }
  const results = await env.DB.batch<{ seq?: number; number?: number }>(statements);
  if (w.kind === "resolve" || w.kind === "reopen") {
    const seq = results[0]!.results[0]?.seq;
    if (seq !== undefined) return { kind: "done", threadId: w.threadId, number: 0, commentId: null, seq };
  } else {
    // The change row, then the thread's number: both only if the comment was written.
    const seq = results.at(-2)!.results[0]?.seq;
    const number = results.at(-1)!.results[0]?.number;
    if (seq !== undefined && number !== undefined) return { kind: "done", threadId: w.threadId, number, commentId: w.commentId, seq };
  }

  // Nothing was written. Why is read now, only for the answer: it changes nothing.
  const [page, thread, threads, comments, day, storage, resolved] = await env.DB.batch<Record<string, string | number | null>>([
    env.DB.prepare(`SELECT a.current_version AS version, ${SHOWN("a")} AS shown FROM artifacts a WHERE a.id = ?`).bind(w.artifactId),
    env.DB.prepare("SELECT id FROM comment_threads WHERE id = ? AND artifact_id = ?").bind(w.threadId, w.artifactId),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comment_threads WHERE artifact_id = ?").bind(w.artifactId),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE thread_id = ?").bind(w.threadId),
    env.DB.prepare(
      "SELECT COUNT(*) AS n FROM comment_changes cw JOIN artifacts xw ON xw.id = cw.artifact_id WHERE xw.owner = ?1 AND cw.created_at >= ?2",
    ).bind(g?.owner ?? "", g?.since ?? ""),
    env.DB.prepare(`SELECT ${commentLimitsSql("?1", "?2", "?3", "?4", "?5", "?6")} AS ok`).bind(
      g?.owner ?? "", "9999", g?.maxBytes ?? 0, 1_000_000, w.bytes, g ? 1 : 0,
    ),
    env.DB.prepare(`SELECT ${RESOLVED("t")} AS resolved FROM comment_threads t WHERE t.id = ?`).bind(w.threadId),
  ]);
  const found = page!.results[0];
  if (!found || found.shown !== 1) return { kind: "gone" };
  if (w.kind === "thread") {
    if (found.version !== w.version) return { kind: "conflict", version: found.version as number };
  } else if (!thread!.results[0]) {
    return { kind: "gone" };
  }
  if (w.kind === "resolve" || w.kind === "reopen") {
    const now = resolved!.results[0]?.resolved === 1;
    if (now === (w.kind === "resolve")) {
      const newest = await env.DB.prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM comment_changes WHERE artifact_id = ?").bind(w.artifactId).first<{ seq: number }>();
      return { kind: "unchanged", seq: newest!.seq };
    }
  }
  if (w.kind === "thread" && (threads!.results[0]!.n as number) >= w.maxThreads) return { kind: "limit", limit: "threads" };
  if (w.kind === "reply" && (comments!.results[0]!.n as number) >= w.maxComments) return { kind: "limit", limit: "comments" };
  if (g && (day!.results[0]!.n as number) >= g.maxWrites) return { kind: "limit", limit: "day" };
  if (g && storage!.results[0]!.ok === 0) return { kind: "limit", limit: "storage" };
  // Every condition now holds and the write still found nothing: a competing write, or a page taken down between the two.
  return { kind: "gone" };
}

const CHAT_COLUMNS = "id, title, status, artifact_id AS artifactId, created_at AS createdAt, updated_at AS updatedAt";

/**
 * True of the `artifacts` row being written to while it is a person's private page (T-0263): restricted, owned by an account (so not a
 * shared space's), shared with nobody and with no invite that could still be used. ?6 is the time of the write.
 */
const ONLY_PRIVATE = ` AND visibility = 'restricted'
  AND EXISTS (SELECT 1 FROM accounts po WHERE po.id = artifacts.owner)
  AND NOT EXISTS (SELECT 1 FROM page_grants pg WHERE pg.artifact_id = artifacts.id)
  AND NOT EXISTS (SELECT 1 FROM invites pi WHERE pi.kind = 'page' AND pi.target_id = artifacts.id AND pi.used_at IS NULL AND pi.revoked_at IS NULL AND pi.expires_at > ?6)`;

// These tables are never read through withSession: a lagging copy could show what
// was since revoked, or refuse an agent its own update (R-0005 §3.3).

/**
 * SQL for the hold of T-0094, true when the session `fp` may change the account `acct`'s ways now. The hold reads the account's
 * durable record of a join (`email_joined_at`), never the ways it has now: for `JOINED_WAY_HOLD_DAYS` after that time (`cut` is
 * now less that long, as a stored time) the session must exist and have come in by an identity (provider AND subject, recorded
 * on the session) that is still on the account and was added strictly before the record, or, when `own` names a provider, by
 * that provider's identity (removing the way you came in by is only a sign-out). Compared where it is written, in the statement.
 */
const mayChangeWays = (acct: number, fp: number, cut: number, own: number | null) =>
  `(NOT EXISTS (SELECT 1 FROM accounts j WHERE j.id = ?${acct} AND j.email_joined_at > ?${cut})
    OR EXISTS (SELECT 1 FROM sessions s JOIN identities v ON v.account_id = s.account_id AND v.provider = s.via_provider AND v.subject = s.via_subject
                WHERE s.fingerprint = ?${fp} AND s.account_id = ?${acct}
                  AND (${own === null ? "0" : `v.provider = ?${own}`} OR v.created_at < (SELECT email_joined_at FROM accounts WHERE id = ?${acct}))))`;

export function artifactStore(env: Env): ArtifactStore {
  const put = (key: string, html: Uint8Array) =>
    env.ARTIFACTS.put(key, html, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  const versionOf: ArtifactStore["versionOf"] = (artifactId, version) =>
    env.DB.prepare(
      `SELECT v.r2_key AS key, v.sha256, v.bytes, v.created_by AS createdBy, COALESCE(v.title, a.title) AS title
         FROM versions v JOIN artifacts a ON a.id = v.artifact_id
        WHERE v.artifact_id = ? AND v.version = ?`,
    )
      .bind(artifactId, version)
      .first<StoredVersion>();

  async function breach(g: WriteGuard): Promise<LimitName | null> {
    const sql = guardSql(0);
    const row = await env.DB.prepare(
      `SELECT ${sql.storage} AS storage, ${sql.pages} AS pages, ${sql.writes} AS writes,
              ${sql.pagePictures} AS pagePictures, ${sql.dayPictures} AS dayPictures`,
    )
      .bind(...guardBinds(g))
      .first<{ storage: number; pages: number; writes: number; pagePictures: number; dayPictures: number }>();
    if (row?.storage === 0) return "storage";
    if (row?.pages === 0) return "pages";
    if (row?.writes === 0) return "writes";
    if (row?.pagePictures === 0) return "pagePictures";
    if (row?.dayPictures === 0) return "dayPictures";
    return null;
  }

  return {
    // R2 first, then one D1 transaction: the worst case is an orphan blob, never a dangling row.
    async create(a, guard) {
      const key = `artifacts/${a.artifactId}/v${a.version}.html`;
      await put(key, a.html);
      // Into a space: the publisher is a live Contributor or Admin of it as the row is written (T-0213). Always with a guard (a person's key), so its parameters 20 and 21 follow the guard's.
      const intoSpace = a.intoSpaceBy !== undefined && guard !== undefined;
      if (a.intoSpaceBy !== undefined && !guard) throw new Error("a publish into a space needs a guard");
      // The artifact row is written only within the limits; the other two only if it was written.
      const results = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO artifacts (id, title, current_version, created_at, created_by, owner, visibility)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE ${guard ? guardSql(7).all : "1"}${intoSpace ? ` AND ${spaceWriterSql("?20", "?21")}` : ""}`,
        ).bind(a.artifactId, a.title, a.version, a.createdAt, a.createdBy, a.owner, a.visibility, ...(guard ? guardBinds(guard) : []), ...(intoSpace ? [a.intoSpaceBy, a.owner] : [])),
        env.DB.prepare(
          `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title, preview_slot)
           SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM artifacts WHERE id = ?1`,
        ).bind(a.artifactId, a.version, key, a.sha256, a.html.byteLength, a.createdAt, a.createdBy, a.title, a.previewSlot),
        env.DB.prepare("INSERT INTO links (link_hash, artifact_id, created_at, link_id) SELECT ?1, id, ?3, ?4 FROM artifacts WHERE id = ?2").bind(
          a.linkHash,
          a.artifactId,
          a.createdAt,
          a.linkId,
        ),
      ]);
      if (results[0]!.meta.changes === 1) return null;
      // Refused: the file is not used. Why is read now, only for the answer.
      await env.ARTIFACTS.delete(key);
      if (a.intoSpaceBy !== undefined) {
        const may = await env.DB.prepare(`SELECT ${spaceWriterSql("?1", "?2")} AS may`).bind(a.intoSpaceBy, a.owner).first<{ may: number }>();
        if (may?.may !== 1) return "no_space";
      }
      const over = guard && (await breach(guard));
      if (!over) throw new Error("an artifact was not stored");
      return over;
    },

    breach,

    async find(artifactId, versionLimit, account) {
      // One transaction, so the current version and the history agree.
      const [artifact, versions, takedowns] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare(
          `SELECT a.id, a.title, a.current_version, a.created_at, a.created_by, a.owner, a.visibility,
                  l.created_at AS link_created_at, l.revoked_at AS link_revoked_at,
                  ${suspended("a.id")} AS owner_suspended, ${grantOf("a.id", "?2")} AS grant_role, ${spaceOf("a", "?2")}
             FROM artifacts a LEFT JOIN links l ON l.artifact_id = a.id
            WHERE a.id = ?1`,
        ).bind(artifactId, account ?? null),
        env.DB.prepare(
          `SELECT v.version, COALESCE(v.title, a.title) AS title, v.created_at AS createdAt,
                  v.created_by AS createdBy, v.bytes, v.sha256
             FROM versions v JOIN artifacts a ON a.id = v.artifact_id
            WHERE v.artifact_id = ?
            ORDER BY v.version DESC LIMIT ?`,
        ).bind(artifactId, versionLimit),
        env.DB.prepare(
          `SELECT id, created_at AS createdAt, created_by AS createdBy
             FROM takedowns WHERE artifact_id = ? ORDER BY id DESC LIMIT 1`,
        ).bind(artifactId),
      ]);
      const row = artifact!.results[0];
      if (!row) return null;
      const record: ArtifactRecord & { owner: string | null; ownerSuspended: boolean; grant: PageGrantRole | null; space: PageSpace | null } = {
        owner: row.owner as string | null,
        ownerSuspended: row.owner_suspended === 1,
        grant: grantRole(row.grant_role),
        space: spaceFacts(row),
        artifactId: row.id as string,
        title: row.title as string,
        version: row.current_version as number,
        createdAt: row.created_at as string,
        createdBy: row.created_by as string,
        link: row.link_created_at
          ? { createdAt: row.link_created_at as string, revokedAt: row.link_revoked_at as string | null }
          : null,
        takedown: (takedowns!.results[0] as unknown as Takedown | undefined) ?? null,
        versions: versions!.results as unknown as VersionSummary[],
        visibility: row.visibility === "restricted" ? "restricted" : "public",
      };
      return record;
    },

    async findByLink(linkHash) {
      return env.DB.prepare("SELECT artifact_id FROM links WHERE link_hash = ?")
        .bind(linkHash)
        .first<string>("artifact_id");
    },

    async list({ onlyE2e, owner, all, words, before, limit, shownOnly }) {
      // One `instr` test for each word, the word bound as a parameter. Not `LIKE`: D1 refuses a `LIKE` pattern over 50 bytes, and a
      // word may be 100 characters long. `instr` takes the word as plain text, so `%`, `_` and `\` match as themselves and nothing
      // needs escaping; `lower` on both sides ignores case as `LIKE` does (ASCII letters). The text of the statement depends
      // only on how many words there are, never on what they say.
      const titleHas = words.map((_, i) => `AND instr(lower(COALESCE(v.title, a.title)), lower(?${8 + i})) > 0`).join(" ");
      const { results } = await env.DB.prepare(
        `SELECT a.id AS artifactId, COALESCE(v.title, a.title) AS title, a.created_at AS createdAt,
                v.created_at AS updatedAt, a.current_version AS currentVersion, a.created_by AS createdBy,
                a.owner AS account,
                EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AS live
           FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
          WHERE ((?6 = 1 AND a.created_by <> 'e2e')
                 OR (?6 = 0 AND ((?5 IS NULL AND a.owner IS NULL AND (a.created_by = 'e2e') = ?1) OR a.owner = ?5)))
            AND (?2 IS NULL OR a.created_at < ?2 OR (a.created_at = ?2 AND a.id < ?3))
            AND (?7 = 0 OR ${SHOWN("a")})
            ${titleHas}
          ORDER BY a.created_at DESC, a.id DESC LIMIT ?4`,
      )
        .bind(
          onlyE2e ? 1 : 0,
          before?.createdAt ?? null,
          before?.artifactId ?? null,
          limit,
          owner,
          all ? 1 : 0,
          shownOnly ? 1 : 0,
          ...words,
        )
        .all<Omit<ListedArtifact, "live"> & { live: number }>();
      return results.map((row) => ({ ...row, live: row.live === 1 }));
    },

    async listMine({ owner, house, words, before, limit, only, granted, viewer, shownOnly }) {
      // As in `list`: one `instr` test for each word, the word bound as a parameter (placeholders 10 and up). ?8 is the person whose pins show (the owner, unless it is a space's list), ?9 whether only shown pages are listed.
      const titleHas = words.map((_, i) => `AND instr(lower(COALESCE(v.title, a.title)), lower(?${10 + i})) > 0`).join(" ");
      const { results } = await env.DB.prepare(
        `SELECT a.id AS artifactId, COALESCE(v.title, a.title) AS title, a.created_at AS createdAt,
                v.created_at AS updatedAt,
                (SELECT COUNT(*) FROM versions n WHERE n.artifact_id = a.id) AS versions,
                EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AS live,
                (SELECT l.link_id FROM links l WHERE l.artifact_id = a.id AND l.link_id IS NOT NULL ORDER BY l.created_at LIMIT 1) AS linkId,
                (SELECT t.id FROM takedowns t WHERE t.artifact_id = a.id AND t.undone_at IS NULL ORDER BY t.id DESC LIMIT 1) AS takedownId,
                EXISTS (SELECT 1 FROM takedowns f WHERE f.artifact_id = a.id AND f.undone_at IS NULL AND f.created_by = 'founder') AS byFounder,
                (SELECT COUNT(*) FROM comment_threads ct WHERE ct.artifact_id = a.id AND NOT ${RESOLVED("ct")}) AS openComments,
                pff.id AS folderId,
                pin.pinned_at AS pinnedAt,
                a.visibility AS visibility,
                a.visitor_edits AS visitorEdits,
                (SELECT pn.name FROM page_names pn WHERE pn.artifact_id = a.id AND pn.owner = a.owner) AS shortName,
                (SELECT dm.hostname FROM domains dm WHERE dm.owner = a.owner AND dm.state = 'live') AS domain
           FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
           LEFT JOIN page_folders pf ON pf.artifact_id = a.id AND pf.owner = ?1
           LEFT JOIN folders pff ON pff.id = pf.folder_id AND pff.owner = ?1
           LEFT JOIN page_pins pin ON pin.artifact_id = a.id AND pin.owner = ?8
          WHERE (?9 = 0 OR (EXISTS (SELECT 1 FROM links sl WHERE sl.artifact_id = a.id AND sl.revoked_at IS NULL) AND NOT ${suspended("a.id")}))
            AND (a.owner = ?1 OR (?2 = 1 AND a.owner IS NULL AND a.created_by <> 'e2e')
                 OR (?7 = 1 AND ?6 IS NOT NULL AND ${grantOf("a.id", "?1")} IS NOT NULL))
            AND (?3 IS NULL OR a.created_at < ?3 OR (a.created_at = ?3 AND a.id < ?4))
            AND (?6 IS NULL OR a.id = ?6)
            ${titleHas}
          ORDER BY a.created_at DESC, a.id DESC LIMIT ?5`,
      )
        .bind(owner, house ? 1 : 0, before?.createdAt ?? null, before?.artifactId ?? null, limit, only ?? null, granted ? 1 : 0, viewer ?? owner, shownOnly ? 1 : 0, ...words)
        .all<{
          artifactId: string;
          title: string;
          createdAt: string;
          updatedAt: string;
          versions: number;
          live: number;
          linkId: string | null;
          takedownId: number | null;
          byFounder: number;
          openComments: number;
          folderId: string | null;
          pinnedAt: string | null;
          visibility: string | null;
          visitorEdits: string | null;
          shortName: string | null;
          domain: string | null;
        }>();
      return results.map(({ takedownId, visibility, visitorEdits, byFounder, live, ...row }): MyListedPage => ({
        ...row,
        visibility: visibility === "restricted" ? "restricted" : null,
        // Only a public page can have it: the setting is cleared when a page is made restricted, and ignored by every reader of a restricted page.
        visitorsCanChange: visibility !== "restricted" && visitorEdits === "on",
        live: live === 1,
        takedown: takedownId === null ? null : { id: takedownId, byFounder: byFounder === 1 },
      }));
    },

    async listShared({ account, words, before, limit }) {
      // Starts from the caller's own grant rows (index page_grants_grantee), then the pages. As in `list`: one `instr` test for each word, the word bound as a parameter (placeholders 5 and up). The only account bound is the caller's own.
      const titleHas = words.map((_, i) => `AND instr(lower(COALESCE(v.title, a.title)), lower(?${5 + i})) > 0`).join(" ");
      const { results } = await env.DB.prepare(
        `SELECT a.id AS artifactId, COALESCE(v.title, a.title) AS title, a.created_at AS createdAt, v.created_at AS updatedAt,
                (SELECT COUNT(*) FROM versions n WHERE n.artifact_id = a.id) AS versions,
                pg.role AS role,
                oa.display_name AS ownerName
           FROM page_grants pg JOIN artifacts a ON a.id = pg.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
           LEFT JOIN accounts oa ON oa.id = a.owner
          WHERE pg.grantee_kind = 'account' AND pg.grantee_id = ?1 AND pg.role IN ('view', 'edit')
            AND a.owner <> ?1 AND a.created_by <> 'e2e'
            AND (oa.id IS NOT NULL OR EXISTS (SELECT 1 FROM spaces sp WHERE sp.id = a.owner))
            AND NOT ${suspended("a.id")}
            AND NOT EXISTS (SELECT 1 FROM space_members sm WHERE sm.space_id = a.owner AND sm.account_id = ?1 AND oa.id IS NULL)
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL)
            AND (?2 IS NULL OR a.created_at < ?2 OR (a.created_at = ?2 AND a.id < ?3))
            ${titleHas}
          ORDER BY a.created_at DESC, a.id DESC LIMIT ?4`,
      )
        .bind(account, before?.createdAt ?? null, before?.artifactId ?? null, limit, ...words)
        .all<{ artifactId: string; title: string; createdAt: string; updatedAt: string; versions: number; role: string; ownerName: string | null }>();
      return results.flatMap(({ role, ...row }) => {
        const granted = grantRole(role);
        return granted === null ? [] : [{ ...row, role: granted }];
      });
    },

    async listFolders(owner, shownOnly) {
      // A space's Viewer or Contributor counts only the pages they are shown: an archived page is not told by a number.
      const { results } = await env.DB.prepare(
        `SELECT f.id, f.name, f.parent_id AS parentId, f.created_at AS createdAt,
                (SELECT COUNT(*) FROM page_folders p WHERE p.folder_id = f.id AND p.owner = f.owner
                    AND (?2 = 0 OR (EXISTS (SELECT 1 FROM links sl WHERE sl.artifact_id = p.artifact_id AND sl.revoked_at IS NULL) AND NOT ${suspended("p.artifact_id")}))) AS pages
           FROM folders f WHERE f.owner = ?1 ORDER BY f.created_at, f.id`,
      )
        .bind(owner, shownOnly ? 1 : 0)
        .all<FolderRow>();
      return results;
    },

    async listSpaces(account) {
      const { results } = await env.DB.prepare(
        `SELECT sp.id AS id, sp.name AS name, sm.role AS role, sp.public_pages AS publicPages FROM space_members sm JOIN spaces sp ON sp.id = sm.space_id
          WHERE sm.account_id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)
            AND (sm.role = 'admin' OR NOT EXISTS (SELECT 1 FROM accounts cr WHERE cr.id = sp.created_by AND cr.suspended_at IS NOT NULL))
          ORDER BY lower(sp.name), sp.id`,
      )
        .bind(account)
        .all<{ id: string; name: string; role: string; publicPages: number }>();
      return results.flatMap((row) => {
        const role = spaceRole(row.role);
        return role === null ? [] : [{ id: row.id, name: row.name, role, publicPages: row.publicPages === 1 }];
      });
    },

    async memberSpace(id, account) {
      const row = await env.DB.prepare(
        `SELECT sp.public_pages AS publicPages, sp.name AS name,
                (SELECT sm.role FROM space_members sm WHERE sm.space_id = sp.id AND sm.account_id = ?2) AS role,
                EXISTS (SELECT 1 FROM accounts cr WHERE cr.id = sp.created_by AND cr.suspended_at IS NOT NULL) AS creatorSuspended
           FROM spaces sp WHERE sp.id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)`,
      )
        .bind(id, account)
        .first<{ publicPages: number; name: string; role: string | null; creatorSuspended: number }>();
      return row ? { name: row.name, role: spaceRole(row.role), publicPages: row.publicPages === 1, creatorSuspended: row.creatorSuspended === 1 } : null;
    },

    async getDefaultSpace(account, kind, credentialId) {
      return env.DB.prepare("SELECT space_id FROM agent_default_space WHERE account_id = ? AND kind = ? AND credential_id = ?").bind(account, kind, credentialId).first<string>("space_id");
    },

    async setDefaultSpace(d) {
      if (d.space === null) {
        await env.DB.prepare("DELETE FROM agent_default_space WHERE account_id = ? AND kind = ? AND credential_id = ?").bind(d.account, d.kind, d.credentialId).run();
        return true;
      }
      // One statement: written only while the person may publish in the space, as a publish into it checks.
      const written = await env.DB.prepare(
        `INSERT INTO agent_default_space (account_id, kind, credential_id, space_id, set_at)
         SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${spaceWriterSql("?1", "?4")}
         ON CONFLICT (account_id, kind, credential_id) DO UPDATE SET space_id = excluded.space_id, set_at = excluded.set_at`,
      )
        .bind(d.account, d.kind, d.credentialId, d.space, d.at)
        .run();
      return written.meta.changes === 1;
    },

    async listDefaultSpaces(account) {
      const rows = await env.DB.prepare("SELECT kind, credential_id, space_id FROM agent_default_space WHERE account_id = ? LIMIT 100").bind(account).all<{ kind: string; credential_id: string; space_id: string }>();
      return rows.results.flatMap((r) => (r.kind === "key" || r.kind === "agent" ? [{ kind: r.kind, credentialId: r.credential_id, space: r.space_id }] : []));
    },

    async clearDefaultSpace(account, kind, credentialId) {
      await env.DB.prepare("DELETE FROM agent_default_space WHERE account_id = ? AND kind = ? AND credential_id = ?").bind(account, kind, credentialId).run();
    },

    async agentDefaultSpaceOf(account, from) {
      // The same rows in the same order as the carry below.
      return env.DB.prepare(
        `SELECT space_id FROM agent_default_space WHERE account_id = ?1 AND kind = 'agent' AND credential_id IN (SELECT value FROM json_each(?2)) ORDER BY set_at DESC, credential_id LIMIT 1`,
      )
        .bind(account, JSON.stringify(from))
        .first<string>("space_id");
    },

    async carryAgentDefaultSpace(account, from, to) {
      // The ids go as one JSON array: one parameter however many grants are replaced. The replaced rows stay: a replaced grant that still answers keeps its space.
      await env.DB.prepare(
        `INSERT OR REPLACE INTO agent_default_space (account_id, kind, credential_id, space_id, set_at)
         SELECT account_id, kind, ?3, space_id, set_at FROM agent_default_space
          WHERE account_id = ?1 AND kind = 'agent' AND credential_id IN (SELECT value FROM json_each(?2)) ORDER BY set_at DESC, credential_id LIMIT 1`,
      )
        .bind(account, JSON.stringify(from), to)
        .run();
    },

    async createSpace({ id, name, createdBy, at, max }) {
      // Both statements run in one batch (one transaction; D1 runs batches one after another), so two creates at once cannot both pass a cap. The first writes only if the
      // creator is a live account under both caps and the fresh id is no account's; the second makes the creator its admin only if the first wrote the space.
      const [made, member] = await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO spaces (id, name, created_by, created_at)
           SELECT ?1, ?2, ?3, ?4
            WHERE EXISTS (SELECT 1 FROM accounts c WHERE c.id = ?3 AND c.suspended_at IS NULL AND c.absorbed_into IS NULL)
              AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.id = ?1)
              AND (SELECT COUNT(*) FROM spaces WHERE created_by = ?3) < COALESCE((SELECT limit_spaces FROM accounts WHERE id = ?3), ?5)
              AND (SELECT COUNT(*) FROM space_members WHERE account_id = ?3) < ?6`,
        ).bind(id, name, createdBy, at, max.created, max.member),
        env.DB.prepare(
          `INSERT INTO space_members (space_id, account_id, role, added_at)
           SELECT ?1, ?2, 'admin', ?3 WHERE EXISTS (SELECT 1 FROM spaces WHERE id = ?1 AND created_by = ?2 AND created_at = ?3)
              AND NOT EXISTS (SELECT 1 FROM space_members WHERE space_id = ?1)`,
        ).bind(id, createdBy, at),
      ]);
      if (made!.meta.changes === 1 && member!.meta.changes === 1) return { kind: "created" } as const;
      const row = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM spaces WHERE created_by = ?1) AS made, (SELECT COUNT(*) FROM space_members WHERE account_id = ?1) AS member,
                COALESCE((SELECT limit_spaces FROM accounts WHERE id = ?1), ?2) AS cap`,
      )
        .bind(createdBy, max.created)
        .first<{ made: number; member: number; cap: number }>();
      if (row && row.made >= row.cap) return { kind: "created_limit", max: row.cap } as const;
      if (row && row.member >= max.member) return { kind: "member_limit" } as const;
      return { kind: "refused" } as const;
    },

    async movePage({ artifactId, from, to, caller, at, defaults }) {
      // ?1 page, ?2 from, ?3 to, ?4 caller, ?5 at, ?6 default bytes, ?7 default pages. Every condition is read in the statement that writes (the move changes who owns the page).
      const own = (column: string, fallback: string) =>
        `COALESCE((SELECT ${column} FROM accounts WHERE id = ?3), (SELECT ${column} FROM spaces WHERE id = ?3 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id)), ${fallback})`;
      const forbids = `EXISTS (SELECT 1 FROM spaces sp WHERE sp.id = ?3 AND sp.public_pages = 0 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id))`;
      const pageBytes =
        `((SELECT COALESCE(SUM(v.bytes), 0) FROM versions v WHERE v.artifact_id = ?1) + (SELECT COALESCE(SUM(i.bytes), 0) FROM images i WHERE i.artifact_id = ?1)` +
        ` + (SELECT COALESCE(SUM(cc.bytes), 0) FROM comment_changes cc WHERE cc.artifact_id = ?1))`;
      const used = `((SELECT COALESCE(SUM(v.bytes), 0) FROM versions v JOIN artifacts x ON x.id = v.artifact_id WHERE x.owner = ?3)
                      + (SELECT COALESCE(SUM(i.bytes), 0) FROM images i JOIN artifacts x ON x.id = i.artifact_id WHERE x.owner = ?3) + ${commentBytes("?3")})`;
      const roomForPage = `(SELECT COUNT(*) FROM artifacts WHERE owner = ?3) < ${own("limit_pages", "?7")}`;
      const roomForBytes = `${used} + ${pageBytes} <= ${own("limit_bytes", "?6")}`;
      const into = `(?3 = ?4 OR EXISTS (SELECT 1 FROM space_members tm JOIN spaces ts ON ts.id = tm.space_id
                      WHERE tm.space_id = ?3 AND tm.account_id = ?4 AND tm.role IN ('contributor', 'admin') AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ts.id)
                        AND NOT EXISTS (SELECT 1 FROM accounts cr WHERE cr.id = ts.created_by AND cr.suspended_at IS NOT NULL)))`;
      const results = await env.DB.batch([
        env.DB.prepare(
          `UPDATE artifacts SET owner = ?3,
                  visibility = CASE WHEN ${forbids} THEN 'restricted' ELSE visibility END,
                  visitor_edits = CASE WHEN ${forbids} THEN NULL ELSE visitor_edits END
            WHERE id = ?1 AND owner = ?2 AND ?2 <> ?3 AND created_by <> 'e2e' AND ${mayShare("artifacts", "?4")}
              AND EXISTS (SELECT 1 FROM accounts me WHERE me.id = ?4 AND me.suspended_at IS NULL AND me.absorbed_into IS NULL)
              AND EXISTS (SELECT 1 FROM links lk WHERE lk.artifact_id = artifacts.id AND lk.revoked_at IS NULL) AND NOT ${suspended("artifacts.id")}
              AND ${into} AND ${roomForPage} AND ${roomForBytes}`,
        ).bind(artifactId, from, to, caller, at, defaults.bytes, defaults.pages),
        // The filing is in the old owner's folders: whatever folder row of another owner than the page's now ties it is dropped (nothing is filed into the new owner's folders).
        env.DB.prepare(`DELETE FROM page_folders WHERE artifact_id = ?1 AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND a.owner <> page_folders.owner)`).bind(artifactId),
        // A short name is the old owner's address for the page (T-0246): it goes with the move, so it never comes back with other content or on another owner's domain.
        env.DB.prepare(`DELETE FROM page_names WHERE artifact_id = ?1 AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND a.owner <> page_names.owner)`).bind(artifactId),
        // Links made under the old owner's authority end. A person who accepted one earlier keeps their grant.
        env.DB.prepare(
          `UPDATE invites SET revoked_at = ?5 WHERE kind = 'page' AND target_id = ?1 AND used_at IS NULL AND revoked_at IS NULL
              AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND a.owner = ?3)`,
        ).bind(artifactId, from, to, caller, at),
      ]);
      if (results[0]!.meta.changes === 1) return "moved";
      const why = await env.DB.prepare(`SELECT (${roomForPage}) AS pageRoom, (${roomForBytes}) AS byteRoom FROM artifacts WHERE id = ?1`)
        .bind(artifactId, from, to, caller, at, defaults.bytes, defaults.pages)
        .first<{ pageRoom: number; byteRoom: number }>();
      if (why && why.pageRoom === 0) return "limit_pages";
      if (why && why.byteRoom === 0) return "limit_bytes";
      return "refused";
    },

    async createFolder(f) {
      try {
        // One statement: the count, the parent's owner and the insert cannot be split by another request. The unique index refuses a name taken in the place.
        const made = await env.DB.prepare(
          `INSERT INTO folders (id, owner, name, parent_id, created_at)
           SELECT ?1, ?2, ?3, ?4, ?5
            WHERE (SELECT COUNT(*) FROM folders WHERE owner = ?2) < ?6
              AND (?4 IS NULL OR EXISTS (SELECT 1 FROM folders WHERE id = ?4 AND owner = ?2))`,
        )
          .bind(f.id, f.owner, f.name, f.parentId, f.createdAt, f.max)
          .run();
        return made.meta.changes === 1;
      } catch {
        return false;
      }
    },

    async renameFolder(owner, id, name) {
      try {
        const done = await env.DB.prepare("UPDATE folders SET name = ? WHERE id = ? AND owner = ?").bind(name, id, owner).run();
        return done.meta.changes === 1 ? "renamed" : "missing";
      } catch {
        return "exists";
      }
    },

    async setPin(owner, artifactId, at) {
      await (at === null
        ? env.DB.prepare("DELETE FROM page_pins WHERE owner = ? AND artifact_id = ?").bind(owner, artifactId)
        : env.DB.prepare("INSERT INTO page_pins (owner, artifact_id, pinned_at) VALUES (?1, ?2, ?3) ON CONFLICT (owner, artifact_id) DO NOTHING").bind(owner, artifactId, at)
      ).run();
    },

    async setPageName({ artifactId, owner, name, at }) {
      // ?1 page, ?2 owner. The page's owner and the domain are read in the statement that writes, so a page moved in between gets no name.
      const hasDomain = `EXISTS (SELECT 1 FROM domains d WHERE d.owner = ?2 AND d.state <> 'removing')`;
      const mine = `EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND a.owner = ?2)`;
      let changes: number;
      try {
        const done = await (name === null
          ? env.DB.prepare(`DELETE FROM page_names WHERE artifact_id = ?1 AND ${mine} AND ${hasDomain}`).bind(artifactId, owner)
          : env.DB.prepare(
              `INSERT INTO page_names (artifact_id, owner, name, set_at) SELECT ?1, ?2, ?3, ?4 WHERE ${mine} AND ${hasDomain}
               ON CONFLICT (artifact_id) DO UPDATE SET owner = excluded.owner, name = excluded.name, set_at = excluded.set_at`,
            ).bind(artifactId, owner, name, at)
        ).run();
        changes = done.meta.changes;
      } catch (error) {
        if (/UNIQUE constraint/i.test(String(error instanceof Error ? error.message : error))) return "taken";
        throw error;
      }
      if (changes > 0) return "set";
      const why = await env.DB.prepare(`SELECT ${mine} AS mine, ${hasDomain} AS domain`).bind(artifactId, owner).first<{ mine: number; domain: number }>();
      if (!why || why.mine === 0) return "none";
      // Removing a name the page does not have changes nothing and is done.
      return why.domain === 0 ? "no_domain" : "set";
    },

    async findByName(owner, name) {
      return env.DB.prepare("SELECT a.id FROM page_names n JOIN artifacts a ON a.id = n.artifact_id AND a.owner = n.owner WHERE n.owner = ?1 AND n.name = ?2")
        .bind(owner, name)
        .first<string>("id");
    },

    async ownedPages(owner, house, ids) {
      if (ids.length === 0) return [];
      const { results } = await env.DB.prepare(
        `SELECT id FROM artifacts
          WHERE id IN (SELECT value FROM json_each(?3)) AND (owner = ?1 OR (?2 = 1 AND owner IS NULL AND created_by <> 'e2e'))`,
      )
        .bind(owner, house ? 1 : 0, JSON.stringify(ids))
        .all<{ id: string }>();
      return results.map((row) => row.id);
    },

    async moveItems({ owner, house, folderIds, pageIds, to }) {
      const folders = JSON.stringify(folderIds);
      const pages = JSON.stringify(pageIds);
      // Every statement checks the owner again. The target is the owner's, or it is the top level.
      const target = "(?4 IS NULL OR EXISTS (SELECT 1 FROM folders WHERE id = ?4 AND owner = ?1))";
      // The target is one of the moved folders, or sits inside one: walking up from it (at most 16 steps) meets a moved folder.
      const cycle = `(?4 IS NOT NULL AND EXISTS (
        WITH RECURSIVE up(id, n) AS (
          SELECT ?4, 0 UNION ALL SELECT f.parent_id, up.n + 1 FROM folders f JOIN up ON f.id = up.id WHERE f.parent_id IS NOT NULL AND up.n < 16)
        SELECT 1 FROM up WHERE up.id IN (SELECT value FROM json_each(?2))))`;
      try {
        await env.DB.batch([
          // First, in the same transaction as the writes, so that two moves at once cannot both land: a cycle makes this statement fail
          // (json() of a word is an error), and the batch is rolled back whole. D1 runs statements one at a time, so the second move sees the first.
          env.DB.prepare(`SELECT json(CASE WHEN ${cycle} THEN 'cycle' ELSE '1' END)`).bind(owner, folders, 0, to),
          env.DB.prepare(`UPDATE folders SET parent_id = ?4 WHERE owner = ?1 AND id IN (SELECT value FROM json_each(?2)) AND ${target} AND NOT ${cycle}`).bind(owner, folders, 0, to),
          env.DB.prepare(`DELETE FROM page_folders WHERE owner = ?1 AND ?4 IS NULL AND artifact_id IN (SELECT value FROM json_each(?2))`).bind(owner, pages, 0, to),
          env.DB.prepare(
            `INSERT OR REPLACE INTO page_folders (artifact_id, folder_id, owner)
             SELECT id, ?4, ?1 FROM artifacts
              WHERE ?4 IS NOT NULL AND ${target} AND id IN (SELECT value FROM json_each(?2))
                AND (owner = ?1 OR (?3 = 1 AND owner IS NULL AND created_by <> 'e2e'))`,
          ).bind(owner, pages, house ? 1 : 0, to),
        ]);
        return "moved";
      } catch (error) {
        const said = String(error instanceof Error ? error.message : error);
        // The cycle statement's own failure, and the unique index's: the two things we know. Anything else is the database's, and is not ours to name.
        if (/malformed JSON/i.test(said)) return "cycle";
        if (/UNIQUE constraint/i.test(said)) return "exists";
        throw error;
      }
    },

    async deleteFolder(owner, id) {
      // Where the contents go: the deleted folder's parent, if that is a folder of the owner that is not the folder itself and does not sit
      // inside it (data that should not exist, a loop). Otherwise the top level (NULL). No folder is ever made its own parent.
      const up = `(SELECT q.id FROM folders q WHERE q.id = (SELECT parent_id FROM folders WHERE id = ?1 AND owner = ?2) AND q.owner = ?2 AND q.id <> ?1 AND q.parent_id IS NOT ?1)`;
      try {
        // The pages first: `up` reads the folders as they are, and the next statement changes them.
        const results = await env.DB.batch([
          env.DB.prepare(`DELETE FROM page_folders WHERE folder_id = ?1 AND owner = ?2 AND ${up} IS NULL`).bind(id, owner),
          env.DB.prepare(`UPDATE page_folders SET folder_id = ${up} WHERE folder_id = ?1 AND owner = ?2 AND ${up} IS NOT NULL`).bind(id, owner),
          env.DB.prepare(`UPDATE folders SET parent_id = ${up} WHERE parent_id = ?1 AND owner = ?2`).bind(id, owner),
          env.DB.prepare("DELETE FROM folders WHERE id = ?1 AND owner = ?2").bind(id, owner),
        ]);
        return results[3]!.meta.changes === 1 ? "deleted" : "missing";
      } catch (error) {
        if (/UNIQUE constraint/i.test(String(error instanceof Error ? error.message : error))) return "exists";
        throw error;
      }
    },

    async makeInvite(c) {
      // One statement counts and writes (R-0020 §10): two requests at once cannot both pass a bound. Only the page's owner, on a live page.
      const written = await env.DB.prepare(
        `INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at)
         SELECT ?1, ?2, 'page', a.id, ?3, ?4, ?5, ?6 FROM artifacts a
          WHERE a.id = ?7 AND ${mayShare("a", "?4")} AND a.created_by <> 'e2e'
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL)
            AND (SELECT COUNT(*) FROM invites i WHERE i.kind = 'page' AND i.target_id = a.id AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?5) < ?8
            AND (SELECT COUNT(*) FROM page_grants g WHERE g.artifact_id = a.id AND g.grantee_kind = 'account') < ?9
            AND (SELECT COUNT(*) FROM invites d WHERE d.kind = 'page' AND d.created_by = ?4 AND d.created_at >= ?10) < ?11`,
      )
        .bind(c.id, c.fingerprint, c.role, c.owner, c.at, c.expiresAt, c.artifactId, c.maxLive, c.maxGrants, c.dayStart, c.maxPerDay)
        .run();
      if (written.meta.changes === 1) return "made";
      // Which bound stopped it is only for the words; the write itself has been decided.
      const row = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM invites i WHERE i.kind = 'page' AND i.target_id = ?1 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?2) AS live,
                (SELECT COUNT(*) FROM page_grants g WHERE g.artifact_id = ?1 AND g.grantee_kind = 'account') AS grants,
                (SELECT COUNT(*) FROM invites d WHERE d.kind = 'page' AND d.created_by = ?3 AND d.created_at >= ?4) AS today,
                EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND ${mayShare("a", "?3")} AND a.created_by <> 'e2e'
                          AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL)) AS ours`,
      )
        .bind(c.artifactId, c.at, c.owner, c.dayStart)
        .first<{ live: number; grants: number; today: number; ours: number }>();
      if (!row || row.ours !== 1) return "none";
      if (row.live >= c.maxLive) return "page_full";
      if (row.grants >= c.maxGrants) return "grants_full";
      return row.today >= c.maxPerDay ? "day_full" : "none";
    },

    async inviteOf(fingerprint, account, at) {
      const row = await env.DB.prepare(
        `SELECT i.target_id AS artifactId, i.role, i.created_by AS createdBy,
                (i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?3) AS live,
                (${mayShare("a", "i.created_by")} AND a.created_by <> 'e2e'
                  AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AND NOT ${suspended("a.id")}) AS pageUsable,
                (a.visibility IS NULL) AS pagePublic,
                EXISTS (SELECT 1 FROM page_grants g WHERE g.artifact_id = a.id AND g.grantee_kind = 'account' AND g.grantee_id = ?2) AS hasGrant,
                COALESCE((SELECT v.title FROM versions v WHERE v.artifact_id = a.id AND v.version = a.current_version), a.title, '') AS title,
                (SELECT m.display_name FROM accounts m WHERE m.id = i.created_by) AS makerName
           FROM invites i JOIN artifacts a ON a.id = i.target_id
          WHERE i.fingerprint = ?1 AND i.kind = 'page'`,
      )
        .bind(fingerprint, account, at)
        .first<{ artifactId: string; role: string; createdBy: string; live: number; pageUsable: number; pagePublic: number; hasGrant: number; title: string; makerName: string | null }>();
      const role = grantRole(row?.role);
      if (!row || role === null) return null;
      return { artifactId: row.artifactId, role, createdBy: row.createdBy, live: row.live === 1, pageUsable: row.pageUsable === 1, pagePublic: row.pagePublic === 1, hasGrant: row.hasGrant === 1, title: row.title, makerName: row.makerName };
    },

    async acceptInvite(c) {
      // The whole of R-0020 §10 in one transaction. The first statement is the only one that spends the invite, and every condition is its own,
      // read as it writes: two accepts at once cannot both find it unused. The grant is written only if that statement spent it for this person at this moment.
      const [spent, granted, found] = await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE invites SET used_by = ?2, used_at = ?3
              WHERE fingerprint = ?1 AND kind = 'page' AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?3
                AND role IN ('view', 'edit') AND created_by <> ?2
                AND EXISTS (SELECT 1 FROM accounts p WHERE p.id = ?2 AND p.suspended_at IS NULL AND p.absorbed_into IS NULL)
                AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = invites.target_id AND ${mayShare("a", "invites.created_by")} AND a.created_by <> 'e2e' AND a.visibility IS NOT NULL
                              AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AND NOT ${suspended("a.id")})
                AND NOT EXISTS (SELECT 1 FROM page_grants g WHERE g.artifact_id = invites.target_id AND g.grantee_kind = 'account' AND g.grantee_id = ?2)
                AND (SELECT COUNT(*) FROM page_grants n WHERE n.artifact_id = invites.target_id AND n.grantee_kind = 'account') < ?4`,
          )
          .bind(c.fingerprint, c.account, c.at, c.maxGrants),
        env.DB
          .prepare(
            `INSERT OR IGNORE INTO page_grants (artifact_id, grantee_kind, grantee_id, role, granted_by, created_at)
             SELECT target_id, 'account', ?2, role, created_by, ?3 FROM invites
              WHERE fingerprint = ?1 AND kind = 'page' AND used_by = ?2 AND used_at = ?3`,
          )
          .bind(c.fingerprint, c.account, c.at),
        env.DB.prepare("SELECT target_id AS artifactId FROM invites WHERE fingerprint = ?1 AND used_by = ?2 AND used_at = ?3").bind(c.fingerprint, c.account, c.at),
        // The sign-in name (T-0179, T-0181): written only if the account still has no display name, and only if this batch spent the invite for it, in the same
        // transaction, so a name chosen in the meantime (another tab, another request) is never overwritten.
        ...(c.takeName === undefined || c.takeName === null
          ? []
          : [
              env.DB
                .prepare(
                  `UPDATE accounts SET display_name = ?4, profile_updated_at = ?3
                    WHERE id = ?2 AND display_name IS NULL
                      AND EXISTS (SELECT 1 FROM invites WHERE fingerprint = ?1 AND used_by = ?2 AND used_at = ?3)`,
                )
                .bind(c.fingerprint, c.account, c.at, c.takeName),
            ]),
      ]);
      if (spent!.meta.changes !== 1 || granted!.meta.changes !== 1) return null;
      return (found!.results[0] as { artifactId: string } | undefined)?.artifactId ?? null;
    },

    async makeSpaceInvite(c) {
      // One statement counts and writes (T-0217): two requests at once cannot both pass the bound, and a member removed a moment ago cannot make one.
      const written = await env.DB.prepare(
        `INSERT INTO invites (id, fingerprint, kind, target_id, role, created_by, created_at, expires_at)
         SELECT ?1, ?2, 'space', sp.id, ?3, ?4, ?5, ?6 FROM spaces sp
          WHERE sp.id = ?7 AND ${spaceAdminSql("sp.id", "?4")} AND NOT ${creatorSuspendedSql("sp.id")}
            AND (SELECT COUNT(*) FROM invites i WHERE i.kind = 'space' AND i.target_id = sp.id AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?5) < ?8`,
      )
        .bind(c.id, c.fingerprint, c.role, c.by, c.at, c.expiresAt, c.space, c.maxLive)
        .run();
      if (written.meta.changes === 1) return "made";
      const row = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM invites i WHERE i.kind = 'space' AND i.target_id = ?1 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?2) AS live,
                (${spaceAdminSql("?1", "?3")} AND NOT ${creatorSuspendedSql("?1")}) AS ours`,
      )
        .bind(c.space, c.at, c.by)
        .first<{ live: number; ours: number }>();
      return row && row.ours === 1 && row.live >= c.maxLive ? "full" : "none";
    },

    async spaceInviteOf(fingerprint, account, at) {
      const row = await env.DB.prepare(
        `SELECT sp.id AS spaceId, sp.name, i.role, i.created_by AS createdBy,
                (i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > ?3) AS live,
                (${spaceAdminSql("sp.id", "i.created_by")} AND NOT ${creatorSuspendedSql("sp.id")}) AS usable,
                (SELECT sm.role FROM space_members sm WHERE sm.space_id = sp.id AND sm.account_id = ?2) AS memberRole,
                (SELECT COUNT(*) FROM space_members n WHERE n.space_id = sp.id) AS members,
                (SELECT COUNT(*) FROM space_members k WHERE k.account_id = ?2) AS memberships,
                (SELECT m.display_name FROM accounts m WHERE m.id = i.created_by) AS makerName
           FROM invites i JOIN spaces sp ON sp.id = i.target_id AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)
          WHERE i.fingerprint = ?1 AND i.kind = 'space'`,
      )
        .bind(fingerprint, account, at)
        .first<{ spaceId: string; name: string; role: string; createdBy: string; live: number; usable: number; memberRole: string | null; members: number; memberships: number; makerName: string | null }>();
      const role = spaceRole(row?.role);
      if (!row || role === null) return null;
      return { spaceId: row.spaceId, name: row.name, role, createdBy: row.createdBy, live: row.live === 1, usable: row.usable === 1, memberRole: spaceRole(row.memberRole), members: row.members, memberships: row.memberships, makerName: row.makerName };
    },

    async acceptSpaceInvite(c) {
      // The whole of T-0217 in one transaction. The first statement is the only one that spends the invite, and every condition is its own, read as it writes: two accepts at once cannot both find
      // it unused, and the two caps are counted here, so two invites accepted at once cannot both take the last place.
      const [spent, joined, found] = await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE invites SET used_by = ?2, used_at = ?3
              WHERE fingerprint = ?1 AND kind = 'space' AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?3
                AND role IN ('viewer', 'contributor', 'admin') AND created_by <> ?2
                AND EXISTS (SELECT 1 FROM accounts p WHERE p.id = ?2 AND p.suspended_at IS NULL AND p.absorbed_into IS NULL)
                AND EXISTS (SELECT 1 FROM spaces sp WHERE sp.id = invites.target_id AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)
                              AND ${spaceAdminSql("sp.id", "invites.created_by")} AND NOT ${creatorSuspendedSql("sp.id")})
                AND (
                  (NOT EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = invites.target_id AND m.account_id = ?2)
                    AND (SELECT COUNT(*) FROM space_members n WHERE n.space_id = invites.target_id) < ?4
                    AND (SELECT COUNT(*) FROM space_members k WHERE k.account_id = ?2) < ?5)
                  OR EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = invites.target_id AND m.account_id = ?2 AND ${roleRank("m.role")} < ${roleRank("invites.role")})
                )`,
          )
          .bind(c.fingerprint, c.account, c.at, c.maxMembers, c.maxSpaces),
        env.DB
          .prepare(
            `INSERT INTO space_members (space_id, account_id, role, added_at)
             SELECT target_id, ?2, role, ?3 FROM invites WHERE fingerprint = ?1 AND kind = 'space' AND used_by = ?2 AND used_at = ?3
             ON CONFLICT (space_id, account_id) DO UPDATE SET role = excluded.role WHERE ${roleRank("excluded.role")} > ${roleRank("space_members.role")}`,
          )
          .bind(c.fingerprint, c.account, c.at),
        env.DB.prepare("SELECT target_id AS spaceId FROM invites WHERE fingerprint = ?1 AND kind = 'space' AND used_by = ?2 AND used_at = ?3").bind(c.fingerprint, c.account, c.at),
        ...(c.takeName === undefined || c.takeName === null
          ? []
          : [
              env.DB
                .prepare(
                  `UPDATE accounts SET display_name = ?4, profile_updated_at = ?3
                    WHERE id = ?2 AND display_name IS NULL
                      AND EXISTS (SELECT 1 FROM invites WHERE fingerprint = ?1 AND kind = 'space' AND used_by = ?2 AND used_at = ?3)`,
                )
                .bind(c.fingerprint, c.account, c.at, c.takeName),
            ]),
      ]);
      if (spent!.meta.changes !== 1 || joined!.meta.changes !== 1) return null;
      return (found!.results[0] as { spaceId: string } | undefined)?.spaceId ?? null;
    },

    async revokeSpaceInvite(c) {
      const done = await env.DB.prepare(
        `UPDATE invites SET revoked_at = ?4
          WHERE id = ?1 AND kind = 'space' AND target_id = ?2 AND used_at IS NULL AND revoked_at IS NULL AND ${spaceAdminSql("?2", "?3")}`,
      )
        .bind(c.inviteId, c.space, c.by, c.at)
        .run();
      return done.meta.changes === 1;
    },

    async liveSpaceInvites(space, at) {
      const { results } = await env.DB.prepare(
        `SELECT id, role, created_at AS createdAt, expires_at AS expiresAt FROM invites
          WHERE kind = 'space' AND target_id = ?1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?2 ORDER BY created_at, id`,
      )
        .bind(space, at)
        .all<{ id: string; role: string; createdAt: string; expiresAt: string }>();
      return results.flatMap((r) => {
        const role = spaceRole(r.role);
        return role === null ? [] : [{ id: r.id, role, createdAt: r.createdAt, expiresAt: r.expiresAt }];
      });
    },

    async spaceMembers(space) {
      const { results } = await env.DB.prepare(
        `SELECT sm.account_id AS accountId, sm.role, sm.added_at AS addedAt FROM space_members sm
          WHERE sm.space_id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sm.space_id) ORDER BY sm.added_at, sm.account_id`,
      )
        .bind(space)
        .all<{ accountId: string; role: string; addedAt: string }>();
      return results.flatMap((r) => {
        const role = spaceRole(r.role);
        return role === null ? [] : [{ accountId: r.accountId, role, addedAt: r.addedAt }];
      });
    },

    async removeSpaceMember(c) {
      // ?1 space, ?2 the person leaving or removed, ?3 who asks, ?4 at. The first statement is the only one that decides; the others run only if the row is gone, which is read in the same
      // transaction (a person who was no member has nothing to end, and one who stayed because a check failed keeps everything).
      const gone = `NOT EXISTS (SELECT 1 FROM space_members g WHERE g.space_id = ?1 AND g.account_id = ?2)`;
      const results = await env.DB.batch([
        env.DB
          .prepare(
            `DELETE FROM space_members WHERE space_id = ?1 AND account_id = ?2
                AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = space_members.space_id)
                AND (?2 = ?3 OR ${spaceAdminSql("?1", "?3")})
                AND (role <> 'admin' OR ${otherLiveAdminSql("?1", "?2")})`,
          )
          .bind(c.space, c.account, c.by),
        env.DB
          .prepare(`UPDATE invites SET revoked_at = ?4 WHERE kind = 'space' AND target_id = ?1 AND created_by = ?2 AND used_at IS NULL AND revoked_at IS NULL AND ${gone}`)
          .bind(c.space, c.account, c.by, c.at),
        env.DB
          .prepare(
            `UPDATE invites SET revoked_at = ?4 WHERE kind = 'page' AND created_by = ?2 AND used_at IS NULL AND revoked_at IS NULL AND ${gone}
                AND target_id IN (SELECT a.id FROM artifacts a WHERE a.owner = ?1)`,
          )
          .bind(c.space, c.account, c.by, c.at),
        env.DB
          .prepare(`DELETE FROM page_pins WHERE owner = ?2 AND ${gone} AND artifact_id IN (SELECT a.id FROM artifacts a WHERE a.owner = ?1)`)
          .bind(c.space, c.account),
        env.DB
          .prepare(`DELETE FROM page_grants WHERE grantee_kind = 'account' AND grantee_id = ?2 AND ${gone} AND artifact_id IN (SELECT a.id FROM artifacts a WHERE a.owner = ?1)`)
          .bind(c.space, c.account),
      ]);
      if (results[0]!.meta.changes === 1) return "removed";
      const row = await env.DB.prepare(
        `SELECT (SELECT role FROM space_members WHERE space_id = ?1 AND account_id = ?2) AS role, ${otherLiveAdminSql("?1", "?2")} AS others,
                (?2 = ?3 OR ${spaceAdminSql("?1", "?3")}) AS mayAsk`,
      )
        .bind(c.space, c.account, c.by)
        .first<{ role: string | null; others: number; mayAsk: number }>();
      return row && row.role === "admin" && row.others === 0 && row.mayAsk === 1 ? "last_admin" : "refused";
    },

    async renameSpace(c) {
      const done = await env.DB.prepare(`UPDATE spaces SET name = ?3 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id) AND ${spaceAdminSql("?1", "?2")}`)
        .bind(c.space, c.by, c.name)
        .run();
      return done.meta.changes === 1;
    },

    async setSpaceMemberRole(c) {
      // ?1 space, ?2 the member, ?3 the new role, ?4 who asks. One statement decides: the asker is a live admin as it writes, the new role is one of three, and an admin is lowered only while
      // another live admin remains. Two admins lowering each other at once: the second finds the first changed and is no admin any more.
      const results = await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE space_members SET role = ?3 WHERE space_id = ?1 AND account_id = ?2 AND ?3 IN ('viewer', 'contributor', 'admin')
                AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = space_members.space_id)
                AND ${spaceAdminSql("?1", "?4")}
                AND (role <> 'admin' OR ?3 = 'admin' OR ${otherLiveAdminSql("?1", "?2")})`,
          )
          .bind(c.space, c.account, c.role, c.by),
      ]);
      if (results[0]!.meta.changes === 1) return "set";
      const row = await env.DB.prepare(
        `SELECT (SELECT role FROM space_members WHERE space_id = ?1 AND account_id = ?2) AS role, ${otherLiveAdminSql("?1", "?2")} AS others, ${spaceAdminSql("?1", "?4")} AS mayAsk`,
      )
        .bind(c.space, c.account, c.role, c.by)
        .first<{ role: string | null; others: number; mayAsk: number }>();
      return row && row.role === "admin" && c.role !== "admin" && row.others === 0 && row.mayAsk === 1 ? "last_admin" : "refused";
    },

    async deleteSpace(c) {
      // ?1 space, ?2 who asks. The first statement is the only one that decides: an admin of the space as it writes, and no page of any state owned by it (so no picture either). A page moved in at
      // the same moment is either seen here (nothing is deleted) or finds no space to move into (`movePage` reads the space row as it writes). The others run only if the space row is gone.
      const gone = `NOT EXISTS (SELECT 1 FROM spaces g WHERE g.id = ?1)`;
      const results = await env.DB.batch([
        env.DB
          .prepare(
            `DELETE FROM spaces WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id)
                AND ${spaceAdminSql("?1", "?2")}
                AND NOT EXISTS (SELECT 1 FROM artifacts a WHERE a.owner = ?1)`,
          )
          .bind(c.space, c.by),
        env.DB.prepare(`DELETE FROM space_members WHERE space_id = ?1 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
        env.DB.prepare(`DELETE FROM invites WHERE kind = 'space' AND target_id = ?1 AND ${gone}`).bind(c.space),
        env.DB.prepare(`DELETE FROM page_folders WHERE owner = ?1 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
        env.DB.prepare(`DELETE FROM folders WHERE owner = ?1 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
        env.DB.prepare(`DELETE FROM page_pins WHERE owner = ?1 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
        // Its domain goes too (T-0260, R-0027 §4): a held one stops being served here and the cron deletes it at Cloudflare.
        env.DB.prepare(`DELETE FROM domains WHERE owner = ?1 AND held = 0 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
        env.DB.prepare(`UPDATE domains SET state = 'removing', reason = NULL WHERE owner = ?1 AND held = 1 AND ${gone} AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = ?1)`).bind(c.space),
      ]);
      if (results[0]!.meta.changes === 1) return "deleted";
      const row = await env.DB.prepare(
        `SELECT EXISTS (SELECT 1 FROM artifacts a WHERE a.owner = ?1) AS pages, ${spaceAdminSql("?1", "?2")} AS mayAsk`,
      )
        .bind(c.space, c.by)
        .first<{ pages: number; mayAsk: number }>();
      return row && row.pages === 1 && row.mayAsk === 1 ? "has_pages" : "refused";
    },

    async setSpacePublicPages(c) {
      // ?1 space, ?2 by, ?3 the new value. The first statement is the only one that decides (an admin of the space, read as it writes); the others run only after it, in the same transaction,
      // and read the space's own row, so a page cannot slip through between the setting and the pages: a page made public later is refused by `setVisibility` reading the same column.
      const off = `?3 = 0 AND EXISTS (SELECT 1 FROM spaces s WHERE s.id = ?1 AND s.public_pages = 0 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = s.id)) AND ${spaceAdminSql("?1", "?2")}`;
      const results = await env.DB.batch([
        env.DB
          .prepare(`UPDATE spaces SET public_pages = ?3 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id) AND ${spaceAdminSql("?1", "?2")}`)
          .bind(c.space, c.by, c.publicPages ? 1 : 0),
        env.DB.prepare(`UPDATE artifacts SET visibility = 'restricted', visitor_edits = NULL WHERE owner = ?1 AND visibility IS NULL AND ${off}`).bind(c.space, c.by, c.publicPages ? 1 : 0),
        env.DB.prepare(`UPDATE artifacts SET visitor_edits = NULL WHERE owner = ?1 AND visitor_edits IS NOT NULL AND ${off}`).bind(c.space, c.by, c.publicPages ? 1 : 0),
      ]);
      return results[0]!.meta.changes === 1 ? { madePrivate: results[1]!.meta.changes } : null;
    },

    async revokeInvite(c) {
      const done = await env.DB.prepare(
        `UPDATE invites SET revoked_at = ?4
          WHERE id = ?1 AND kind = 'page' AND target_id = ?2 AND used_at IS NULL AND revoked_at IS NULL
            AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?2 AND ${mayShare("a", "?3")})`,
      )
        .bind(c.inviteId, c.artifactId, c.owner, c.at)
        .run();
      return done.meta.changes === 1;
    },

    async liveInvites(artifactId, at) {
      const { results } = await env.DB.prepare(
        `SELECT id, role, created_at AS createdAt, expires_at AS expiresAt FROM invites
          WHERE kind = 'page' AND target_id = ?1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?2 ORDER BY created_at, id`,
      )
        .bind(artifactId, at)
        .all<{ id: string; role: string; createdAt: string; expiresAt: string }>();
      return results.flatMap((r) => {
        const role = grantRole(r.role);
        return role === null ? [] : [{ id: r.id, role, createdAt: r.createdAt, expiresAt: r.expiresAt }];
      });
    },

    async pageGrants(artifactId) {
      const { results } = await env.DB.prepare(
        "SELECT grantee_id AS accountId, role, created_at AS createdAt FROM page_grants WHERE artifact_id = ?1 AND grantee_kind = 'account' ORDER BY created_at, grantee_id",
      )
        .bind(artifactId)
        .all<{ accountId: string; role: string; createdAt: string }>();
      return results.flatMap((r) => {
        const role = grantRole(r.role);
        return role === null ? [] : [{ accountId: r.accountId, role, createdAt: r.createdAt }];
      });
    },

    async removeGrant(c) {
      const done = await env.DB.prepare(
        `DELETE FROM page_grants WHERE artifact_id = ?1 AND grantee_kind = 'account' AND grantee_id = ?2
            AND EXISTS (SELECT 1 FROM artifacts a WHERE a.id = ?1 AND ${mayShare("a", "?3")})`,
      )
        .bind(c.artifactId, c.accountId, c.owner)
        .run();
      return done.meta.changes === 1;
    },

    async stateOf(artifactId, account) {
      const row = await env.DB.prepare(
        `SELECT a.created_by AS createdBy, a.owner, a.current_version AS currentVersion,
                EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AS live,
                EXISTS (SELECT 1 FROM takedowns f WHERE f.artifact_id = a.id AND f.created_by = 'founder' AND f.undone_at IS NULL) AS founderDown,
                ${suspended("a.id")} AS ownerSuspended,
                a.visibility AS visibility,
                ${grantOf("a.id", "?2")} AS grantRole, ${spaceOf("a", "?2")}
           FROM artifacts a WHERE a.id = ?1`,
      )
        .bind(artifactId, account ?? null)
        .first<{ createdBy: string; owner: string | null; currentVersion: number; live: number; founderDown: number; ownerSuspended: number; visibility: string | null; grantRole: string | null; space_public: number | null; space_role: string | null }>();
      return (
        row && {
          createdBy: row.createdBy,
          owner: row.owner,
          currentVersion: row.currentVersion,
          live: row.live === 1,
          takenDownByFounder: row.founderDown === 1,
          ownerSuspended: row.ownerSuspended === 1,
          visibility: row.visibility === "restricted" ? "restricted" : null,
          grant: grantRole(row.grantRole),
          space: spaceFacts(row),
        }
      );
    },

    async previewOf(artifactId, account) {
      // What the viewer shows (readLinked), asked of one page by its id: the pinned version of a live link, else the current one.
      const row = await env.DB.prepare(
        `SELECT a.created_by AS createdBy, a.owner, v.version, COALESCE(v.title, a.title) AS title, v.r2_key AS fileKey,
                (EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AND NOT ${suspended("a.id")}) AS shown,
                (a.visibility IS NOT NULL) AS restricted,
                ${grantOf("a.id", "?2")} AS grantRole, ${spaceOf("a", "?2")}
           FROM artifacts a
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(
                  (SELECT l.pinned_version FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL), a.current_version)
          WHERE a.id = ?1`,
      )
        .bind(artifactId, account ?? null)
        .first<{ createdBy: string; owner: string | null; version: number; title: string; fileKey: string; shown: number; restricted: number; grantRole: string | null; space_public: number | null; space_role: string | null }>();
      if (!row) return null;
      const { grantRole: granted, space_public, space_role, ...rest } = row;
      return { ...rest, shown: row.shown === 1, restricted: row.restricted === 1, grant: grantRole(granted), space: spaceFacts({ space_public, space_role }) };
    },

    async readFile(key) {
      const object = await env.ARTIFACTS.get(key);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    },

    versionOf,

    async readComments(artifactId, afterSeq) {
      // One transaction, so the version, the change number and the threads agree.
      const [page, newest, threads, comments] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare("SELECT current_version AS version FROM artifacts WHERE id = ?").bind(artifactId),
        env.DB.prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM comment_changes WHERE artifact_id = ?").bind(artifactId),
        env.DB.prepare(
          `SELECT t.id AS threadId, t.number, t.version, t.anchor, t.created_at AS createdAt, ${RESOLVED("t")} AS resolved
             FROM comment_threads t
            WHERE t.artifact_id = ?1
              AND (?2 IS NULL OR EXISTS (SELECT 1 FROM comment_changes c WHERE c.thread_id = t.id AND c.seq > ?2))
            ORDER BY t.number`,
        ).bind(artifactId, afterSeq),
        env.DB.prepare(
          `SELECT c.id AS commentId, c.thread_id AS threadId, c.body, c.label, c.via, c.via_name AS viaName, c.typed, c.version, c.created_at AS createdAt
             FROM comments c WHERE c.artifact_id = ? ORDER BY c.rowid`,
        ).bind(artifactId),
      ]);
      const row = page!.results[0];
      if (!row) return null;
      const byThread = new Map<string, StoredComment[]>();
      for (const c of comments!.results as unknown as Array<StoredComment & { threadId: string }>) {
        const { threadId, ...comment } = c;
        const list = byThread.get(threadId) ?? [];
        list.push(comment);
        byThread.set(threadId, list);
      }
      return {
        version: row.version as number,
        seq: newest!.results[0]!.seq as number,
        threads: (threads!.results as unknown as Array<Omit<StoredCommentThread, "comments" | "resolved"> & { resolved: number }>).map((t) => ({
          ...t,
          resolved: t.resolved === 1,
          comments: byThread.get(t.threadId) ?? [],
        })),
      };
    },

    async writeComment(w) {
      return writeComment(env, w);
    },

    async findAccountKey(fingerprint) {
      // A suspended account's keys are not found: refused on the next request, and found again once restored.
      return env.DB.prepare(
        `SELECT k.id AS keyId, k.account_id AS accountId, k.name FROM account_keys k JOIN accounts c ON c.id = k.account_id
          WHERE k.fingerprint = ? AND k.revoked_at IS NULL AND c.suspended_at IS NULL`,
      )
        .bind(fingerprint)
        .first<{ keyId: string; accountId: string; name: string }>();
    },

    async accountIsActive(accountId) {
      const row = await env.DB.prepare("SELECT 1 AS active FROM accounts WHERE id = ? AND suspended_at IS NULL")
        .bind(accountId)
        .first();
      return row !== null;
    },

    async createAccount(a) {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO accounts (id, created_at) VALUES (?, ?)").bind(a.accountId, a.at),
        env.DB.prepare(
          "INSERT INTO account_keys (id, fingerprint, account_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        ).bind(a.keyId, a.fingerprint, a.accountId, a.name, a.at),
      ]);
    },

    async addAccountKey(k) {
      // One statement: the count and the insert cannot be split by another request.
      const added = await env.DB.prepare(
        `INSERT INTO account_keys (id, fingerprint, account_id, name, created_at)
         SELECT ?1, ?2, id, ?4, ?5 FROM accounts
          WHERE id = ?3 AND (SELECT COUNT(*) FROM account_keys WHERE account_id = ?3 AND revoked_at IS NULL) < ?6`,
      )
        .bind(k.keyId, k.fingerprint, k.accountId, k.name, k.at, k.maxLive)
        .run();
      if (added.meta.changes === 1) return "added";
      const exists = await env.DB.prepare("SELECT 1 AS found FROM accounts WHERE id = ?").bind(k.accountId).first();
      return exists ? "full" : "no_account";
    },

    async setSuspended({ accountId, at }) {
      const statements = [
        env.DB.prepare(
          "UPDATE accounts SET suspended_at = CASE WHEN ?2 IS NULL THEN NULL ELSE COALESCE(suspended_at, ?2) END WHERE id = ?1",
        ).bind(accountId, at),
      ];
      // Suspending ends the account's sessions for good: restoring does not bring them back (T-0063).
      if (at !== null) statements.push(env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(accountId));
      const [result] = await env.DB.batch(statements);
      return result!.meta.changes === 1;
    },

    async signIn(p) {
      // GitHub accounts also keep the old columns, so that a rollback to the code before identities still finds them.
      const legacy = p.provider === "github" ? Number(p.subject) : null;
      const only = p.joinOnly === true ? 1 : 0;
      const [, , , , , , , , found] = await env.DB.batch([
        // R-0012 A2 rule 3, as the person answered "Yes" (T-0094): the core decided this new identity joins `joinAccountId`.
        // Still true here, in the same transaction: the account has that address, no identity of this provider, matching on,
        // is not suspended and is not the house account. If not, nothing is inserted.
        env.DB.prepare(
          `INSERT OR IGNORE INTO identities (provider, subject, account_id, display_name, created_at, added_how)
           SELECT ?1, ?2, a.id, ?3, ?4, 'email' FROM accounts a
            WHERE a.id = ?5 AND COALESCE(a.email_join_off, 0) = 0 AND ?6 IS NOT NULL AND a.suspended_at IS NULL
              AND EXISTS (SELECT 1 FROM identities x WHERE x.account_id = a.id AND x.email_hash = ?6)
              AND NOT EXISTS (SELECT 1 FROM identities y WHERE y.account_id = a.id AND y.provider = ?1)
              AND NOT EXISTS (SELECT 1 FROM identities z WHERE z.account_id = a.id AND z.provider = ?7 AND z.subject = ?8)
              AND NOT EXISTS (SELECT 1 FROM identities n WHERE n.provider = ?1 AND n.subject = ?2)
              AND (SELECT COUNT(DISTINCT m.account_id) FROM identities m WHERE m.email_hash = ?6) = 1
              AND (?9 = 1 OR EXISTS (SELECT 1 FROM identities w WHERE w.account_id = a.id AND w.email_hash = ?6 AND w.email_hosted = 1))`,
        ).bind(p.provider, p.subject, p.name, p.at, p.joinAccountId, p.emailHash, p.houseIdentity?.provider ?? null, p.houseIdentity?.subject ?? null, p.emailHosted ? 1 : 0),
        // The durable record of the join, in this same batch: which provider and when. It stays when the way is removed, and the
        // hold of T-0094 reads it. Only written when the identity above was placed now, by address.
        env.DB.prepare(
          `UPDATE accounts SET email_joined_at = ?4, email_joined_provider = ?1, email_joined_dismissed = NULL WHERE id = ?5
             AND EXISTS (SELECT 1 FROM identities WHERE provider = ?1 AND subject = ?2 AND account_id = ?5 AND added_how = 'email' AND created_at = ?4)`,
        ).bind(p.provider, p.subject, p.name, p.at, p.joinAccountId),
        // The back-fill gap (T-0075 correction 3): an account the code before identities made after the migration
        // ran has a github_id and no identities row. Its row is made here, for the account that has that github_id
        // and for no other, so the person finds themselves and no second account is made.
        env.DB.prepare(
          `INSERT OR IGNORE INTO identities (provider, subject, account_id, display_name, created_at)
           SELECT 'github', ?1, id, COALESCE(github_login, ?2), created_at FROM accounts WHERE github_id = ?3 AND ?4 = 'github' AND ?5 = 0`,
        ).bind(p.subject, p.name, legacy, p.provider, only),
        // A new identity makes a new account; one that exists makes nothing. Only (provider, subject) is looked at. An
        // answer that may only join (`joinOnly`) never makes one.
        env.DB.prepare(
          `INSERT INTO accounts (id, created_at, github_id, github_login)
           SELECT ?1, ?2, ?3, ?4 WHERE ?7 = 0 AND NOT EXISTS (SELECT 1 FROM identities WHERE provider = ?5 AND subject = ?6)`,
        ).bind(p.accountId, p.at, legacy, legacy === null ? null : p.name, p.provider, p.subject, only),
        env.DB.prepare(
          `INSERT OR IGNORE INTO identities (provider, subject, account_id, display_name, created_at)
           SELECT ?1, ?2, id, ?3, ?4 FROM accounts WHERE id = ?5 AND ?6 = 0`,
        ).bind(p.provider, p.subject, p.name, p.at, p.accountId, only),
        // What the provider says now, whether or not the identity is new.
        env.DB.prepare(
          "UPDATE identities SET display_name = ?3, email_hash = ?4, email_hosted = ?5 WHERE provider = ?1 AND subject = ?2 AND (?6 = 0 OR (added_how = 'email' AND created_at = ?7))",
        ).bind(p.provider, p.subject, p.name, p.emailHash, p.emailHosted ? 1 : 0, only, p.at),
        env.DB.prepare(
          `UPDATE accounts SET github_login = ?1 WHERE github_id = ?2 AND ?3 = 'github'
             AND id = (SELECT account_id FROM identities WHERE provider = 'github' AND subject = ?4)`,
        ).bind(p.name, legacy, p.provider, p.subject),
        // The session remembers the way it came in by. An answer that may only join is given a session only for an
        // identity that was placed in this very write.
        env.DB.prepare(
          `INSERT INTO sessions (fingerprint, account_id, created_at, expires_at, via_provider, via_subject)
           SELECT ?1, a.id, ?2, ?3, ?4, ?5 FROM identities i JOIN accounts a ON a.id = i.account_id
            WHERE i.provider = ?4 AND i.subject = ?5 AND a.suspended_at IS NULL
              AND (?6 = 0 OR (i.added_how = 'email' AND i.created_at = ?2))`,
        ).bind(p.fingerprint, p.at, p.expiresAt, p.provider, p.subject, only),
        env.DB.prepare(
          `SELECT a.id AS id, a.suspended_at AS suspendedAt, i.added_how AS how, i.created_at AS createdAt
             FROM identities i JOIN accounts a ON a.id = i.account_id
            WHERE i.provider = ? AND i.subject = ?`,
        ).bind(p.provider, p.subject),
        env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(p.at),
        // "No, keep them separate": remembered for this identity, even if its way is removed one day.
        env.DB.prepare("INSERT OR IGNORE INTO join_declined (provider, subject, declined_at) SELECT ?1, ?2, ?3 WHERE ?4 = 1").bind(p.provider, p.subject, p.at, p.declined === true ? 1 : 0),
      ]);
      const row = (found!.results as Array<{ id: string; suspendedAt: string | null; how: string; createdAt: string }>)[0];
      // An answer that may only join, and was not placed: nothing was made.
      if (only === 1 && !(row && row.how === "email" && row.createdAt === p.at && row.suspendedAt === null)) return "unjoined";
      // Joined by address in this very sign-in: the identity was placed now, and by the matching rule.
      return row && row.suspendedAt === null ? { accountId: row.id, joined: row.how === "email" && row.createdAt === p.at } : "suspended";
    },

    async joinCandidates(ask) {
      const [existing, declined, found] = await env.DB.batch([
        env.DB.prepare("SELECT 1 AS found FROM identities WHERE provider = ? AND subject = ?").bind(ask.provider, ask.subject),
        env.DB.prepare("SELECT 1 AS found FROM join_declined WHERE provider = ? AND subject = ?").bind(ask.provider, ask.subject),
        env.DB.prepare(
          `SELECT i.account_id AS accountId, MAX(i.email_hosted) AS hosted,
                  EXISTS (SELECT 1 FROM identities x WHERE x.account_id = i.account_id AND x.provider = ?2) AS hasProvider,
                  EXISTS (SELECT 1 FROM identities h WHERE h.account_id = i.account_id AND h.provider = ?3 AND h.subject = ?4) AS house,
                  COALESCE(a.email_join_off, 0) AS joinOff, a.suspended_at IS NOT NULL AS suspended,
                  GROUP_CONCAT(DISTINCT i.provider) AS providers
             FROM identities i JOIN accounts a ON a.id = i.account_id
            WHERE i.email_hash = ?1 GROUP BY i.account_id LIMIT 3`,
        ).bind(ask.emailHash, ask.provider, ask.houseIdentity?.provider ?? null, ask.houseIdentity?.subject ?? null),
      ]);
      if (existing!.results.length > 0 || declined!.results.length > 0) return null;
      return (found!.results as Array<{ accountId: string; hosted: number; hasProvider: number; house: number; joinOff: number; suspended: number; providers: string }>).map((r) => ({
        accountId: r.accountId,
        hosted: r.hosted === 1,
        hasProvider: r.hasProvider === 1,
        house: r.house === 1,
        joinOff: r.joinOff !== 0,
        suspended: r.suspended === 1,
        providers: r.providers.split(","),
      }));
    },

    async findSession(fingerprint, at, houseIdentity) {
      // A suspended account's sessions are not found: refused on the next request. The name is that of the
      // account's oldest identity.
      const row = await env.DB.prepare(
        `SELECT a.id AS accountId,
                (SELECT display_name FROM identities WHERE account_id = a.id ORDER BY created_at, provider, subject LIMIT 1) AS name,
                a.display_name AS displayName, a.picture_key AS pictureKey, a.picture_type AS pictureType, a.picture_bytes AS pictureBytes, a.picture_from AS pictureFrom,
                EXISTS (SELECT 1 FROM identities WHERE account_id = a.id AND provider = ?3 AND subject = ?4) AS house,
                v.provider AS via, v.created_at AS viaAt, a.email_joined_at AS joinedAt
           FROM sessions s JOIN accounts a ON a.id = s.account_id
           LEFT JOIN identities v ON v.account_id = a.id AND v.provider = s.via_provider AND v.subject = s.via_subject
          WHERE s.fingerprint = ?1 AND s.expires_at > ?2 AND a.suspended_at IS NULL
            AND EXISTS (SELECT 1 FROM identities WHERE account_id = a.id)`,
      )
        .bind(fingerprint, at, houseIdentity?.provider ?? null, houseIdentity?.subject ?? null)
        .first<{
          accountId: string;
          name: string;
          displayName: string | null;
          pictureKey: string | null;
          pictureType: string | null;
          pictureBytes: number | null;
          pictureFrom: string | null;
          house: number;
          via: string | null;
          viaAt: string | null;
          joinedAt: string | null;
        }>();
      if (!row) return null;
      // The id is the last part of the R2 key; a row that does not say what it holds shows no picture.
      const id = row.pictureKey?.split("/")[2];
      const type: ImageType | null = row.pictureType === "image/png" || row.pictureType === "image/jpeg" ? row.pictureType : null;
      const picture = id !== undefined && type !== null && row.pictureFrom !== null ? { id, type, from: row.pictureFrom, bytes: row.pictureBytes ?? 0 } : null;
      return { accountId: row.accountId, name: row.name, displayName: row.displayName, picture, house: row.house === 1, via: row.via, viaAt: row.viaAt, joinedAt: row.joinedAt };
    },

    async displayNames(accountIds) {
      const found = new Map<string, string | null>();
      // At most 50 ids a statement: D1 allows 100 bound values, and a list has a handful of distinct authors.
      for (let i = 0; i < accountIds.length; i += 50) {
        const chunk = accountIds.slice(i, i + 50);
        const { results } = await env.DB.prepare(`SELECT id, display_name AS name FROM accounts WHERE id IN (${chunk.map(() => "?").join(",")})`)
          .bind(...chunk)
          .all<{ id: string; name: string | null }>();
        for (const row of results) found.set(row.id, row.name);
      }
      return found;
    },

    async setDisplayName(accountId, name, at) {
      await env.DB.prepare("UPDATE accounts SET display_name = ?2, profile_updated_at = ?3 WHERE id = ?1").bind(accountId, name, at).run();
    },

    async newPagesOf(accountId) {
      const row = await env.DB.prepare("SELECT new_pages AS value FROM accounts WHERE id = ?").bind(accountId).first<{ value: string | null }>();
      return row?.value === "public" ? "public" : null;
    },

    async setNewPages(accountId, value) {
      await env.DB.prepare("UPDATE accounts SET new_pages = ?2 WHERE id = ?1").bind(accountId, value).run();
    },

    async setVisibility({ artifactId, owner, house, visibility, visitorEdits }) {
      // The owner is checked in the statement that writes. Only the columns change: links, take-downs and versions stay as they are.
      // A restricted page never keeps the setting "visitors can change data" (T-0148); for a public page `undefined` leaves it as it is.
      const done = await env.DB.prepare(
        `UPDATE artifacts SET visibility = ?2,
                visitor_edits = CASE WHEN ?2 IS NOT NULL THEN NULL WHEN ?5 = 1 THEN 'on' WHEN ?5 = 0 THEN NULL ELSE visitor_edits END
          WHERE id = ?1 AND (owner = ?3 OR (?4 = 1 AND owner IS NULL AND created_by <> 'e2e'))
            AND (?2 IS NOT NULL OR NOT EXISTS (SELECT 1 FROM spaces sp WHERE sp.id = artifacts.owner AND sp.public_pages = 0 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = sp.id)))`,
      )
        .bind(artifactId, visibility, owner, house ? 1 : 0, visitorEdits === undefined ? null : visitorEdits ? 1 : 0)
        .run();
      return done.meta.changes === 1;
    },

    async setVisitorEdits({ artifactId, owner, house, on }) {
      // Public is checked in the statement that writes: a page made private elsewhere is never touched, and visibility is never an assignment here (T-0148).
      const mine = `id = ?1 AND (owner = ?2 OR (?3 = 1 AND owner IS NULL AND created_by <> 'e2e'))`;
      const done = await env.DB.prepare(`UPDATE artifacts SET visitor_edits = CASE WHEN ?4 = 1 THEN 'on' ELSE NULL END WHERE ${mine} AND visibility IS NULL`)
        .bind(artifactId, owner, house ? 1 : 0, on ? 1 : 0)
        .run();
      if (done.meta.changes === 1) return "changed";
      const there = await env.DB.prepare(`SELECT 1 AS x FROM artifacts WHERE ${mine}`).bind(artifactId, owner, house ? 1 : 0).first();
      return there ? "restricted" : "none";
    },

    async identityPictureUrl(accountId, provider) {
      const row = await env.DB.prepare("SELECT picture_url AS url FROM identities WHERE account_id = ?1 AND provider = ?2 ORDER BY created_at LIMIT 1").bind(accountId, provider).first<{ url: string | null }>();
      return row?.url ?? null;
    },

    async setIdentityPicture(provider, subject, address) {
      await env.DB.prepare("UPDATE identities SET picture_url = ?3 WHERE provider = ?1 AND subject = ?2").bind(provider, subject, address).run();
    },

    async replacePicture(accountId, picture, at) {
      const key = `profiles/${accountId}/${picture.id}`;
      // The file first, so that no row ever points at nothing; if the row cannot be written the new file is removed again.
      await env.ARTIFACTS.put(key, picture.bytes, { httpMetadata: { contentType: picture.type } });
      let before: { key: string | null } | null;
      try {
        before = await env.DB.prepare("SELECT picture_key AS key FROM accounts WHERE id = ?1").bind(accountId).first<{ key: string | null }>();
        await env.DB.prepare(
          "UPDATE accounts SET picture_key = ?2, picture_type = ?3, picture_bytes = ?4, picture_from = ?5, profile_updated_at = ?6 WHERE id = ?1",
        ).bind(accountId, key, picture.type, picture.bytes.byteLength, picture.from, at).run();
      } catch (error) {
        await env.ARTIFACTS.delete(key);
        throw error;
      }
      // An old address never shows a new face: the object it named is deleted once the row stops naming it.
      if (before?.key && before.key !== key) await env.ARTIFACTS.delete(before.key);
    },

    async clearPicture(accountId, at) {
      const before = await env.DB.prepare("SELECT picture_key AS key FROM accounts WHERE id = ?1").bind(accountId).first<{ key: string | null }>();
      if (!before?.key) return;
      await env.DB.prepare(
        "UPDATE accounts SET picture_key = NULL, picture_type = NULL, picture_bytes = NULL, picture_from = NULL, profile_updated_at = ?2 WHERE id = ?1",
      ).bind(accountId, at).run();
      await env.ARTIFACTS.delete(before.key);
    },

    async readPicture(accountId, id) {
      const row = await env.DB.prepare("SELECT picture_key AS key, picture_type AS type FROM accounts WHERE id = ?1").bind(accountId).first<{ key: string | null; type: string | null }>();
      // Only the account's current picture, by the key its own row names: the id given is compared, never used to build a key.
      if (!row?.key || row.key !== `profiles/${accountId}/${id}` || (row.type !== "image/png" && row.type !== "image/jpeg")) return null;
      const object = await env.ARTIFACTS.get(row.key);
      return object ? { bytes: new Uint8Array(await object.arrayBuffer()), type: row.type } : null;
    },

    async smallPictures(accountIds, maxBytes) {
      const found = new Map<string, { bytes: Uint8Array; type: "image/png" | "image/jpeg" }>();
      for (let i = 0; i < accountIds.length; i += 50) {
        const chunk = accountIds.slice(i, i + 50);
        const { results } = await env.DB.prepare(
          `SELECT id, picture_key AS key, picture_type AS type FROM accounts WHERE id IN (${chunk.map(() => "?").join(",")}) AND picture_key IS NOT NULL AND picture_bytes <= ?${chunk.length + 1}`,
        )
          .bind(...chunk, maxBytes)
          .all<{ id: string; key: string; type: string }>();
        for (const row of results) {
          if (row.type !== "image/png" && row.type !== "image/jpeg") continue;
          const object = await env.ARTIFACTS.get(row.key);
          // Read again by length: a stored object larger than the row says is never sent.
          if (object && object.size <= maxBytes) found.set(row.id, { bytes: new Uint8Array(await object.arrayBuffer()), type: row.type });
        }
      }
      return found;
    },

    async listWays(accountId, houseIdentity) {
      const [ways, account] = await env.DB.batch([
        env.DB.prepare(
          `SELECT provider, display_name AS name, created_at AS createdAt, added_how AS how, notice_dismissed AS dismissed,
                  (provider = ?2 AND subject = ?3) AS house, (picture_url IS NOT NULL) AS hasPicture
             FROM identities WHERE account_id = ?1 ORDER BY created_at, provider, subject LIMIT 20`,
        ).bind(accountId, houseIdentity?.provider ?? null, houseIdentity?.subject ?? null),
        env.DB.prepare(
          `SELECT COALESCE(email_join_off, 0) AS off, COALESCE(email_join_locked, 0) AS locked, email_joined_at AS joinedAt,
                  email_joined_provider AS joinedProvider, COALESCE(email_joined_dismissed, 0) AS joinedDismissed FROM accounts WHERE id = ?`,
        ).bind(accountId),
      ]);
      const rows = ways!.results as Array<{ provider: string; name: string; createdAt: string; how: string; dismissed: number; house: number | null; hasPicture: number }>;
      const facts = (account!.results as Array<{ off: number; locked: number; joinedAt: string | null; joinedProvider: string | null; joinedDismissed: number }>)[0];
      const off = facts?.off ?? 0;
      return {
        ways: rows.map((r) => ({ provider: r.provider, name: r.name, createdAt: r.createdAt, how: r.how, noticeDismissed: r.dismissed === 1, house: r.house === 1, hasPicture: r.hasPicture === 1 })),
        emailJoinOff: off !== 0,
        emailJoinLocked: (facts?.locked ?? 0) !== 0,
        joined: facts?.joinedAt && facts.joinedProvider ? { provider: facts.joinedProvider, at: facts.joinedAt, dismissed: facts.joinedDismissed !== 0 } : null,
      };
    },

    async identityOwner(provider, subject) {
      const row = await env.DB.prepare(
        `SELECT account_id AS id FROM (
           SELECT account_id, 0 AS rank FROM identities WHERE provider = ?1 AND subject = ?2
           UNION ALL
           SELECT id, 1 FROM accounts WHERE ?1 = 'github' AND ?3 IS NOT NULL AND github_id = ?3
         ) ORDER BY rank LIMIT 1`,
      )
        .bind(provider, subject, provider === "github" && /^[1-9][0-9]{0,15}$/.test(subject) ? Number(subject) : null)
        .first<{ id: string }>();
      return row?.id ?? null;
    },

    async accountFacts(accountId, houseIdentity) {
      const [account, providers] = await env.DB.batch([
        env.DB.prepare(
          `SELECT a.suspended_at IS NOT NULL AS suspended, a.absorbed_into IS NOT NULL AS absorbed,
                  EXISTS (SELECT 1 FROM identities WHERE account_id = a.id AND provider = ?2 AND subject = ?3) AS house,
                  (NOT EXISTS (SELECT 1 FROM artifacts WHERE owner = a.id) AND NOT EXISTS (SELECT 1 FROM account_keys WHERE account_id = a.id)) AS empty
             FROM accounts a WHERE a.id = ?1`,
        ).bind(accountId, houseIdentity?.provider ?? null, houseIdentity?.subject ?? null),
        env.DB.prepare("SELECT provider FROM identities WHERE account_id = ?").bind(accountId),
      ]);
      const row = (account!.results as Array<{ suspended: number; absorbed: number; house: number; empty: number }>)[0];
      if (!row) return null;
      return {
        suspended: row.suspended === 1,
        absorbed: row.absorbed === 1,
        house: row.house === 1,
        empty: row.empty === 1,
        providers: (providers!.results as Array<{ provider: string }>).map((r) => r.provider),
      };
    },

    async addIdentity(c) {
      const legacy = c.provider === "github" ? Number(c.subject) : null;
      const abs = c.absorb;
      // The survivor and the absorbed account must be two accounts, and the caller's own account must be one of them.
      if (abs !== null && (abs.survivor === abs.absorbed || (c.accountId !== abs.survivor && c.accountId !== abs.absorbed))) return "refused";
      const survivor = abs?.survivor ?? c.accountId;
      const absorbed = abs?.absorbed ?? "";
      // The account that holds the identity being added: the other of the two when absorbing.
      const holder = abs === null ? "" : c.accountId === survivor ? absorbed : survivor;
      const marked = `(SELECT absorbed_into FROM accounts WHERE id = ?2) = ?1`;
      let results: D1Result[];
      try {
        results = await env.DB.batch([
          // 0. The account the code before identities made has no row yet: make it, as `signIn` does, so that the
          // identity is found where it belongs and is never added a second time.
          env.DB.prepare(
            `INSERT OR IGNORE INTO identities (provider, subject, account_id, display_name, created_at)
             SELECT 'github', ?1, id, COALESCE(github_login, ?2), created_at FROM accounts WHERE github_id = ?3 AND ?4 = 'github'`,
          ).bind(c.subject, c.name, legacy, c.provider),
          // 1. A new identity into this account, only if it still has none of this provider, is not suspended, nobody holds
          // (provider, subject), and the session that began the add still exists (T-0094, B2): an add that was in flight when
          // its session ended (by removing its own way) writes nothing.
          env.DB.prepare(
            `INSERT OR IGNORE INTO identities (provider, subject, account_id, display_name, created_at, added_how, email_hash, email_hosted)
             SELECT ?1, ?2, a.id, ?3, ?4, 'link', ?5, ?6 FROM accounts a
              WHERE ?7 = 0 AND a.id = ?8 AND a.suspended_at IS NULL AND a.absorbed_into IS NULL
                AND NOT EXISTS (SELECT 1 FROM identities y WHERE y.account_id = a.id AND y.provider = ?1)
                AND NOT EXISTS (SELECT 1 FROM identities n WHERE n.provider = ?1 AND n.subject = ?2)
                AND EXISTS (SELECT 1 FROM sessions q WHERE q.fingerprint = ?9 AND q.account_id = a.id AND q.expires_at > ?4)`,
          ).bind(c.provider, c.subject, c.name, c.at, c.emailHash, c.emailHosted ? 1 : 0, abs === null ? 0 : 1, c.accountId, c.sessionFingerprint),
          // 2. The one write that decides an absorption: the absorbed account is marked, if and only if every condition
          // holds now. Everything after it moves only what the mark names.
          env.DB.prepare(
            `UPDATE accounts SET absorbed_into = ?1
              WHERE id = ?2 AND ?3 = 1 AND absorbed_into IS NULL AND suspended_at IS NULL AND ?1 <> ?2
                AND NOT EXISTS (SELECT 1 FROM artifacts WHERE owner = ?2)
                AND NOT EXISTS (SELECT 1 FROM account_keys WHERE account_id = ?2)
                AND NOT EXISTS (SELECT 1 FROM identities h WHERE h.account_id = ?2 AND h.provider = ?4 AND h.subject = ?5)
                AND EXISTS (SELECT 1 FROM accounts s WHERE s.id = ?1 AND s.suspended_at IS NULL AND s.absorbed_into IS NULL)
                AND NOT EXISTS (SELECT 1 FROM identities x JOIN identities y ON x.provider = y.provider WHERE x.account_id = ?1 AND y.account_id = ?2)
                AND EXISTS (SELECT 1 FROM identities t WHERE t.provider = ?6 AND t.subject = ?7 AND t.account_id = ?8)
                AND EXISTS (SELECT 1 FROM sessions q WHERE q.fingerprint = ?9 AND q.account_id = ?11 AND q.expires_at > ?10)`,
          ).bind(survivor, absorbed, abs === null ? 0 : 1, c.houseIdentity?.provider ?? null, c.houseIdentity?.subject ?? null, c.provider, c.subject, holder, c.sessionFingerprint, c.at, c.accountId),
          // 3. The GitHub number leaves the absorbed account (it is unique), then 4. its identities move, 5. its sessions end.
          env.DB.prepare("UPDATE accounts SET github_id = NULL, github_login = NULL WHERE id = ?2 AND absorbed_into = ?1").bind(survivor, absorbed),
          env.DB.prepare(`UPDATE identities SET account_id = ?1, added_how = 'link', created_at = ?3 WHERE account_id = ?2 AND ${marked}`).bind(survivor, absorbed, c.at),
          env.DB.prepare(`DELETE FROM sessions WHERE account_id = ?2 AND ${marked}`).bind(survivor, absorbed),
          // 6. The person's own account was the absorbed one: they continue in the survivor, in a new session.
          env.DB.prepare(
            `INSERT INTO sessions (fingerprint, account_id, created_at, expires_at, via_provider, via_subject)
             SELECT ?3, ?1, ?4, ?5, ?7, ?8 FROM accounts WHERE id = ?1 AND ?6 = ?2 AND ?3 <> '' AND ${marked}`,
          ).bind(survivor, absorbed, c.session?.fingerprint ?? "", c.at, c.session?.expiresAt ?? "", c.accountId, c.provider, c.subject),
          // 7. `accounts.github_id` moves with the GitHub identity: the account that gained one takes its number.
          env.DB.prepare(
            `UPDATE accounts SET
               github_id = (SELECT CAST(subject AS INTEGER) FROM identities WHERE account_id = accounts.id AND provider = 'github'),
               github_login = (SELECT display_name FROM identities WHERE account_id = accounts.id AND provider = 'github')
              WHERE id = ?1 AND github_id IS NULL AND EXISTS (SELECT 1 FROM identities WHERE account_id = ?1 AND provider = 'github')`,
          ).bind(survivor),
          // 8. What the provider says now, as at every sign-in, but only for an identity that is now in the survivor.
          env.DB.prepare(
            "UPDATE identities SET display_name = ?3, email_hash = ?4, email_hosted = ?5 WHERE provider = ?1 AND subject = ?2 AND account_id = ?6",
          ).bind(c.provider, c.subject, c.name, c.emailHash, c.emailHosted ? 1 : 0, survivor),
          // 9. to 11. (T-0166, R-0020 §5.1) The grants the absorbed account held follow it to the survivor. Where the survivor already has a grant
          // on that page, its own is kept and the absorbed one is deleted. Then no grant names the absorbed account, as grantee or as granter.
          env.DB.prepare(
            `UPDATE OR IGNORE page_grants SET grantee_id = ?1 WHERE grantee_kind = 'account' AND grantee_id = ?2 AND ${marked}`,
          ).bind(survivor, absorbed),
          env.DB.prepare(`DELETE FROM page_grants WHERE grantee_kind = 'account' AND grantee_id = ?2 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE page_grants SET granted_by = ?1 WHERE granted_by = ?2 AND ${marked}`).bind(survivor, absorbed),
          // 12 and 13. (T-0168, R-0020 §5.1) The invites the absorbed account made or used follow it too, so that none names it.
          env.DB.prepare(`UPDATE invites SET created_by = ?1 WHERE created_by = ?2 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE invites SET used_by = ?1 WHERE used_by = ?2 AND ${marked}`).bind(survivor, absorbed),
          // 14 to 17. (T-0210, R-0026 §2) The spaces the absorbed account belonged to follow it. Where the survivor is a member of the same space already, it keeps the higher of the
          // two roles (an unknown role counts for nothing), so the join gives no role the two accounts did not hold between them; then the rows left behind go, and the spaces it made
          // are the survivor's (a space is not served while its creator is suspended: that is the survivor now).
          env.DB.prepare(
            `UPDATE space_members SET role = (SELECT CASE WHEN ${roleRank("o.role")} > ${roleRank("space_members.role")} THEN o.role ELSE space_members.role END
                                                FROM space_members o WHERE o.space_id = space_members.space_id AND o.account_id = ?2)
              WHERE account_id = ?1 AND ${marked} AND EXISTS (SELECT 1 FROM space_members o WHERE o.space_id = space_members.space_id AND o.account_id = ?2)`,
          ).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE OR IGNORE space_members SET account_id = ?1 WHERE account_id = ?2 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`DELETE FROM space_members WHERE account_id = ?2 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE spaces SET created_by = ?1 WHERE created_by = ?2 AND ${marked}`).bind(survivor, absorbed),
          // 18 to 21. (T-0260, R-0027 §8) The absorbed account's own domain moves to the survivor if that has none; else it is removed.
          env.DB.prepare(
            `UPDATE domains SET owner = ?1, list_all = 0 WHERE owner = ?2 AND state <> 'removing' AND ${marked}
               AND NOT EXISTS (SELECT 1 FROM domains s WHERE s.owner = ?1 AND s.state <> 'removing')`,
          ).bind(survivor, absorbed),
          env.DB.prepare(`DELETE FROM domains WHERE owner = ?2 AND held = 0 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE domains SET state = 'removing', reason = NULL WHERE owner = ?2 AND held = 1 AND ${marked}`).bind(survivor, absorbed),
          env.DB.prepare(`UPDATE domains SET created_by = ?1 WHERE created_by = ?2 AND ${marked}`).bind(survivor, absorbed),
        ]);
      } catch {
        // A constraint (a GitHub number already on another account) rolls the whole batch back.
        return "refused";
      }
      if (abs === null) return results[1]!.meta.changes === 1 ? "added" : "refused";
      return results[2]!.meta.changes === 1 ? "absorbed" : "refused";
    },

    async removeIdentity(c) {
      // The conditions are the statement's own: another identity remains, it is not the house identity, and the hold does not stand
      // in the way (?5 is the session, ?6 the earliest record of a join that still holds).
      const removable = `EXISTS (SELECT 1 FROM identities r WHERE r.account_id = ?1 AND r.provider = ?2
                                   AND (SELECT COUNT(*) FROM identities WHERE account_id = ?1) > 1
                                   AND (?3 IS NULL OR NOT (r.provider = ?3 AND r.subject = ?4)))
                         AND ${mayChangeWays(1, 5, 6, 2)}`;
      const house = [c.houseIdentity?.provider ?? null, c.houseIdentity?.subject ?? null] as const;
      const args = [c.accountId, c.provider, ...house, c.fingerprint, c.holdCutoff] as const;
      const results = await env.DB.batch([
        // A way that was added by address switches matching off for good, or it would join again.
        env.DB.prepare(
          `UPDATE accounts SET email_join_off = 1, email_join_locked = 1 WHERE id = ?1
             AND EXISTS (SELECT 1 FROM identities WHERE account_id = ?1 AND provider = ?2 AND added_how = 'email') AND ${removable}`,
        ).bind(...args),
        env.DB.prepare(`UPDATE accounts SET github_id = NULL, github_login = NULL WHERE id = ?1 AND ?2 = 'github' AND ${removable}`).bind(...args),
        // Every other session of the account ends; the one that asked is ended after, below, if it came in by this way.
        env.DB.prepare(`DELETE FROM sessions WHERE account_id = ?1 AND fingerprint <> ?5 AND ${removable}`).bind(...args),
        env.DB.prepare(`DELETE FROM identities WHERE account_id = ?1 AND provider = ?2 AND ${removable}`).bind(...args),
        // No session outlives the way it came in by (T-0094, B1): the asker's own ends if that way is gone now.
        env.DB.prepare(
          `DELETE FROM sessions WHERE fingerprint = ?5 AND account_id = ?1 AND via_provider = ?2
             AND NOT EXISTS (SELECT 1 FROM identities WHERE account_id = ?1 AND provider = ?2) AND ?6 <> ''`,
        ).bind(...args),
      ]);
      if (results[3]!.meta.changes === 1) return "removed";
      const left = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM identities WHERE account_id = ?1) AS n,
                EXISTS (SELECT 1 FROM identities WHERE account_id = ?1 AND provider = ?2) AS has,
                EXISTS (SELECT 1 FROM identities WHERE account_id = ?1 AND provider = ?2 AND provider = ?3 AND subject = ?4) AS house,
                ${mayChangeWays(1, 5, 6, 2)} AS free`,
      )
        .bind(...args)
        .first<{ n: number; has: number; house: number; free: number }>();
      if (!left || left.has !== 1) return "none";
      if (left.house === 1) return "house";
      return left.n <= 1 ? "last" : left.free === 1 ? "last" : "held";
    },

    async setEmailJoinOff(accountId, off, guard) {
      // A locked account stays off: only the write that turns it off may touch it. Turning it on is also held (T-0094): a session
      // inside the hold that did not come in by an older way may not. (?4 is the session, ?5 the earliest record that still holds.)
      const result = await env.DB.prepare(
        `UPDATE accounts SET email_join_off = ?1 WHERE id = ?2 AND (?3 = 1 OR (COALESCE(email_join_locked, 0) = 0 AND ${mayChangeWays(2, 4, 5, null)}))`,
      )
        .bind(off ? 1 : null, accountId, off ? 1 : 0, guard.fingerprint, guard.holdCutoff)
        .run();
      if (result.meta.changes === 1) return "set";
      const row = await env.DB.prepare("SELECT COALESCE(email_join_locked, 0) AS locked FROM accounts WHERE id = ?").bind(accountId).first<{ locked: number }>();
      return row && row.locked === 0 ? "held" : "locked";
    },

    async dismissNotice(accountId, provider, fingerprint) {
      // The record is the account's, not the way's, so it survives the way's removal. Only a session that came in by an identity
      // added strictly before the join may dismiss it.
      const [marked] = await env.DB.batch([
        env.DB.prepare(
          `UPDATE accounts SET email_joined_dismissed = 1 WHERE id = ?1 AND email_joined_provider = ?2 AND email_joined_at IS NOT NULL
             AND EXISTS (SELECT 1 FROM sessions s JOIN identities v ON v.account_id = s.account_id AND v.provider = s.via_provider AND v.subject = s.via_subject
                          WHERE s.fingerprint = ?3 AND s.account_id = ?1 AND v.created_at < email_joined_at)`,
        ).bind(accountId, provider, fingerprint),
        env.DB.prepare("UPDATE identities SET notice_dismissed = 1 WHERE account_id = ?1 AND provider = ?2 AND added_how = 'email' AND EXISTS (SELECT 1 FROM accounts WHERE id = ?1 AND email_joined_dismissed = 1)").bind(accountId, provider),
      ]);
      return marked!.meta.changes === 1;
    },

    async createPendingJoin(p) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM pending_joins WHERE expires_at <= ?1 OR (provider = ?2 AND subject = ?3)").bind(p.createdAt, p.provider, p.subject),
        env.DB.prepare(
          `INSERT INTO pending_joins (fingerprint, provider, subject, display_name, email_hash, email_hosted, account_id, created_at, expires_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
        ).bind(p.fingerprint, p.provider, p.subject, p.name, p.emailHash, p.emailHosted ? 1 : 0, p.accountId, p.createdAt, p.expiresAt),
      ]);
    },

    async takePendingJoin(fingerprint, at) {
      // One statement: whoever deletes the row gets it, so two answers cannot both be served.
      const { results } = await env.DB.prepare(
        `DELETE FROM pending_joins WHERE fingerprint = ?1
         RETURNING provider, subject, display_name AS name, email_hash AS emailHash, email_hosted AS emailHosted, account_id AS accountId, expires_at AS expiresAt`,
      )
        .bind(fingerprint)
        .all<{ provider: string; subject: string; name: string; emailHash: string; emailHosted: number; accountId: string; expiresAt: string }>();
      const row = results[0];
      return row && at < row.expiresAt
        ? { provider: row.provider, subject: row.subject, name: row.name, emailHash: row.emailHash, emailHosted: row.emailHosted === 1, accountId: row.accountId }
        : null;
    },

    async hasOfferFrom(accountId, provider) {
      const row = await env.DB.prepare(
        `SELECT 1 AS found FROM identities mine
           JOIN identities theirs ON theirs.email_hash = mine.email_hash AND theirs.account_id <> mine.account_id
           JOIN accounts a ON a.id = theirs.account_id
          WHERE mine.account_id = ?1 AND mine.email_hash IS NOT NULL AND theirs.provider = ?2
            AND a.suspended_at IS NULL AND a.absorbed_into IS NULL LIMIT 1`,
      )
        .bind(accountId, provider)
        .first();
      return row !== null;
    },

    async extendSession(fingerprint, at, before, newEnd) {
      const done = await env.DB.prepare(
        `UPDATE sessions SET expires_at = ?4
          WHERE fingerprint = ?1 AND expires_at > ?2 AND expires_at < ?3
            AND EXISTS (SELECT 1 FROM accounts a WHERE a.id = sessions.account_id AND a.suspended_at IS NULL)
            AND EXISTS (SELECT 1 FROM identities WHERE account_id = sessions.account_id)`,
      )
        .bind(fingerprint, at, before, newEnd)
        .run();
      return (done.meta.changes ?? 0) > 0;
    },

    async deleteSession(fingerprint) {
      await env.DB.prepare("DELETE FROM sessions WHERE fingerprint = ?").bind(fingerprint).run();
    },

    async addAbuseCount({ day, kind, subject, account, units }) {
      const row = await env.DB.prepare(
        `INSERT INTO abuse_counts (day, kind, subject, account, n) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (day, kind, subject) DO UPDATE SET n = n + excluded.n RETURNING n`,
      )
        .bind(day, kind, subject, account, units)
        .first<{ n: number }>();
      return row!.n;
    },
    async listAbuseCounts(day) {
      const { results } = await env.DB.prepare("SELECT kind, subject, account, n AS count FROM abuse_counts WHERE day = ?").bind(day).all<StoredAbuseCount>();
      return results;
    },
    async sumAbuseRequests(from, before) {
      const { results } = await env.DB.prepare("SELECT subject, SUM(n) AS n FROM abuse_counts WHERE day >= ?1 AND day < ?2 AND kind = 'requests' GROUP BY subject")
        .bind(from, before)
        .all<{ subject: string; n: number }>();
      return new Map(results.map((r) => [r.subject, r.n]));
    },
    async recordAbuseNotices(notices) {
      if (notices.length === 0) return;
      const insert = env.DB.prepare("INSERT OR REPLACE INTO abuse_notices (day, kind, subject, account, n, usual) VALUES (?1, ?2, ?3, ?4, ?5, ?6)");
      await env.DB.batch(notices.map((n) => insert.bind(n.day, n.kind, n.subject, n.account, n.count, n.usual)));
    },
    async listAbuseNotices(account, since) {
      const { results } = await env.DB.prepare(
        "SELECT day, kind, subject, account, n AS count, usual FROM abuse_notices WHERE account = ?1 AND day >= ?2 ORDER BY day DESC, kind, subject",
      )
        .bind(account, since)
        .all<StoredAbuseNotice>();
      return results;
    },
    async removeAbuseBefore(day) {
      await env.DB.batch([env.DB.prepare("DELETE FROM abuse_counts WHERE day < ?").bind(day), env.DB.prepare("DELETE FROM abuse_notices WHERE day < ?").bind(day)]);
    },
    async listAccountKeys(accountId) {
      const rows = await env.DB.prepare(
        "SELECT id, name, created_at, revoked_at FROM account_keys WHERE account_id = ? ORDER BY created_at DESC, id LIMIT 100",
      )
        .bind(accountId)
        .all<{ id: string; name: string; created_at: string; revoked_at: string | null }>();
      return rows.results.map((r) => ({ keyId: r.id, name: r.name, createdAt: r.created_at, revokedAt: r.revoked_at }));
    },

    async revokeAccountKey(k) {
      const key = await env.DB.prepare("SELECT 1 AS found FROM account_keys WHERE id = ? AND account_id = ?")
        .bind(k.keyId, k.accountId)
        .first();
      if (!key) return false;
      await env.DB.batch([
        env.DB.prepare("UPDATE account_keys SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL").bind(k.at, k.keyId, k.accountId),
        // The key's default space goes with it (T-0229); it was never read for a revoked key.
        env.DB.prepare("DELETE FROM agent_default_space WHERE account_id = ? AND kind = 'key' AND credential_id = ?").bind(k.accountId, k.keyId),
      ]);
      return true;
    },

    async readVersion(artifactId, version) {
      const row = await versionOf(artifactId, version);
      // A file erased by hand leaves its row behind; that version is gone (R-0005 §3.2).
      const object = row && (await env.ARTIFACTS.get(row.key));
      return object ? { title: row.title, html: new Uint8Array(await object.arrayBuffer()) } : null;
    },

    async putFile(artifactId, version, html) {
      // Random: two updates from the same base must never write the same file (R-0005 §3.3).
      const key = `artifacts/${artifactId}/v${version}-${crypto.randomUUID()}.html`;
      await put(key, html);
      return key;
    },

    async hasFile(key) {
      return (await env.ARTIFACTS.head(key)) !== null;
    },

    async removeUnusedFile(key) {
      // Never a file a row names, whatever the caller believes: a restore shares its source's file.
      const named = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM versions WHERE r2_key = ?1) + (SELECT COUNT(*) FROM images WHERE r2_key = ?1) AS n`,
      )
        .bind(key)
        .first<{ n: number }>();
      if (named?.n === 0) await env.ARTIFACTS.delete(key);
    },

    async limitsOf(accountId) {
      const row = await env.DB.prepare(
        "SELECT limit_bytes AS bytes, limit_pages AS pages, limit_per_day AS perDay FROM accounts WHERE id = ?1 UNION ALL SELECT limit_bytes, limit_pages, limit_per_day FROM spaces WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = spaces.id)",
      )
        .bind(accountId)
        .first<{ bytes: number | null; pages: number | null; perDay: number | null }>();
      return row ?? { bytes: null, pages: null, perDay: null };
    },

    async addVersion(v, guard) {
      // Every statement repeats the condition: one that matches nothing does not fail the batch. The
      // limits are asked in the version's own statement; the artifact moves on only if that one wrote.
      const results = await env.DB.batch([
        // A version written before titles were kept takes the title that is about to change.
        env.DB.prepare(
          `UPDATE versions SET title = (SELECT title FROM artifacts WHERE id = ?1)
            WHERE artifact_id = ?1 AND version = ?2 AND title IS NULL
              AND EXISTS (SELECT 1 FROM artifacts WHERE id = ?1 AND current_version = ?2)`,
        ).bind(v.artifactId, v.baseVersion),
        env.DB.prepare(
          `INSERT INTO versions (artifact_id, version, r2_key, sha256, bytes, created_at, created_by, title, preview_slot)
           SELECT id, ?2 + 1, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, title), ?9
             FROM artifacts WHERE id = ?1 AND current_version = ?2 AND ${guard ? guardSql(9).all : "1"}${v.onlyPrivate ? ONLY_PRIVATE : ""}`,
        ).bind(v.artifactId, v.baseVersion, v.key, v.sha256, v.bytes, v.createdAt, v.createdBy, v.title, v.previewSlot, ...(guard ? guardBinds(guard) : [])),
        env.DB.prepare(
          `UPDATE artifacts SET current_version = ?2 + 1, title = COALESCE(?3, title)
            WHERE id = ?1 AND current_version = ?2
              AND EXISTS (SELECT 1 FROM versions WHERE artifact_id = ?1 AND version = ?2 + 1)`,
        ).bind(v.artifactId, v.baseVersion, v.title),
      ]);
      if (results[2]!.meta.changes === 1) return true;
      // Not written. Which of the two it was is read now, only for the answer.
      return (guard && (await breach(guard))) || false;
    },

    async listChats(account) {
      const { results } = await env.DB.prepare(`SELECT ${CHAT_COLUMNS} FROM agent_chats WHERE account = ? ORDER BY updated_at DESC, id DESC`).bind(account).all<ChatRow>();
      return results;
    },

    async chatOf(account, id) {
      return await env.DB.prepare(`SELECT ${CHAT_COLUMNS} FROM agent_chats WHERE id = ? AND account = ?`).bind(id, account).first<ChatRow>();
    },

    async createChat({ id, account, title, at, max }) {
      const made = await env.DB.prepare(
        `INSERT INTO agent_chats (id, account, title, status, created_at, updated_at)
         SELECT ?1, ?2, ?3, 'new', ?4, ?4
          WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?2 AND suspended_at IS NULL AND absorbed_into IS NULL)
            AND (SELECT COUNT(*) FROM agent_chats WHERE account = ?2) < ?5`,
      )
        .bind(id, account, title, at, max)
        .run();
      return made.meta.changes === 1;
    },

    async updateChat({ id, account, status, title, artifactId, at }) {
      await env.DB.prepare(
        "UPDATE agent_chats SET status = ?3, title = COALESCE(?4, title), artifact_id = COALESCE(?5, artifact_id), updated_at = ?6 WHERE id = ?1 AND account = ?2",
      )
        .bind(id, account, status, title ?? null, artifactId ?? null, at)
        .run();
    },

    async deleteChat(account, id) {
      const done = await env.DB.prepare("DELETE FROM agent_chats WHERE id = ? AND account = ?").bind(id, account).run();
      return done.meta.changes === 1;
    },

    async addImage(image, guard) {
      const key = `artifacts/${image.artifactId}/images/${crypto.randomUUID()}`;
      await env.ARTIFACTS.put(key, image.bytes, { httpMetadata: { contentType: image.contentType } });
      const added = await env.DB.prepare(
        `INSERT INTO images (id_hash, artifact_id, r2_key, content_type, sha256, bytes, created_at, created_by)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE ${guard ? guardSql(8).all : "1"}`,
      )
        .bind(
          image.idHash,
          image.artifactId,
          key,
          image.contentType,
          image.sha256,
          image.bytes.byteLength,
          image.createdAt,
          image.createdBy,
          ...(guard ? guardBinds(guard) : []),
        )
        .run();
      if (added.meta.changes === 1) return null;
      await env.ARTIFACTS.delete(key);
      const over = guard && (await breach(guard));
      if (!over) throw new Error("an image was not stored");
      return over;
    },

    async countImageFetch({ owner, at, since, max }) {
      // Counted in the statement that writes, so that two requests at once cannot both take the last place.
      const counted = await env.DB.prepare(
        `INSERT INTO image_fetches (owner, created_at)
         SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM image_fetches WHERE owner = ?1 AND created_at >= ?3) < ?4`,
      )
        .bind(owner, at, since, max)
        .run();
      return counted.meta.changes === 1;
    },

    // A space's own domain (T-0260). `held = 2` exists only inside `reserveDomain`'s batch.
    async domainOf(owner) {
      const row = await env.DB.prepare(`SELECT ${DOMAIN_COLUMNS} FROM domains WHERE owner = ? AND state <> 'removing'`).bind(owner).first<DomainRow>();
      return row ? domainRow(row) : null;
    },

    async claimDomain({ id, owner, hostname, token, by, at, maxPerAccount }) {
      // ?1 id, ?2 owner, ?3 hostname, ?4 token, ?5 who, ?6 at, ?7 the most claims. Who may claim is read in the statement that writes.
      const done = await env.DB.prepare(
        `INSERT OR IGNORE INTO domains (id, owner, hostname, token, state, held, created_by, created_at)
         SELECT ?1, ?2, ?3, ?4, 'waiting', 0, ?5, ?6
          WHERE (?2 = ?5 OR ${spaceAdminSql("?2", "?5")})
            AND (SELECT COUNT(*) FROM domains WHERE created_by = ?5 AND state <> 'removing') < ?7`,
      )
        .bind(id, owner, hostname, token, by, at, maxPerAccount)
        .run();
      if (done.meta.changes === 1) return "claimed";
      const why = await env.DB.prepare(
        `SELECT EXISTS (SELECT 1 FROM domains WHERE owner = ?1 AND state <> 'removing') AS has,
                (SELECT COUNT(*) FROM domains WHERE created_by = ?2 AND state <> 'removing') AS claims`,
      )
        .bind(owner, by)
        .first<{ has: number; claims: number }>();
      return why?.has === 1 ? "exists" : why && why.claims >= maxPerAccount ? "too_many" : "refused";
    },

    async domainPlaces(hostname) {
      const row = await env.DB.prepare(
        `SELECT (SELECT COUNT(*) FROM domains WHERE held = 1) AS held, EXISTS (SELECT 1 FROM domains WHERE held = 1 AND hostname = ?) AS has`,
      )
        .bind(hostname)
        .first<{ held: number; has: number }>();
      return { held: row?.held ?? 0, hostnameHeld: row?.has === 1 };
    },

    async setDomainQuota(used, at) {
      await env.DB.prepare("INSERT OR REPLACE INTO domain_quota (id, used, read_at) VALUES (1, ?, ?)").bind(used, at).run();
    },

    async reserveDomain({ id, max, at, replaced }) {
      // ?1 the claim. Its donor: another row that holds a place for the same hostname.
      const claim = `d.id = ?1 AND d.held = 0 AND d.state IN ('waiting', 'failed')`;
      const donor = `EXISTS (SELECT 1 FROM domains h WHERE h.hostname = d.hostname AND h.id <> d.id AND h.held = 1)`;
      const taken = `(SELECT t.hostname FROM domains t WHERE t.id = ?1 AND t.held = 2)`;
      const results = await env.DB.batch([
        // A takeover: the claim gets Cloudflare's id while it still counts for nothing (the one-live-row-per-hostname index), then the other row lets go.
        env.DB.prepare(
          `UPDATE domains AS d SET held = 2, cf_id = (SELECT h.cf_id FROM domains h WHERE h.hostname = d.hostname AND h.id <> d.id AND h.held = 1 LIMIT 1)
            WHERE ${claim} AND ${donor}`,
        ).bind(id),
        env.DB.prepare(
          `UPDATE domains SET state = 'failed', held = 0, cf_id = NULL, reason = ?2, checked_at = ?3
            WHERE hostname = ${taken} AND id <> ?1 AND held = 1 AND state <> 'removing'`,
        ).bind(id, replaced, at),
        env.DB.prepare(`DELETE FROM domains WHERE hostname = ${taken} AND id <> ?1 AND state = 'removing'`).bind(id),
        env.DB.prepare(`UPDATE domains SET held = 1, state = 'issuing', reason = NULL, held_at = ?2, checked_at = ?2 WHERE id = ?1 AND held = 2`).bind(id, at),
        // A new place: the cap, in the statement that takes it. Ours counts every row Cloudflare may have; theirs is as last read.
        env.DB.prepare(
          `UPDATE domains AS d SET held = 1, state = 'issuing', reason = NULL, held_at = ?2, checked_at = ?2
            WHERE ${claim} AND NOT ${donor}
              AND (SELECT COUNT(*) FROM domains WHERE held = 1) < ?3
              AND COALESCE((SELECT used FROM domain_quota WHERE id = 1), 0) < ?3`,
        ).bind(id, at, max),
      ]);
      return results[3]!.meta.changes === 1 ? "taken_over" : results[4]!.meta.changes === 1 ? "reserved" : "refused";
    },

    async setDomainHostnameId(id, cfId) {
      await env.DB.prepare("UPDATE domains SET cf_id = ?2 WHERE id = ?1 AND held = 1").bind(id, cfId).run();
    },

    async clearDomainHostnameId(id, cfId) {
      await env.DB.prepare("UPDATE domains SET cf_id = NULL WHERE id = ?1 AND cf_id = ?2").bind(id, cfId).run();
    },

    async setDomainState({ id, state, reason, at }) {
      // The guard that keeps a row whose place another claim took from ever being served again.
      await env.DB.prepare("UPDATE domains SET state = ?2, reason = ?3, checked_at = ?4 WHERE id = ?1 AND state <> 'removing' AND (?2 = 'failed' OR held = 1)")
        .bind(id, state, reason, at)
        .run();
    },

    async retryDomainCreate({ id, before, at }) {
      const done = await env.DB.prepare(
        "UPDATE domains SET held_at = ?3 WHERE id = ?1 AND held = 1 AND cf_id IS NULL AND state <> 'removing' AND (held_at IS NULL OR held_at < ?2)",
      )
        .bind(id, before, at)
        .run();
      return done.meta.changes === 1;
    },

    async freeDomainPlace({ id, before, reason, at }) {
      await env.DB.prepare(
        `UPDATE domains SET held = 0, state = 'failed', reason = ?3, checked_at = ?4
          WHERE id = ?1 AND held = 1 AND cf_id IS NULL AND state <> 'removing' AND (held_at IS NULL OR held_at < ?2)`,
      )
        .bind(id, before, reason, at)
        .run();
    },

    async removeDomain(id) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM domains WHERE id = ? AND held = 0").bind(id),
        // This one statement is also what stops the viewer: only a 'live' row is served.
        env.DB.prepare("UPDATE domains SET state = 'removing', reason = NULL WHERE id = ? AND held = 1").bind(id),
      ]);
    },

    async deleteRemovedDomain(id, unsentSince, cfId) {
      await env.DB.prepare(
        "DELETE FROM domains WHERE id = ?1 AND state = 'removing' AND (?2 IS NULL OR (cf_id IS NULL AND (held_at IS NULL OR held_at < ?2))) AND (?3 IS NULL OR cf_id = ?3)",
      )
        .bind(id, unsentSince ?? null, cfId ?? null)
        .run();
    },

    async domainsDue({ kind, before, limit }) {
      const which =
        kind === "pending"
          ? "(state IN ('removing', 'issuing') OR cf_id IS NULL)"
          : "state IN ('live', 'failed') AND cf_id IS NOT NULL AND (checked_at IS NULL OR checked_at < ?2)";
      const { results } = await env.DB.prepare(
        `SELECT ${DOMAIN_COLUMNS} FROM domains WHERE held = 1 AND ${which} AND ?2 IS NOT NULL ORDER BY checked_at, id LIMIT ?1`,
      )
        .bind(limit, before)
        .all<DomainRow>();
      return results.map(domainRow);
    },

    async touchDomain(id, at) {
      await env.DB.prepare("UPDATE domains SET checked_at = ?2 WHERE id = ?1").bind(id, at).run();
    },

    async setDomainListAll({ owner, by, listAll }) {
      // ?1 owner, ?2 who, ?3 the value. Who may is read in the statement that writes, as for a claim.
      const done = await env.DB.prepare(
        `UPDATE domains SET list_all = ?3 WHERE owner = ?1 AND state <> 'removing' AND (?1 = ?2 OR ${spaceAdminSql("?1", "?2")})`,
      )
        .bind(owner, by, listAll ? 1 : 0)
        .run();
      return done.meta.changes === 1;
    },

    async readLiveDomain(hostname) {
      const row = await env.DB.prepare(
        `SELECT d.hostname, d.owner, d.list_all AS listAll FROM domains d
          WHERE d.hostname = ?1 AND d.state = 'live'
            AND NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = d.owner AND ac.suspended_at IS NOT NULL)
            AND NOT (NOT EXISTS (SELECT 1 FROM accounts ac WHERE ac.id = d.owner) AND ${creatorSuspendedSql("d.owner")})`,
      )
        .bind(hostname)
        .first<{ hostname: string; owner: string; listAll: number }>();
      return row && { ...row, listAll: row.listAll === 1 };
    },

    async readNamedLink(owner, name) {
      const row = await env.DB.prepare(
        `SELECT l.link_hash AS linkHash
           FROM page_names n
           JOIN artifacts a ON a.id = n.artifact_id AND a.owner = n.owner
           JOIN links l ON l.link_hash = ${nameLink("a")}
          WHERE n.owner = ?1 AND n.name = ?2 AND ${servable("l", "a")}`,
      )
        .bind(owner, name)
        .first<{ linkHash: string }>();
      return row?.linkHash ?? null;
    },

    async listSitePages(owner, limit, all) {
      // `hasPicture` is by the rule `readLinkedScreenshot` answers by, so a card names a picture only when there is one to give.
      const card = `COALESCE(v.title, a.title) AS title, v.created_at AS date,
                COALESCE(v.screenshot_key, ${earlierPictureSql("a", "v", "key")}) IS NOT NULL AS hasPicture`;
      const version = "JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)";
      // With `all` (T-0289) the rows start at the owner's pages, a name or none. Both are limited by `servable`, the rule the page's address is served by, and to
      // the pages `owner` holds now.
      const { results } = await env.DB.prepare(
        all
          ? `SELECT n.name, l.link_id AS linkId, ${card}
               FROM artifacts a
               LEFT JOIN page_names n ON n.artifact_id = a.id AND n.owner = a.owner
               JOIN links l ON l.link_hash = CASE WHEN n.name IS NULL THEN ${addressableLink("a")} ELSE ${nameLink("a")} END
               ${version}
              WHERE a.owner = ?1 AND ${servable("l", "a")}
              ORDER BY v.created_at DESC, n.name, a.id LIMIT ?2`
          : `SELECT n.name, ${card}
               FROM page_names n
               JOIN artifacts a ON a.id = n.artifact_id AND a.owner = n.owner
               JOIN links l ON l.link_hash = ${nameLink("a")}
               ${version}
              WHERE n.owner = ?1 AND ${servable("l", "a")}
              ORDER BY v.created_at DESC, n.name LIMIT ?2`,
      )
        .bind(owner, limit)
        .all<{ name: string | null; linkId?: string | null; title: string; date: string; hasPicture: number }>();
      return results.map(({ linkId, ...row }) => ({ ...row, ...(linkId ? { linkId } : {}), hasPicture: row.hasPicture === 1 }));
    },

    async readImage(idHash, onSite) {
      const row = await env.DB.prepare(
        `SELECT i.r2_key, i.content_type
           FROM images i
          WHERE i.id_hash = ?1
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = i.artifact_id AND l.revoked_at IS NULL)
            AND NOT ${suspended("i.artifact_id")}
            AND ${onSiteSql("i.artifact_id", "?2")}`,
      )
        .bind(idHash, onSite ?? null)
        .first<{ r2_key: string; content_type: string }>();
      // A file erased by hand leaves its row behind; that image is gone.
      const object = row && (await env.ARTIFACTS.get(row.r2_key));
      return object ? { contentType: row.content_type, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
    },

    async screenshotTargetOf(artifactId, account) {
      const row = await env.DB.prepare(
        `SELECT a.created_by AS createdBy, a.owner, v.version, v.r2_key AS fileKey, v.screenshot_key AS screenshotKey, v.own_image AS ownImage,
                (SELECT l.link_id FROM links l WHERE l.artifact_id = a.id AND l.link_id IS NOT NULL ORDER BY l.created_at LIMIT 1) AS linkId,
                (EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AND a.visibility IS NULL AND NOT ${suspended("a.id")}) AS live,
                (EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL) AND NOT ${suspended("a.id")}) AS shown,
                ${grantOf("a.id", "?2")} AS grantRole, ${spaceOf("a", "?2")}
           FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
          WHERE a.id = ?1`,
      )
        .bind(artifactId, account ?? null)
        .first<Omit<ScreenshotTarget, "live" | "shown" | "grant" | "space"> & { live: number; shown: number; grantRole: string | null; space_public: number | null; space_role: string | null }>();
      if (!row) return null;
      const { grantRole: granted, space_public, space_role, ...rest } = row;
      return { ...rest, live: row.live === 1, shown: row.shown === 1, grant: grantRole(granted), space: spaceFacts({ space_public, space_role }) };
    },

    async screenshotCandidates({ limit, maxTries, onlyUnshot }) {
      const { results } = await env.DB.prepare(
        `SELECT a.id FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
          WHERE a.created_by <> 'e2e'
            AND (v.screenshot_key IS NULL OR (?3 = 0 AND v.own_image IS NULL))
            AND (?3 = 0 OR (NOT EXISTS (SELECT 1 FROM screenshot_stops WHERE day = ?4) AND (SELECT COUNT(*) FROM screenshot_calls WHERE day = ?4) < ?5))
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL AND l.link_id IS NOT NULL)
            AND a.visibility IS NULL
            AND NOT ${suspended("a.id")}
            AND (SELECT COUNT(*) FROM screenshot_calls c WHERE c.artifact_id = a.id AND c.version = v.version AND c.outcome <> 'stored') < ?2
          ORDER BY a.created_at DESC, a.id DESC LIMIT ?1`,
      )
        .bind(limit, maxTries, onlyUnshot ? 1 : 0, onlyUnshot?.day ?? "", onlyUnshot?.maxCalls ?? 0)
        .all<{ id: string }>();
      return results.map((row) => row.id);
    },

    async reserveScreenshot(r) {
      // Every limit is counted in the statement that writes the row, so calls made at once cannot all pass.
      const reserved = await env.DB.prepare(
        `INSERT INTO screenshot_calls (day, owner, artifact_id, version, created_at, ms, outcome)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'started'
          WHERE NOT EXISTS (SELECT 1 FROM screenshot_stops WHERE day = ?1)
            AND (SELECT COUNT(*) FROM screenshot_calls WHERE day = ?1) < ?7
            AND (SELECT COUNT(*) FROM screenshot_calls WHERE day = ?1 AND owner = ?2) < ?8
            AND (SELECT COALESCE(SUM(ms), 0) FROM screenshot_calls WHERE day = ?1) < ?9
            AND NOT EXISTS (SELECT 1 FROM screenshot_calls WHERE created_at > ?10)
            AND (?11 IS NULL OR NOT EXISTS (SELECT 1 FROM screenshot_calls WHERE artifact_id = ?3 AND created_at > ?11))`,
      )
        .bind(r.day, r.owner, r.artifactId, r.version, r.at, r.assumedMs, r.maxCalls, r.maxCallsPerOwner, r.maxMs, r.notAfter, r.pageNotAfter ?? null)
        .run();
      if (reserved.meta.changes === 1) return reserved.meta.last_row_id;
      // Not written: too soon after the last call, or over the day's cap or stopped. Asked after, only for the answer.
      const recent = await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM screenshot_calls WHERE created_at > ?) AS recent").bind(r.notAfter).first<{ recent: number }>();
      if (recent?.recent === 1) return "too_soon";
      if (r.pageNotAfter) {
        const page = await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM screenshot_calls WHERE artifact_id = ? AND created_at > ?) AS recent")
          .bind(r.artifactId, r.pageNotAfter)
          .first<{ recent: number }>();
        if (page?.recent === 1) return "page_recent";
      }
      return null;
    },

    async reserveModelCall(r) {
      // The account and every cap are judged in the statement that writes the row, so calls made at once cannot all pass.
      const allowed = "EXISTS (SELECT 1 FROM accounts WHERE id = ?2 AND suspended_at IS NULL AND absorbed_into IS NULL)";
      const reserved = await env.DB.prepare(
        `INSERT INTO model_calls (day, account, page, created_at, neurons, outcome)
         SELECT ?1, ?2, ?3, ?4, ?5, 'started'
          WHERE ${allowed}
            AND (?3 = 0 OR (SELECT COALESCE(SUM(page), 0) FROM model_calls WHERE day = ?1 AND account = ?2) < ?6)
            AND (SELECT COALESCE(SUM(neurons), 0) FROM model_calls WHERE day = ?1 AND account = ?2) + ?5 <= ?7
            AND (SELECT COALESCE(SUM(neurons), 0) FROM model_calls WHERE day = ?1) + ?5 <= ?8`,
      )
        .bind(r.day, r.account, r.newPage ? 1 : 0, r.at, r.neurons, r.maxPages, r.maxAccountNeurons, r.maxDayNeurons)
        .run();
      if (reserved.meta.changes === 1) return reserved.meta.last_row_id;
      // Not written. Asked after, only for the answer's words.
      const why = await env.DB.prepare(
        `SELECT ${allowed} AS allowed,
                COALESCE(SUM(page), 0) AS pages, COALESCE(SUM(neurons), 0) AS neurons
           FROM model_calls WHERE day = ?1 AND account = ?2`,
      )
        .bind(r.day, r.account)
        .first<{ allowed: number; pages: number; neurons: number }>();
      if (why?.allowed !== 1) return "no_account";
      if (r.newPage && why.pages >= r.maxPages) return "pages";
      return why.neurons + r.neurons > r.maxAccountNeurons ? "account_neurons" : "day_neurons";
    },

    async settleModelCall({ id, neurons, outcome }) {
      // Never more than was reserved: one wrong figure must not use up everyone's day. The row then says so.
      await env.DB.prepare(
        `UPDATE model_calls SET neurons = MIN(COALESCE(?2, neurons), neurons), outcome = CASE WHEN ?2 > neurons THEN 'over' ELSE ?3 END
          WHERE id = ?1 AND outcome = 'started'`,
      )
        .bind(id, neurons, outcome)
        .run();
    },

    async previewSlotCandidates(limit) {
      // Current versions of live, public pages whose slot was never decided (saved before T-0112), newest first.
      const { results } = await env.DB.prepare(
        `SELECT v.artifact_id AS artifactId, v.version, v.r2_key AS fileKey
           FROM artifacts a JOIN versions v ON v.artifact_id = a.id AND v.version = a.current_version
          WHERE v.preview_slot IS NULL
            AND EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = a.id AND l.revoked_at IS NULL)
            AND a.visibility IS NULL
            AND NOT ${suspended("a.id")}
          ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
      )
        .bind(limit)
        .all<{ artifactId: string; version: number; fileKey: string }>();
      return results;
    },

    async setPreviewSlot({ artifactId, version, slot }) {
      // Never over a slot already decided.
      await env.DB.prepare("UPDATE versions SET preview_slot = ?3 WHERE artifact_id = ?1 AND version = ?2 AND preview_slot IS NULL")
        .bind(artifactId, version, slot)
        .run();
    },

    async settleScreenshot({ id, ms, outcome }) {
      await env.DB.prepare("UPDATE screenshot_calls SET ms = COALESCE(?2, ms), outcome = ?3 WHERE id = ?1").bind(id, ms, outcome).run();
    },

    async stopScreenshots({ day, at }) {
      await env.DB.prepare("INSERT OR IGNORE INTO screenshot_stops (day, created_at) VALUES (?, ?)").bind(day, at).run();
    },

    async putScreenshot({ artifactId, version, bytes }) {
      const key = `screenshots/${artifactId}/${version}.jpg`;
      await env.ARTIFACTS.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
      const named = await env.DB.prepare(
        `UPDATE versions SET screenshot_key = ?3
          WHERE artifact_id = ?1 AND version = ?2 AND EXISTS (SELECT 1 FROM artifacts WHERE id = ?1 AND current_version = ?2)`,
      )
        .bind(artifactId, version, key)
        .run();
      if (named.meta.changes !== 1) {
        // The page moved on while the browser worked: this picture is of an older version.
        await env.ARTIFACTS.delete(key);
        return false;
      }
      // Only the newest version keeps a file: the others' are deleted, first the files, then the names.
      const { results } = await env.DB.prepare(
        "SELECT screenshot_key AS key FROM versions WHERE artifact_id = ?1 AND version <> ?2 AND screenshot_key IS NOT NULL",
      )
        .bind(artifactId, version)
        .all<{ key: string }>();
      const old = results.map((row) => row.key).filter((other) => other !== key);
      if (old.length > 0) await env.ARTIFACTS.delete(old);
      await env.DB.prepare("UPDATE versions SET screenshot_key = NULL WHERE artifact_id = ?1 AND version <> ?2 AND screenshot_key IS NOT NULL")
        .bind(artifactId, version)
        .run();
      return true;
    },

    async setOwnImage({ artifactId, version, idHash }) {
      await env.DB.prepare("UPDATE versions SET own_image = ?3 WHERE artifact_id = ?1 AND version = ?2").bind(artifactId, version, idHash).run();
    },

    async pageImageSize(artifactId, idHash) {
      const row = await env.DB.prepare("SELECT content_type, bytes FROM images WHERE id_hash = ?1 AND artifact_id = ?2").bind(idHash, artifactId).first<{ content_type: string; bytes: number }>();
      return row ? { contentType: row.content_type, bytes: row.bytes } : null;
    },

    async readPageImage(artifactId, idHash) {
      const row = await env.DB.prepare("SELECT r2_key, content_type FROM images WHERE id_hash = ?1 AND artifact_id = ?2")
        .bind(idHash, artifactId)
        .first<{ r2_key: string; content_type: string }>();
      const object = row && (await env.ARTIFACTS.get(row.r2_key));
      return object ? { contentType: row.content_type, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
    },

    async readLinked(linkHash) {
      const row = await env.DB.prepare(
        `SELECT v.r2_key
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ? AND ${servable("l", "a")}`,
      )
        .bind(linkHash)
        .first<{ r2_key: string }>();
      if (!row) return null;
      const object = await env.ARTIFACTS.get(row.r2_key);
      // Rows are written only after their blob, so this is damage, not "no such link".
      if (!object) throw new Error("a linked version has no stored bytes");
      return new Uint8Array(await object.arrayBuffer());
    },

    async readLinkedPage(linkHash, onSite) {
      const row = await env.DB.prepare(
        `SELECT v.r2_key, v.version, v.preview_slot AS previewSlot, v.screenshot_key IS NOT NULL AS hasScreenshot,
                ${earlierPictureSql("a", "v")} AS earlierVersion
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ?1 AND ${servable("l", "a")} AND ${onSiteSql("a.id", "?2")}`,
      )
        .bind(linkHash, onSite ?? null)
        .first<{ r2_key: string; version: number; previewSlot: number; hasScreenshot: number; earlierVersion: number | null }>();
      if (!row) return null;
      const object = await env.ARTIFACTS.get(row.r2_key);
      // Rows are written only after their blob, so this is damage, not "no such link".
      if (!object) throw new Error("a linked version has no stored bytes");
      const previewSlot = row.previewSlot === 1 || row.previewSlot === 2 ? row.previewSlot : 0;
      const own = row.hasScreenshot === 1;
      return {
        html: new Uint8Array(await object.arrayBuffer()),
        version: row.version,
        previewSlot,
        hasScreenshot: own || row.earlierVersion !== null,
        pictureVersion: own ? row.version : row.earlierVersion,
      };
    },

    async readLinkedScreenshot(linkHash, onSite) {
      const row = await env.DB.prepare(
        `SELECT COALESCE(v.screenshot_key, ${earlierPictureSql("a", "v", "key")}) AS key
           FROM links l
           JOIN artifacts a ON a.id = l.artifact_id
           JOIN versions v ON v.artifact_id = a.id AND v.version = COALESCE(l.pinned_version, a.current_version)
          WHERE l.link_hash = ?1 AND ${servable("l", "a")} AND ${onSiteSql("a.id", "?2")}`,
      )
        .bind(linkHash, onSite ?? null)
        .first<{ key: string | null }>();
      // A file erased by hand leaves its name behind: that screenshot is gone.
      const object = row?.key ? await env.ARTIFACTS.get(row.key) : null;
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    },

    async takeDown({ artifactId, at, by, byFounder }) {
      // One transaction. The row is written only if the page is not already down: for anyone but the founder, a
      // link of it is live; for the founder, no take-down of its own is in force or a link is live (so its
      // take-down takes force over an owner's, and a refusal always means the page is not served). The links are revoked only if this request's row was written.
      const [inserted] = await env.DB.batch<{ id: number }>([
        env.DB.prepare(
          `INSERT INTO takedowns (artifact_id, created_at, created_by)
           SELECT ?1, ?2, ?3
            WHERE CASE WHEN ?4 = 1
                       THEN (NOT EXISTS (SELECT 1 FROM takedowns f WHERE f.artifact_id = ?1 AND f.created_by = 'founder' AND f.undone_at IS NULL)
                             OR EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = ?1 AND l.revoked_at IS NULL))
                       ELSE EXISTS (SELECT 1 FROM links l WHERE l.artifact_id = ?1 AND l.revoked_at IS NULL) END
           RETURNING id`,
        ).bind(artifactId, at, by, byFounder ? 1 : 0),
        env.DB.prepare(
          `UPDATE links SET revoked_at = ?2
            WHERE artifact_id = ?1
              AND EXISTS (SELECT 1 FROM takedowns t WHERE t.artifact_id = ?1 AND t.created_at = ?2 AND t.created_by = ?3
                             AND t.id = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1))`,
        ).bind(artifactId, at, by),
      ]);
      if (inserted!.results.length === 0) return null;
      // The row this very statement created. Never a later SELECT MAX(id): another
      // take-down may have come in between (R-0005 §6.2).
      const id = inserted!.results[0]?.id;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) throw new Error("a take-down was not numbered");
      return id;
    },

    async changeSlot(c) {
      // One transaction. The change is inserted only if the slot is still at baseSeq and the page is
      // under its limits; the slot then follows the page's newest change, and only if that is this
      // slot's. Every statement repeats its own condition: one that matches nothing does not fail a batch.
      const slotSeq = "COALESCE((SELECT seq FROM state_slots WHERE artifact_id = a.id AND key = ?2), 0)";
      const newest = "(SELECT MAX(seq) FROM state_changes WHERE artifact_id = ?1)";
      const results = await env.DB.batch<{ seq: number }>([
        env.DB.prepare(
          `INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by)
           SELECT a.id, COALESCE((SELECT MAX(seq) FROM state_changes WHERE artifact_id = a.id), 0) + 1,
                  ?2, ?3, ?4, ?5
             FROM artifacts a
            WHERE a.id = ?1
              AND ${slotSeq} = ?6
              AND (?3 IS NOT NULL OR ?6 > 0)
              AND NOT EXISTS (SELECT 1 FROM state_slots WHERE artifact_id = a.id AND key = ?2 AND value IS ?3)
              AND (?6 > 0 OR ?3 IS NULL OR (SELECT COUNT(*) FROM state_slots WHERE artifact_id = a.id) < ?7)
           RETURNING seq`,
        ).bind(c.artifactId, c.key, c.value, c.at, c.by, c.baseSeq, c.maxSlots),
        c.value === null
          ? env.DB.prepare(
              `DELETE FROM state_slots
                WHERE artifact_id = ?1 AND key = ?2
                  AND EXISTS (SELECT 1 FROM state_changes n
                               WHERE n.artifact_id = ?1 AND n.key = ?2 AND n.value IS NULL
                                 AND n.seq = ${newest} AND n.seq > state_slots.seq)`,
            ).bind(c.artifactId, c.key)
          : env.DB.prepare(
              `INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by)
               SELECT n.artifact_id, n.key, n.value, n.seq, n.created_at, n.created_by
                 FROM state_changes n
                WHERE n.artifact_id = ?1 AND n.key = ?2 AND n.value IS NOT NULL AND n.seq = ${newest}
               ON CONFLICT (artifact_id, key) DO UPDATE
                  SET value = excluded.value, seq = excluded.seq,
                      updated_at = excluded.updated_at, updated_by = excluded.updated_by
                WHERE excluded.seq > state_slots.seq`,
            ).bind(c.artifactId, c.key),
        env.DB.prepare(
          `DELETE FROM state_changes WHERE artifact_id = ?1 AND seq <= ${newest} - ?2`,
        ).bind(c.artifactId, c.keepChanges),
      ]);
      const seq = results[0]!.results[0]?.seq;
      if (typeof seq === "number") return { kind: "done", seq };

      // Nothing was written. Why is read now, which is only for the answer: it changes nothing.
      const [page, slot, count] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare(
          "SELECT (SELECT MAX(seq) FROM state_changes WHERE artifact_id = a.id) AS seq FROM artifacts a WHERE a.id = ?",
        ).bind(c.artifactId),
        env.DB.prepare("SELECT value, seq FROM state_slots WHERE artifact_id = ? AND key = ?").bind(c.artifactId, c.key),
        env.DB.prepare("SELECT COUNT(*) AS n FROM state_slots WHERE artifact_id = ?").bind(c.artifactId),
      ]);
      if (!page!.results[0]) return { kind: "gone" };
      const held = slot!.results[0] as { value: string; seq: number } | undefined;
      if (c.value === null) {
        // A slot that is gone is as asked, which is what a repeated removal finds.
        return held ? { kind: "conflict", seq: held.seq } : { kind: "unchanged", seq: (page!.results[0].seq as number | null) ?? 0 };
      }
      if (held?.value === c.value) return { kind: "unchanged", seq: held.seq };
      if ((held?.seq ?? 0) !== c.baseSeq) return { kind: "conflict", seq: held?.seq ?? 0 };
      return (count!.results[0]!.n as number) >= c.maxSlots ? { kind: "full" } : { kind: "conflict", seq: held?.seq ?? 0 };
    },

    async isLinkLive(linkHash, onSite) {
      const row = await env.DB.prepare(
        `SELECT 1 AS live FROM links WHERE link_hash = ?1 AND revoked_at IS NULL AND ${isPublic("artifact_id")} AND NOT ${suspended("artifact_id")} AND ${onSiteSql("artifact_id", "?2")}`,
      )
        .bind(linkHash, onSite ?? null)
        .first();
      return row !== null;
    },

    async changeSlotAsGuest(c) {
      // As changeSlot, one transaction, but the page is found through its link, which must not be
      // revoked, in the very statement that records the change. The slot must exist. And the page
      // must have fewer than maxSince guest changes since `since`. Nothing here can create a slot.
      // The owner's setting "visitors can change data" (T-0148) is checked in these same statements, so turning it off cannot race a write.
      const onSite = c.onSite ?? null;
      const live = (owner: string) =>
        `l.link_hash = ?1 AND l.revoked_at IS NULL AND ${isPublic("l.artifact_id")} AND NOT ${suspended("l.artifact_id")} AND ${visitorsMayEdit("l.artifact_id")} AND ${onSiteSql("l.artifact_id", owner)}`;
      const artifact = (owner: string) =>
        `(SELECT artifact_id FROM links WHERE link_hash = ?1 AND revoked_at IS NULL AND ${isPublic("artifact_id")} AND NOT ${suspended("artifact_id")} AND ${visitorsMayEdit("artifact_id")} AND ${onSiteSql("artifact_id", owner)})`;
      const newest = (owner: string) => `(SELECT MAX(seq) FROM state_changes WHERE artifact_id = ${artifact(owner)})`;
      const results = await env.DB.batch<{ seq: number }>([
        env.DB.prepare(
          `INSERT INTO state_changes (artifact_id, seq, key, value, created_at, created_by)
           SELECT l.artifact_id, COALESCE((SELECT MAX(seq) FROM state_changes WHERE artifact_id = l.artifact_id), 0) + 1,
                  ?2, ?3, ?4, 'guest'
             FROM links l
            WHERE ${live("?8")}
              AND ?5 > 0
              AND (SELECT seq FROM state_slots WHERE artifact_id = l.artifact_id AND key = ?2) = ?5
              AND NOT EXISTS (SELECT 1 FROM state_slots WHERE artifact_id = l.artifact_id AND key = ?2 AND value = ?3)
              AND (SELECT COUNT(*) FROM state_changes
                    WHERE artifact_id = l.artifact_id AND created_by = 'guest' AND created_at >= ?6) < ?7
           RETURNING seq`,
        ).bind(c.linkHash, c.key, c.value, c.at, c.baseSeq, c.since, c.maxSince, onSite),
        env.DB.prepare(
          `INSERT INTO state_slots (artifact_id, key, value, seq, updated_at, updated_by)
           SELECT n.artifact_id, n.key, n.value, n.seq, n.created_at, n.created_by
             FROM state_changes n
            WHERE n.artifact_id = ${artifact("?3")} AND n.key = ?2 AND n.value IS NOT NULL AND n.seq = ${newest("?3")}
              AND EXISTS (SELECT 1 FROM state_slots WHERE artifact_id = n.artifact_id AND key = ?2)
           ON CONFLICT (artifact_id, key) DO UPDATE
              SET value = excluded.value, seq = excluded.seq,
                  updated_at = excluded.updated_at, updated_by = excluded.updated_by
            WHERE excluded.seq > state_slots.seq`,
        ).bind(c.linkHash, c.key, onSite),
        env.DB.prepare(`DELETE FROM state_changes WHERE artifact_id = ${artifact("?3")} AND seq <= ${newest("?3")} - ?2`).bind(
          c.linkHash,
          c.keepChanges,
          onSite,
        ),
      ]);
      const seq = results[0]!.results[0]?.seq;
      if (typeof seq === "number") return { kind: "done", seq };

      // Nothing was written. Why is read now, only for the answer.
      const [page, slot, count] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare(
          `SELECT artifact_id AS id, ${visitorsMayEdit("artifact_id")} AS editable FROM links WHERE link_hash = ?1 AND revoked_at IS NULL AND ${isPublic("artifact_id")} AND NOT ${suspended("artifact_id")} AND ${onSiteSql("artifact_id", "?2")}`,
        ).bind(c.linkHash, onSite),
        env.DB.prepare(
          `SELECT s.value, s.seq FROM state_slots s JOIN links l ON l.artifact_id = s.artifact_id
            WHERE l.link_hash = ? AND l.revoked_at IS NULL AND s.key = ?`,
        ).bind(c.linkHash, c.key),
        env.DB.prepare(
          `SELECT COUNT(*) AS n FROM state_changes n JOIN links l ON l.artifact_id = n.artifact_id
            WHERE l.link_hash = ? AND l.revoked_at IS NULL AND n.created_by = 'guest' AND n.created_at >= ?`,
        ).bind(c.linkHash, c.since),
      ]);
      if (!page!.results[0]) return { kind: "gone" };
      if (!page!.results[0].editable) return { kind: "refused" };
      const held = slot!.results[0] as { value: string; seq: number } | undefined;
      if (!held) return { kind: "missing" };
      if (held.value === c.value) return { kind: "unchanged", seq: held.seq };
      if (held.seq !== c.baseSeq) return { kind: "conflict", seq: held.seq };
      return (count!.results[0]!.n as number) >= c.maxSince ? { kind: "limit" } : { kind: "conflict", seq: held.seq };
    },

    async readLinkedSlots(linkHash, onSite) {
      // One transaction: the check that the link is live and the reads agree.
      const [live, newest, slots] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare(
          `SELECT artifact_id AS id, ${visitorsMayEdit("artifact_id")} AS editable FROM links WHERE link_hash = ?1 AND revoked_at IS NULL AND ${isPublic("artifact_id")} AND NOT ${suspended("artifact_id")} AND ${onSiteSql("artifact_id", "?2")}`,
        ).bind(linkHash, onSite ?? null),
        env.DB.prepare(
          `SELECT MAX(c.seq) AS seq FROM state_changes c JOIN links l ON l.artifact_id = c.artifact_id
            WHERE l.link_hash = ? AND l.revoked_at IS NULL`,
        ).bind(linkHash),
        env.DB.prepare(
          `SELECT s.key, s.value, s.seq, s.updated_at AS at, s.updated_by AS by
             FROM state_slots s JOIN links l ON l.artifact_id = s.artifact_id
            WHERE l.link_hash = ? AND l.revoked_at IS NULL ORDER BY s.key`,
        ).bind(linkHash),
      ]);
      if (!live!.results[0]) return null;
      return {
        seq: (newest!.results[0]!.seq as number | null) ?? 0,
        slots: slots!.results as unknown as StoredSlot[],
        visitorsCanChange: live!.results[0].editable === 1,
      };
    },

    async readSlots(artifactId, afterSeq) {
      const [newest, slots, changes] = await env.DB.batch<Record<string, string | number | null>>([
        env.DB.prepare("SELECT MAX(seq) AS seq FROM state_changes WHERE artifact_id = ?").bind(artifactId),
        env.DB.prepare(
          "SELECT key, value, seq, updated_at AS at, updated_by AS by FROM state_slots WHERE artifact_id = ? ORDER BY key",
        ).bind(artifactId),
        env.DB.prepare(
          `SELECT seq, key, value, created_at AS at, created_by AS by
             FROM state_changes WHERE artifact_id = ?1 AND ?2 IS NOT NULL AND seq > ?2 ORDER BY seq`,
        ).bind(artifactId, afterSeq),
      ]);
      return {
        seq: (newest!.results[0]!.seq as number | null) ?? 0,
        slots: slots!.results as unknown as StoredSlot[],
        changes: changes!.results as unknown as StoredChange[],
      };
    },

    async putBack({ artifactId, takedownId, at, by, byFounder }) {
      // Every statement repeats the conditions: one that matches nothing does not fail the batch.
      // A take-down by the founder that is still in force may be undone only by the founder, whoever
      // made the latest take-down: otherwise the owner could take the page down once more, and put that back.
      const allowed = `(?5 = 1 OR NOT EXISTS (SELECT 1 FROM takedowns f WHERE f.artifact_id = ?1 AND f.created_by = 'founder' AND f.undone_at IS NULL))`;
      const results = await env.DB.batch([
        env.DB.prepare(
          `UPDATE takedowns SET undone_at = ?3, undone_by = ?4
            WHERE id = ?2 AND artifact_id = ?1 AND undone_at IS NULL
              AND id = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1) AND ${allowed}`,
        ).bind(artifactId, takedownId, at, by, byFounder ? 1 : 0),
        env.DB.prepare(
          `UPDATE links SET revoked_at = NULL
            WHERE artifact_id = ?1 AND ?2 = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)
              AND ${allowed}`,
        ).bind(artifactId, takedownId, at, by, byFounder ? 1 : 0),
        // The founder's put-back ends every one of its earlier take-downs too, so that none lingers.
        env.DB.prepare(
          `UPDATE takedowns SET undone_at = ?3, undone_by = ?4
            WHERE artifact_id = ?1 AND undone_at IS NULL AND created_by = 'founder' AND ?5 = 1
              AND ?2 = (SELECT MAX(id) FROM takedowns WHERE artifact_id = ?1)`,
        ).bind(artifactId, takedownId, at, by, byFounder ? 1 : 0),
      ]);
      // A repeat with the latest number changes no take-down but still matches the links.
      return results[1]!.meta.changes > 0;
    },
  };
}
