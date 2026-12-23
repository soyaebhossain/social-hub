import { eq, sql } from "drizzle-orm";
import { accountCtx } from "./accounts";
import { getDb, schema } from "./db";
import { notifyWho } from "./notify";
import { adapters } from "./platforms";
import { isPlatformId } from "./types";
import { emit } from "./webhooks";

/** Stats and comments are followed for this long after a post goes out. */
const FOLLOW_DAYS = 30;
const METRICS_EVERY_HOURS = Number(process.env.METRICS_INTERVAL_HOURS || 6);
const INBOX_EVERY_MINUTES = Number(process.env.INBOX_INTERVAL_MINUTES || 15);

type Due = {
  id: string;
  post_id: string;
  platform: string;
  account_id: string;
  remote_id: string;
};

/** Fetch likes/comments/shares/views for recently published posts. */
export async function refreshMetrics(limit = 20, force = false): Promise<number> {
  const db = await getDb();
  const due = await db.execute<Due>(sql`
    SELECT id, post_id, platform, account_id, remote_id FROM publish_jobs
    WHERE status = 'success' AND remote_id IS NOT NULL AND account_id IS NOT NULL
      AND published_at > now() - make_interval(days => ${FOLLOW_DAYS})
      AND (${force} OR metrics_at IS NULL OR metrics_at < now() - make_interval(hours => ${METRICS_EVERY_HOURS}))
    ORDER BY metrics_at NULLS FIRST LIMIT ${limit}`);
  let n = 0;
  for (const j of due.rows) {
    const a = isPlatformId(j.platform) ? adapters[j.platform] : undefined;
    if (!a?.metrics) {
      await db.update(schema.publishJobs).set({ metricsAt: sql`now()` }).where(eq(schema.publishJobs.id, j.id));
      continue;
    }
    try {
      const ctx = await accountCtx(j.account_id);
      if (!ctx) continue;
      const metrics = await a.metrics(j.remote_id, ctx);
      await db.update(schema.publishJobs).set({ metrics, metricsAt: sql`now()` }).where(eq(schema.publishJobs.id, j.id));
      n++;
    } catch (e) {
      // e.g. a missing permission — try again next round, not every tick
      await db.update(schema.publishJobs).set({ metricsAt: sql`now()` }).where(eq(schema.publishJobs.id, j.id));
      console.warn(`[insights] metrics ${j.platform} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return n;
}

/** Pull new comments on recently published posts into the shared inbox. */
export async function syncInbox(limit = 15, force = false): Promise<number> {
  const db = await getDb();
  const due = await db.execute<Due & { first_comment: string }>(sql`
    SELECT j.id, j.post_id, j.platform, j.account_id, j.remote_id, p.first_comment FROM publish_jobs j JOIN posts p ON p.id = j.post_id
    WHERE j.status = 'success' AND j.remote_id IS NOT NULL AND j.account_id IS NOT NULL
      AND j.published_at > now() - make_interval(days => ${FOLLOW_DAYS})
      AND (${force} OR j.inbox_synced_at IS NULL OR j.inbox_synced_at < now() - make_interval(mins => ${INBOX_EVERY_MINUTES}))
    ORDER BY j.inbox_synced_at NULLS FIRST LIMIT ${limit}`);
  let added = 0;
  for (const j of due.rows) {
    const a = isPlatformId(j.platform) ? adapters[j.platform] : undefined;
    await db.update(schema.publishJobs).set({ inboxSyncedAt: sql`now()` }).where(eq(schema.publishJobs.id, j.id));
    if (!a?.fetchComments) continue;
    try {
      const ctx = await accountCtx(j.account_id);
      if (!ctx) continue;
      const comments = await a.fetchComments(j.remote_id, ctx);
      // our own first comment and our replies come back too — leave them out
      const ours = await db.execute<{ reply_text: string }>(sql`SELECT reply_text FROM inbox_items WHERE job_id = ${j.id} AND reply_text IS NOT NULL`);
      const mine = new Set([j.first_comment.trim(), ...ours.rows.map((r) => r.reply_text.trim())].filter(Boolean));
      const fresh = comments.filter((c) => !mine.has(c.body.trim()));
      if (!fresh.length) continue;
      const inserted = await db
        .insert(schema.inboxItems)
        .values(
          fresh.map((c) => ({
            jobId: j.id,
            accountId: j.account_id,
            platform: j.platform,
            remoteId: c.remoteId,
            meta: c.meta ?? {},
            author: c.author ?? null,
            body: c.body.slice(0, 5000),
            url: c.url ?? null,
            createdAt: c.createdAt,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: schema.inboxItems.id });
      if (inserted.length) {
        added += inserted.length;
        emit("inbox.new", { postId: j.post_id, platform: j.platform, count: inserted.length });
        await notifyWho("inbox.reply", {
          kind: "inbox.new",
          title: `${ctx.name}-এ ${inserted.length}টি নতুন মন্তব্য`,
          link: "/inbox",
        });
      }
    } catch (e) {
      console.warn(`[inbox] ${j.platform} failed:`, e instanceof Error ? e.message : e);
    }
  }
  return added;
}
