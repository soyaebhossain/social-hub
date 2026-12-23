import { createHmac } from "crypto";
import { eq, sql } from "drizzle-orm";
import { decrypt } from "./crypto";
import { getDb, schema } from "./db";

export const WEBHOOK_EVENTS = {
  "post.submitted": "পোস্ট অনুমোদনের জন্য পাঠানো হয়েছে",
  "post.approved": "পোস্ট অনুমোদিত",
  "post.rejected": "পোস্ট প্রত্যাখ্যাত",
  "post.published": "কোনো অ্যাকাউন্টে পোস্ট সফল",
  "post.failed": "কোনো অ্যাকাউন্টে পোস্ট ব্যর্থ",
  "inbox.new": "ইনবক্সে নতুন মন্তব্য",
  "post.scheduled": "বারবার-পোস্টের পরের কপি শিডিউল হয়েছে",
} as const;
export type WebhookEvent = keyof typeof WEBHOOK_EVENTS;

export function isWebhookEvent(v: unknown): v is WebhookEvent {
  return typeof v === "string" && v in WEBHOOK_EVENTS;
}

/** HMAC-SHA256 of the raw body with the webhook's secret, so receivers can check it came from here. */
export function sign(secret: string, body: string) {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

/**
 * Send an event to every active webhook that wants it. Runs in the background and never
 * throws — a slow or broken receiver must not hold up publishing.
 */
export function emit(event: WebhookEvent, data: Record<string, unknown>) {
  void (async () => {
    try {
      const db = await getDb();
      const hooks = await db.select().from(schema.webhooks).where(eq(schema.webhooks.active, true));
      await Promise.all(hooks.filter((h) => h.events.includes(event)).map((h) => deliver(h, event, data)));
    } catch (e) {
      console.error("[webhooks] emit failed", e);
    }
  })();
}

export async function deliver(hook: typeof schema.webhooks.$inferSelect, event: string, data: Record<string, unknown>) {
  const db = await getDb();
  const body = JSON.stringify({ event, at: new Date().toISOString(), data });
  let status: number | null = null;
  let error: string | null = null;
  try {
    const res = await fetch(hook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "SocialHub-Webhook/1.0",
        "X-SocialHub-Event": event,
        "X-SocialHub-Signature": sign(decrypt(hook.secretEnc), body),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    status = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  await db
    .update(schema.webhooks)
    .set({ lastStatus: status, lastError: error, lastAt: sql`now()` })
    .where(eq(schema.webhooks.id, hook.id));
  return { status, error };
}
