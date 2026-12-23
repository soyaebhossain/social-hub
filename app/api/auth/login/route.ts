import { eq, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { clearLoginFailures, createSession, loginLocked, recordLoginFailure } from "@/lib/auth/session";
import { normalizeEmail } from "@/lib/auth/validate";
import { verifyTotp } from "@/lib/auth/totp";
import { decrypt, hashPassword, verifyPassword } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

// Compared against when the email doesn't exist, so timing doesn't reveal which emails are registered.
let dummyHash: Promise<string> | undefined;

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const wrong = Response.json({ error: "ইমেইল বা পাসওয়ার্ড ভুল" }, { status: 401 });
  if (!email || !password) return wrong;

  if (loginLocked(email)) {
    return Response.json({ error: "অনেকবার ভুল হয়েছে — ১৫ মিনিট পর আবার চেষ্টা করুন" }, { status: 429 });
  }

  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const ok = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyPassword(password, await (dummyHash ??= hashPassword("dummy-password"))).then(() => false);

  if (!user || !ok || !user.isActive) {
    recordLoginFailure(email);
    await audit("auth.login_failed", { email, details: user && !user.isActive ? { reason: "inactive" } : undefined });
    if (user && ok && !user.isActive) {
      return Response.json({ error: "আপনার অ্যাকাউন্ট নিষ্ক্রিয় করা হয়েছে — Admin-এর সাথে যোগাযোগ করুন" }, { status: 403 });
    }
    return wrong;
  }

  if (user.totpEnabled && user.totpSecretEnc) {
    const code = typeof body.code === "string" ? body.code : "";
    if (!code) return Response.json({ error: "অথেনটিকেটর অ্যাপের ৬ অঙ্কের কোড দিন", needs2fa: true }, { status: 401 });
    if (!verifyTotp(decrypt(user.totpSecretEnc), code)) {
      recordLoginFailure(email);
      await audit("auth.login_failed", { email, details: { reason: "2fa" } });
      return Response.json({ error: "কোড ভুল বা মেয়াদ শেষ — অ্যাপে এখনকার কোডটা দিন", needs2fa: true }, { status: 401 });
    }
  }

  clearLoginFailures(email);
  await createSession(user.id);
  await db.update(schema.users).set({ lastLoginAt: sql`now()` }).where(eq(schema.users.id, user.id));
  await audit("auth.login", { user });
  return Response.json({ ok: true });
}
