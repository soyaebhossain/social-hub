import { sql } from "drizzle-orm";
import { syncEnvAccounts } from "./accounts";
import { getDb } from "./db";
import { checkAccountHealth } from "./health";
import { scheduleRepeats } from "./repeat";
import { weeklyReport } from "./report";
import { refreshMetrics, syncInbox } from "./insights";
import { publishPost, STALE_MINUTES } from "./publish";

const TICK_MS = Number(process.env.WORKER_INTERVAL_SECONDS || 30) * 1000;

/**
 * Finds work that is due and publishes it:
 *  - scheduled posts whose time has come (and approved posts waiting to go out)
 *  - failed jobs whose automatic retry time has come
 *  - jobs stuck in "publishing" after a crash
 * Every job is claimed atomically inside publishPost, so running this alongside a
 * user's click, or on several servers at once, never posts twice.
 */
export async function runDueJobs(): Promise<number> {
  const db = await getDb();
  const due = await db.execute<{ id: string; post_id: string }>(sql`
    SELECT j.id, j.post_id
    FROM publish_jobs j JOIN posts p ON p.id = j.post_id
    WHERE p.status = 'approved'
      AND (p.scheduled_at IS NULL OR p.scheduled_at <= now())
      AND (
        (j.status = 'pending' AND (p.scheduled_at IS NOT NULL OR p.updated_at < now() - interval '1 minute'))
        OR (j.status = 'failed' AND j.next_attempt_at IS NOT NULL AND j.next_attempt_at <= now())
        OR (j.status = 'publishing' AND j.updated_at < now() - make_interval(mins => ${STALE_MINUTES}))
      )
    LIMIT 100`);

  const byPost = new Map<string, string[]>();
  for (const r of due.rows) byPost.set(r.post_id, [...(byPost.get(r.post_id) ?? []), r.id]);
  for (const [postId, jobIds] of byPost) {
    try {
      await publishPost(postId, jobIds, null);
    } catch (e) {
      console.error("[worker] publish failed", postId, e);
    }
  }
  return byPost.size;
}

const g = globalThis as unknown as { __socialHubWorker?: NodeJS.Timeout };

/** Start the background loop once per server process. */
export function startWorker() {
  if (g.__socialHubWorker || process.env.WORKER_DISABLED === "1") return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await syncEnvAccounts();
      const n = await runDueJobs();
      if (n) console.log(`[worker] processed ${n} post(s)`);
      const r = await scheduleRepeats().catch((e) => (console.error("[worker] repeat failed", e), 0));
      if (r) console.log(`[worker] scheduled ${r} repeat(s)`);
      await refreshMetrics();
      await syncInbox();
      await checkAccountHealth().catch((e) => console.error("[worker] health check failed", e));
      await weeklyReport().catch((e) => console.error("[worker] weekly report failed", e));
    } catch (e) {
      console.error("[worker] tick failed", e);
    } finally {
      running = false;
    }
  };
  g.__socialHubWorker = setInterval(tick, TICK_MS);
  g.__socialHubWorker.unref?.();
  setTimeout(tick, 5000).unref?.();
  console.log(`[worker] started — checking every ${TICK_MS / 1000}s`);
}
