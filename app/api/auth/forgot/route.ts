import { and, count, eq, gt } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { normalizeEmail } from "@/lib/auth/validate";
import { newToken, sha256 } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { appUrl, rejectCrossSite } from "@/lib/http";
import { mailReady, sendMail } from "@/lib/mail";

/**
 * Send a password-reset link (valid 1 hour, once). The answer is the same whether or
 * not the address is registered, so it can't be used to find out who has an account.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!mailReady()) {
    return Response.json({ error: "এই সার্ভারে ই-মেইল চালু নেই — Admin-এর কাছে নতুন আমন্ত্রণ লিংক চান" }, { status: 503 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const email = normalizeEmail(body.email);
  const done = Response.json({ ok: true });
  if (!email) return done;

  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!user || !user.isActive) return done;

  // at most 3 links per hour per person
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.userId, user.id), gt(schema.passwordResets.createdAt, new Date(Date.now() - 3_600_000))));
  if (n >= 3) return done;

  const token = newToken();
  await db.insert(schema.passwordResets).values({ userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3_600_000) });
  try {
    await sendMail(
      user.email,
      "Social Hub — পাসওয়ার্ড বদলান",
      `হ্যালো ${user.name},\n\nআপনার Social Hub পাসওয়ার্ড বদলানোর অনুরোধ এসেছে। নিচের বাটনে চাপ দিয়ে নতুন পাসওয়ার্ড দিন। লিংকটা ১ ঘণ্টা কাজ করবে, একবারই।\n\nআপনি অনুরোধ না করে থাকলে এই মেইলটা উপেক্ষা করুন — আপনার পাসওয়ার্ড বদলাবে না।`,
      { label: "নতুন পাসওয়ার্ড দিন", url: `${appUrl()}/reset/${token}` },
    );
  } catch (e) {
    console.error("[forgot] mail failed", e);
  }
  await audit("auth.password_reset_requested", { user });
  return done;
}
