import { count } from "drizzle-orm";
import { connection } from "next/server";
import { audit } from "@/lib/audit";
import { createSession } from "@/lib/auth/session";
import { checkPassword, cleanName, normalizeEmail } from "@/lib/auth/validate";
import { hashPassword } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

async function userCount() {
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(schema.users);
  return n;
}

/** Is this a fresh install that still needs its first Admin? */
export async function GET() {
  await connection(); // always run at request time
  return Response.json({ needsSetup: (await userCount()) === 0 });
}

/** Create the very first Admin. Only works while there are no users at all. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if ((await userCount()) > 0) return Response.json({ error: "সেটআপ আগেই সম্পন্ন হয়েছে" }, { status: 409 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const name = cleanName(body.name);
  const email = normalizeEmail(body.email);
  const pwError = checkPassword(body.password);
  if (!name) return Response.json({ error: "সঠিক নাম দিন" }, { status: 400 });
  if (!email) return Response.json({ error: "সঠিক ইমেইল দিন" }, { status: 400 });
  if (pwError) return Response.json({ error: pwError }, { status: 400 });

  const db = await getDb();
  const [user] = await db
    .insert(schema.users)
    .values({ name, email, passwordHash: await hashPassword(body.password as string), role: "admin" })
    .returning({ id: schema.users.id, email: schema.users.email });
  await createSession(user.id);
  await audit("auth.setup", { user });
  return Response.json({ ok: true });
}
