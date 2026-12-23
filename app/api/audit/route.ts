import { desc } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

export async function GET() {
  const auth = await requireUser("audit.view");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const logs = await db
    .select({
      id: schema.auditLogs.id,
      userEmail: schema.auditLogs.userEmail,
      action: schema.auditLogs.action,
      target: schema.auditLogs.target,
      details: schema.auditLogs.details,
      ip: schema.auditLogs.ip,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(300);
  return Response.json({ logs });
}
