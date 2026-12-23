import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { checkPassword, cleanName } from "@/lib/auth/validate";
import { hashPassword, sha256 } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

type Ctx = { params: Promise<{ token: string }> };

async function findInvite(token: string) {
  const db = await getDb();
  const [invite] = await db
    .select()
    .from(schema.invitations)
    .where(
      and(
        eq(schema.invitations.tokenHash, sha256(token)),
        isNull(schema.invitations.acceptedAt),
        gt(schema.invitations.expiresAt, new Date()),
      ),
    );
  return invite;
}

/** Show who the invitation is for. */
export async function GET(_req: Request, ctx: Ctx) {
  const invite = await findInvite((await ctx.params).token);
  if (!invite) return Response.json({ error: "আমন্ত্রণটি বৈধ নয় বা মেয়াদ শেষ" }, { status: 404 });
  return Response.json({ email: invite.email, role: invite.role });
}

/** Accept: create the account with a name and password, then sign in. */
export async function POST(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const invite = await findInvite((await ctx.params).token);
  if (!invite) return Response.json({ error: "আমন্ত্রণটি বৈধ নয় বা মেয়াদ শেষ" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const name = cleanName(body.name);
  const pwError = checkPassword(body.password);
  if (!name) return Response.json({ error: "সঠিক নাম দিন" }, { status: 400 });
  if (pwError) return Response.json({ error: pwError }, { status: 400 });

  const db = await getDb();
  const passwordHash = await hashPassword(body.password as string);
  const user = await db.transaction(async (tx) => {
    // mark used first, so the same link can't create two accounts
    const used = await tx
      .update(schema.invitations)
      .set({ acceptedAt: sql`now()` })
      .where(and(eq(schema.invitations.id, invite.id), isNull(schema.invitations.acceptedAt)))
      .returning({ id: schema.invitations.id });
    if (used.length === 0) return null;
    const [u] = await tx
      .insert(schema.users)
      .values({ name, email: invite.email, passwordHash, role: invite.role })
      .onConflictDoNothing()
      .returning({ id: schema.users.id, email: schema.users.email });
    if (!u) throw new Error("exists");
    return u;
  }).catch(() => null);

  if (!user) return Response.json({ error: "এই আমন্ত্রণ দিয়ে অ্যাকাউন্ট খোলা যায়নি" }, { status: 409 });
  await createSession(user.id);
  await audit("team.join", { user, details: { role: invite.role } });
  return Response.json({ ok: true });
}
