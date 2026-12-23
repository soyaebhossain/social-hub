import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { checkPassword } from "@/lib/auth/validate";
import { hashPassword, sha256 } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

const bad = () => Response.json({ error: "লিংকটা আর কাজ করছে না — আবার \"পাসওয়ার্ড ভুলে গেছেন?\" থেকে নতুন লিংক নিন" }, { status: 400 });

async function find(token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.passwordResets.id, userId: schema.passwordResets.userId, email: schema.users.email })
    .from(schema.passwordResets)
    .innerJoin(schema.users, eq(schema.users.id, schema.passwordResets.userId))
    .where(
      and(
        eq(schema.passwordResets.tokenHash, sha256(token)),
        isNull(schema.passwordResets.usedAt),
        gt(schema.passwordResets.expiresAt, new Date()),
        eq(schema.users.isActive, true),
      ),
    );
  return row ?? null;
}

/** Is this link still good? (?token=) — shows whose password is being changed. */
export async function GET(request: Request) {
  const row = await find(new URL(request.url).searchParams.get("token"));
  if (!row) return bad();
  return Response.json({ email: row.email });
}

/** Body: { token, password }. Sets the new password and signs the person out everywhere. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const pwErr = checkPassword(body.password);
  if (pwErr) return Response.json({ error: pwErr }, { status: 400 });
  const row = await find(body.token);
  if (!row) return bad();

  const db = await getDb();
  const hash = await hashPassword(body.password as string);
  const ok = await db.transaction(async (tx) => {
    // mark used first, so the same link can't be used twice at the same moment
    const used = await tx
      .update(schema.passwordResets)
      .set({ usedAt: sql`now()` })
      .where(and(eq(schema.passwordResets.id, row.id), isNull(schema.passwordResets.usedAt)))
      .returning({ id: schema.passwordResets.id });
    if (!used.length) return false;
    await tx.update(schema.users).set({ passwordHash: hash }).where(eq(schema.users.id, row.userId));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, row.userId));
    return true;
  });
  if (!ok) return bad();
  await audit("auth.password_reset", { email: row.email, target: row.userId });
  return Response.json({ ok: true });
}
