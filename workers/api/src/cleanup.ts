import type { Env } from "./env";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const EXPIRED = "SELECT id FROM artifacts WHERE created_by = 'e2e' AND created_at < ?";

/** Deletes smoke-test artifacts (created_by = 'e2e') older than 24 hours (R-0003 §3.5). */
export async function deleteExpiredE2e(env: Env, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - MAX_AGE_MS).toISOString();
  // Sessions past their end are of no use (a request already refuses them); the row only takes room.
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now.toISOString()).run();
  // Likewise a question nobody answered in time (T-0094): it already grants nothing.
  await env.DB.prepare("DELETE FROM pending_joins WHERE expires_at <= ?").bind(now.toISOString()).run();
  // The day counts of Browser Run calls (T-0110) matter only for the day: keep a month for a look, then drop them.
  const monthAgo = new Date(now.getTime() - 30 * MAX_AGE_MS).toISOString().slice(0, 10);
  await env.DB.prepare("DELETE FROM screenshot_calls WHERE day < ?").bind(monthAgo).run();
  await env.DB.prepare("DELETE FROM screenshot_stops WHERE day < ?").bind(monthAgo).run();
  // DISTINCT: a restored version shares its source's file.
  const { results: pages } = await env.DB.prepare(EXPIRED).bind(cutoff).all<{ id: string }>();
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT r2_key FROM versions WHERE artifact_id IN (${EXPIRED})
     UNION ALL SELECT r2_key FROM images WHERE artifact_id IN (${EXPIRED})`,
  )
    .bind(cutoff, cutoff)
    .all<{ r2_key: string }>();
  // Blobs first: if the rows then fail to delete, the next run finds them again.
  for (let i = 0; i < results.length; i += 1000) {
    await env.ARTIFACTS.delete(results.slice(i, i + 1000).map((r) => r.r2_key));
  }
  await env.DB.batch([
    // A deleted page's short name goes with it (T-0246), so that the name can be used again.
    env.DB.prepare(`DELETE FROM page_names WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM images WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM links WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
    env.DB.prepare(`DELETE FROM versions WHERE artifact_id IN (${EXPIRED})`).bind(cutoff),
    env.DB.prepare("DELETE FROM artifacts WHERE created_by = 'e2e' AND created_at < ?").bind(cutoff),
  ]);
  // An image added while this ran lost its row above, and its file is not in the list read before.
  // Only now can no new row appear for these pages (the foreign key), and a file is written before
  // its row, so every completed add is under the page's prefix.
  for (const { id } of pages) {
    let listed: R2Objects;
    do {
      listed = await env.ARTIFACTS.list({ prefix: `artifacts/${id}/images/` });
      if (listed.objects.length > 0) await env.ARTIFACTS.delete(listed.objects.map((o) => o.key));
    } while (listed.truncated);
  }
}
