import { and, desc, gt, isNull } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** Team members and pending invitations. */
export async function GET() {
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const users = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      isActive: schema.users.isActive,
      createdAt: schema.users.createdAt,
      lastLoginAt: schema.users.lastLoginAt,
    })
    .from(schema.users)
    .orderBy(schema.users.createdAt);
  const invites = await db
    .select({
      id: schema.invitations.id,
      email: schema.invitations.email,
      role: schema.invitations.role,
      expiresAt: schema.invitations.expiresAt,
      createdAt: schema.invitations.createdAt,
    })
    .from(schema.invitations)
    .where(and(isNull(schema.invitations.acceptedAt), gt(schema.invitations.expiresAt, new Date())))
    .orderBy(desc(schema.invitations.createdAt));
  return Response.json({ users, invites, me: auth.id });
}
