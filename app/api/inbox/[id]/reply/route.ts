import { eq, sql } from "drizzle-orm";
import { accountCtx } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { adapters } from "@/lib/platforms";
import { isPlatformId } from "@/lib/types";

/** Reply to a comment on the platform itself. Body: { text } */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("inbox.reply");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { text?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ error: "উত্তর লিখুন" }, { status: 400 });
  if (text.length > 2000) return Response.json({ error: "উত্তর অনেক লম্বা" }, { status: 400 });

  const db = await getDb();
  const [row] = isUuid(id)
    ? await db
        .select({ i: schema.inboxItems, postRemoteId: schema.publishJobs.remoteId })
        .from(schema.inboxItems)
        .leftJoin(schema.publishJobs, eq(schema.inboxItems.jobId, schema.publishJobs.id))
        .where(eq(schema.inboxItems.id, id))
    : [];
  if (!row || !isPlatformId(row.i.platform)) return Response.json({ error: "মন্তব্য পাওয়া যায়নি" }, { status: 404 });
  const adapter = adapters[row.i.platform];
  if (!adapter.reply) return Response.json({ error: `${adapter.name}-এ এখান থেকে উত্তর দেওয়া যায় না` }, { status: 400 });
  const acc = row.i.accountId ? await accountCtx(row.i.accountId) : undefined;
  if (!acc) return Response.json({ error: "অ্যাকাউন্টটি আর যুক্ত নেই" }, { status: 400 });

  try {
    await adapter.reply({ remoteId: row.i.remoteId, meta: row.i.meta, postRemoteId: row.postRemoteId ?? "" }, text, acc);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await audit("inbox.reply", { user: auth, target: id, details: { platform: row.i.platform, error } });
    return Response.json({ error: `উত্তর যায়নি: ${error}` }, { status: 502 });
  }
  await db
    .update(schema.inboxItems)
    .set({ repliedAt: sql`now()`, repliedBy: auth.id, replyText: text, readAt: sql`coalesce(${schema.inboxItems.readAt}, now())` })
    .where(eq(schema.inboxItems.id, id));
  await audit("inbox.reply", { user: auth, target: id, details: { platform: row.i.platform, account: acc.name } });
  return Response.json({ ok: true });
}
