import { desc } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { encrypt, newToken } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { isWebhookEvent, WEBHOOK_EVENTS } from "@/lib/webhooks";

/** Only https addresses (plain http is allowed for localhost while developing). */
function checkWebhookUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" && !local) return u.toString();
    if (u.protocol === "http:" && local && process.env.NODE_ENV !== "production") return u.toString();
  } catch {}
  return null;
}

export async function GET() {
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db.select().from(schema.webhooks).orderBy(desc(schema.webhooks.createdAt));
  return Response.json({
    events: WEBHOOK_EVENTS,
    webhooks: rows.map((w) => ({
      id: w.id,
      url: w.url,
      events: w.events,
      active: w.active,
      lastStatus: w.lastStatus ?? undefined,
      lastError: w.lastError ?? undefined,
      lastAt: w.lastAt?.toISOString(),
    })),
  });
}

/** Body: { url, events: [...] } → the signing secret is shown once. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { url?: unknown; events?: unknown[] };
  const url = checkWebhookUrl(body.url);
  if (!url) return Response.json({ error: "https:// দিয়ে শুরু হওয়া একটি ঠিকানা দিন" }, { status: 400 });
  const events = [...new Set((body.events ?? []).filter(isWebhookEvent))];
  if (!events.length) return Response.json({ error: "অন্তত একটি ইভেন্ট বেছে নিন" }, { status: 400 });
  const secret = `whsec_${newToken()}`;
  const db = await getDb();
  const [row] = await db
    .insert(schema.webhooks)
    .values({ url, events, secretEnc: encrypt(secret), createdBy: auth.id })
    .returning({ id: schema.webhooks.id });
  await audit("webhook.created", { user: auth, target: row.id, details: { url, events } });
  return Response.json({ id: row.id, secret });
}
