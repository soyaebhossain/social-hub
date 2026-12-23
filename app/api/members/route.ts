import { asc, eq } from "drizzle-orm";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** Active team members who can work on posts (for "assign to" and filters). Names only. */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.isActive, true))
    .orderBy(asc(schema.users.name));
  return Response.json({ members: rows.filter((u) => can(u.role, "post.create")) });
}
