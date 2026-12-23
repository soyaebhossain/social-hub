import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { getSettings } from "./settings";
import { freeSlots } from "./time";

export { nextAt } from "./time";

export async function nextQueueSlots(count = 6): Promise<Date[]> {
  const { queueSlots } = await getSettings();
  const db = await getDb();
  const r = await db.execute<{ at: string }>(sql`
    SELECT scheduled_at AS at FROM posts
    WHERE scheduled_at > now() AND status IN ('approved','pending_approval')`);
  return freeSlots(queueSlots, r.rows.map((x) => new Date(x.at).getTime()), count);
}

export interface BestTime {
  /** 0 = Sunday */
  weekday: number;
  hour: number;
  /** average engagement per post in this hour */
  score: number;
  posts: number;
}

/**
 * When your own posts did best (likes + 2×comments + 3×shares, last 120 days),
 * by weekday and hour. Needs at least 2 posts in a slot to count it.
 */
export async function bestTimes(limit = 5): Promise<{ source: "yours" | "general"; times: BestTime[] }> {
  const db = await getDb();
  const n = (k: string) => sql.raw(`coalesce((j.metrics->>'${k}')::bigint, 0)`);
  const r = await db.execute<{ weekday: number; hour: number; score: number; posts: number }>(sql`
    SELECT extract(dow FROM j.published_at)::int AS weekday, extract(hour FROM j.published_at)::int AS hour,
      round(avg(${n("likes")} + 2 * ${n("comments")} + 3 * ${n("shares")}))::int AS score, count(*)::int AS posts
    FROM publish_jobs j
    WHERE j.status = 'success' AND j.metrics IS NOT NULL AND j.published_at > now() - interval '120 days'
    GROUP BY 1, 2 HAVING count(*) >= 2
    ORDER BY score DESC, posts DESC LIMIT ${limit}`);
  if (r.rows.length >= 2) return { source: "yours", times: r.rows.map((x) => ({ ...x, score: Number(x.score), posts: Number(x.posts) })) };
  // Not enough history yet: commonly good evening/lunch times.
  return {
    source: "general",
    times: [
      { weekday: 3, hour: 20, score: 0, posts: 0 },
      { weekday: 5, hour: 21, score: 0, posts: 0 },
      { weekday: 0, hour: 13, score: 0, posts: 0 },
      { weekday: 2, hour: 19, score: 0, posts: 0 },
    ],
  };
}
