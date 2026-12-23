import { eq } from "drizzle-orm";
import { permissionsOf } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { getSettings } from "@/lib/settings";

async function prefs(userId: string) {
  const db = await getDb();
  const [u] = await db
    .select({ totpEnabled: schema.users.totpEnabled, emailAlerts: schema.users.emailAlerts, locale: schema.users.locale })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  return u ?? { totpEnabled: false, emailAlerts: true, locale: "bn" as const };
}

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return Response.json({
    user: { ...user, permissions: permissionsOf(user.role), ...(await prefs(user.id)) },
    settings: await getSettings(),
  });
}

/** Your own preferences. Body: { emailAlerts?: boolean, locale?: "bn" | "en" } */
export async function PATCH(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const set: Partial<typeof schema.users.$inferInsert> = {};
  if (typeof b.emailAlerts === "boolean") set.emailAlerts = b.emailAlerts;
  if (b.locale === "bn" || b.locale === "en") set.locale = b.locale;
  if (!Object.keys(set).length) return Response.json({ error: "কিছু বদলানো হয়নি" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.users).set(set).where(eq(schema.users.id, user.id));
  return Response.json({ ok: true, ...(await prefs(user.id)) });
}
