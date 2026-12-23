import { sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";

/** Numbers for the dashboard cards. */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const r = await db.execute<Record<string, number>>(sql`
    SELECT
      (SELECT count(*)::int FROM posts WHERE status <> 'cancelled') AS total,
      (SELECT count(*)::int FROM posts WHERE status = 'draft') AS drafts,
      (SELECT count(*)::int FROM posts WHERE status = 'pending_approval') AS pending,
      (SELECT count(*)::int FROM posts p WHERE p.status = 'approved' AND p.scheduled_at > now()
         AND NOT EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = p.id AND j.status <> 'pending')) AS scheduled,
      (SELECT count(DISTINCT post_id)::int FROM publish_jobs WHERE status = 'success') AS published,
      (SELECT count(*)::int FROM publish_jobs WHERE status = 'success' AND published_at > now() - interval '7 days') AS published7,
      (SELECT count(DISTINCT post_id)::int FROM publish_jobs WHERE status = 'failed' AND next_attempt_at IS NULL) AS failed,
      (SELECT count(*)::int FROM posts WHERE assigned_to = ${auth.id} AND status IN ('draft', 'rejected', 'pending_approval')) AS mine,
      (SELECT count(*)::int FROM inbox_items WHERE read_at IS NULL) AS unread_inbox,
      (SELECT count(*)::int FROM social_accounts) AS accounts`);
  return Response.json({ stats: r.rows[0] });
}
