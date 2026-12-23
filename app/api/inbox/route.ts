import { and, desc, eq, isNull, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { syncInbox } from "@/lib/insights";
import { adapters } from "@/lib/platforms";
import { isPlatformId, type InboxItem } from "@/lib/types";

const replier = alias(schema.users, "replier");

/** Comments from every connected account in one list. ?filter=unread|unreplied &platform= */
export async function GET(request: Request) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const q = new URL(request.url).searchParams;
  const where: SQL[] = [];
  if (q.get("filter") === "unread") where.push(isNull(schema.inboxItems.readAt));
  if (q.get("filter") === "unreplied") where.push(isNull(schema.inboxItems.repliedAt));
  if (q.get("filter") === "replied") where.push(isNotNull(schema.inboxItems.repliedAt));
  const platform = q.get("platform");
  if (isPlatformId(platform)) where.push(eq(schema.inboxItems.platform, platform));
  const db = await getDb();
  const rows = await db
    .select({
      i: schema.inboxItems,
      accountName: schema.publishJobs.accountName,
      postId: schema.publishJobs.postId,
      caption: sql<string>`left(coalesce(nullif(${schema.posts.title}, ''), ${schema.posts.caption}), 100)`,
      repliedByName: replier.name,
    })
    .from(schema.inboxItems)
    .leftJoin(schema.publishJobs, eq(schema.inboxItems.jobId, schema.publishJobs.id))
    .leftJoin(schema.posts, eq(schema.publishJobs.postId, schema.posts.id))
    .leftJoin(replier, eq(schema.inboxItems.repliedBy, replier.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.inboxItems.createdAt))
    .limit(200);
  const items: InboxItem[] = rows
    .filter((r) => isPlatformId(r.i.platform))
    .map((r) => ({
      id: r.i.id,
      platform: r.i.platform as InboxItem["platform"],
      accountName: r.accountName ?? undefined,
      postId: r.postId ?? undefined,
      postCaption: r.caption ?? undefined,
      author: r.i.author ?? undefined,
      body: r.i.body,
      url: r.i.url ?? undefined,
      createdAt: r.i.createdAt.toISOString(),
      readAt: r.i.readAt?.toISOString(),
      repliedAt: r.i.repliedAt?.toISOString(),
      repliedByName: r.repliedByName ?? undefined,
      replyText: r.i.replyText ?? undefined,
      canReply: Boolean(adapters[r.i.platform as InboxItem["platform"]].reply),
    }));
  const [{ unread }] = (
    await db.execute<{ unread: number }>(sql`SELECT count(*)::int AS unread FROM inbox_items WHERE read_at IS NULL`)
  ).rows;
  return Response.json({ items, unread });
}

/**
 * Actions. Body: { action: "sync" } | { action: "read", ids?: [...] }
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { action?: string; ids?: unknown[] };
  const db = await getDb();
  if (body.action === "sync") {
    const added = await syncInbox(30, true);
    return Response.json({ added });
  }
  if (body.action === "read") {
    const ids = Array.isArray(body.ids) ? body.ids.filter(isUuid) : [];
    await db
      .update(schema.inboxItems)
      .set({ readAt: sql`now()` })
      .where(and(isNull(schema.inboxItems.readAt), ids.length ? sql`${schema.inboxItems.id} = ANY(${ids}::uuid[])` : undefined));
    return Response.json({ ok: true });
  }
  return Response.json({ error: "অজানা কাজ" }, { status: 400 });
}
