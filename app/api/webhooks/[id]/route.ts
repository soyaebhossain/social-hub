import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { deliver, isWebhookEvent } from "@/lib/webhooks";

type Ctx = { params: Promise<{ id: string }> };

async function load(id: string) {
  if (!isUuid(id)) return undefined;
  const db = await getDb();
  const [w] = await db.select().from(schema.webhooks).where(eq(schema.webhooks.id, id));
  return w;
}

/** Body: { active?, events? } or { test: true } to send a test event now. */
export async function PATCH(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const hook = await load(id);
  if (!hook) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { active?: unknown; events?: unknown[]; test?: unknown };
  if (body.test === true) {
    const r = await deliver(hook, "test", { message: "Social Hub থেকে পরীক্ষামূলক ইভেন্ট" });
    return Response.json(r);
  }
  const set: { active?: boolean; events?: string[] } = {};
  if (typeof body.active === "boolean") set.active = body.active;
  if (Array.isArray(body.events)) {
    const events = [...new Set(body.events.filter(isWebhookEvent))];
    if (!events.length) return Response.json({ error: "অন্তত একটি ইভেন্ট বেছে নিন" }, { status: 400 });
    set.events = events;
  }
  if (!Object.keys(set).length) return Response.json({ error: "কিছু বদলানো হয়নি" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.webhooks).set(set).where(eq(schema.webhooks.id, id));
  await audit("webhook.updated", { user: auth, target: id, details: set });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const hook = await load(id);
  if (!hook) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  const db = await getDb();
  await db.delete(schema.webhooks).where(eq(schema.webhooks.id, id));
  await audit("webhook.deleted", { user: auth, target: id, details: { url: hook.url } });
  return Response.json({ ok: true });
}
