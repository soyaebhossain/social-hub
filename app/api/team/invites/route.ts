import { and, eq, isNull } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { normalizeEmail } from "@/lib/auth/validate";
import { newToken, sha256 } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { ROLES, type Role } from "@/lib/db/schema";
import { appUrl, rejectCrossSite } from "@/lib/http";

const INVITE_DAYS = 7;

/** Invite a member. Returns a one-time link the Admin shares with them. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => ({}))) as { email?: string; role?: string };
  const email = normalizeEmail(body.email);
  const role = body.role as Role;
  if (!email) return Response.json({ error: "সঠিক ইমেইল দিন" }, { status: 400 });
  if (!ROLES.includes(role)) return Response.json({ error: "Role বেছে নিন" }, { status: 400 });

  const db = await getDb();
  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) return Response.json({ error: "এই ইমেইলে আগে থেকেই একজন সদস্য আছেন" }, { status: 409 });

  // A new invite for the same email replaces the old one.
  await db
    .delete(schema.invitations)
    .where(and(eq(schema.invitations.email, email), isNull(schema.invitations.acceptedAt)));

  const token = newToken();
  await db.insert(schema.invitations).values({
    tokenHash: sha256(token),
    email,
    role,
    invitedBy: auth.id,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
  });
  await audit("team.invite", { user: auth, target: email, details: { role } });
  return Response.json({ link: `${appUrl()}/invite/${token}`, expiresInDays: INVITE_DAYS });
}
