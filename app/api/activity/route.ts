import { desc, eq, like, or } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** Recent things that happened to posts (for the dashboard) — no IPs or settings details. */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.auditLogs.id,
      action: schema.auditLogs.action,
      target: schema.auditLogs.target,
      details: schema.auditLogs.details,
      createdAt: schema.auditLogs.createdAt,
      userName: schema.users.name,
      userEmail: schema.auditLogs.userEmail,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.userId, schema.users.id))
    .where(or(like(schema.auditLogs.action, "post.%"), like(schema.auditLogs.action, "inbox.%"), like(schema.auditLogs.action, "account.connected")))
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(15);
  return Response.json({
    items: rows.map((r) => {
      const d = r.details ?? {};
      return {
        id: r.id,
        action: r.action,
        postId: r.action.startsWith("post.") ? r.target : null,
        who: r.userName ?? (r.userEmail === "system" ? "স্বয়ংক্রিয়" : (r.userEmail ?? "—")),
        platform: typeof d.platform === "string" ? d.platform : null,
        account: typeof d.account === "string" ? d.account : null,
        createdAt: r.createdAt.toISOString(),
      };
    }),
  });
}
