import { sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { refreshMetrics } from "@/lib/insights";

const n = (k: string) => sql.raw(`coalesce((j.metrics->>'${k}')::bigint, 0)`);

/**
 * Engagement over a period: per-day totals, per-platform totals and the best posts.
 * ?days=7|30|90 &brand=<id>
 */
export async function GET(request: Request) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const q = new URL(request.url).searchParams;
  const days = [7, 30, 90].includes(Number(q.get("days"))) ? Number(q.get("days")) : 30;
  const brand = q.get("brand");
  const brandSql = isUuid(brand) ? sql`AND p.brand_id = ${brand}` : sql``;
  const base = sql`FROM publish_jobs j JOIN posts p ON p.id = j.post_id
    WHERE j.status = 'success' AND j.published_at > now() - make_interval(days => ${days}) ${brandSql}`;
  const db = await getDb();

  const [daily, byPlatform, top, totals] = await Promise.all([
    db.execute(sql`SELECT to_char(date_trunc('day', j.published_at), 'YYYY-MM-DD') AS day, count(*)::int AS posts,
        sum(${n("likes")})::int AS likes, sum(${n("comments")})::int AS comments, sum(${n("shares")})::int AS shares, sum(${n("views")})::int AS views
      ${base} GROUP BY 1 ORDER BY 1`),
    db.execute(sql`SELECT j.platform, count(*)::int AS posts,
        sum(${n("likes")})::int AS likes, sum(${n("comments")})::int AS comments, sum(${n("shares")})::int AS shares, sum(${n("views")})::int AS views
      ${base} GROUP BY 1 ORDER BY 2 DESC`),
    db.execute(sql`SELECT j.post_id AS "postId", j.platform, j.account_name AS "accountName", j.url, j.published_at AS "publishedAt",
        left(coalesce(nullif(p.title, ''), p.caption), 120) AS label,
        ${n("likes")}::int AS likes, ${n("comments")}::int AS comments, ${n("shares")}::int AS shares, ${n("views")}::int AS views,
        (${n("likes")} + 2 * ${n("comments")} + 3 * ${n("shares")})::int AS score
      ${base} ORDER BY score DESC, j.published_at DESC LIMIT 10`),
    db.execute(sql`SELECT count(*)::int AS posts, sum(${n("likes")})::int AS likes, sum(${n("comments")})::int AS comments,
        sum(${n("shares")})::int AS shares, sum(${n("views")})::int AS views, max(j.metrics_at) AS "updatedAt" ${base}`),
  ]);
  return Response.json({ days, daily: daily.rows, byPlatform: byPlatform.rows, top: top.rows, totals: totals.rows[0] });
}

/** Fetch fresh numbers from the platforms now. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const updated = await refreshMetrics(50, true);
  await audit("analytics.refresh", { user: auth, details: { updated } });
  return Response.json({ updated });
}
