import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { can, type Permission } from "./auth/permissions";
import { getDb, schema } from "./db";
import type { Notification } from "./types";

export interface NewNotification {
  kind: string;
  title: string;
  body?: string;
  link?: string;
}

/** In-app notification for these users (the one who caused it is left out). Never throws. */
export async function notify(userIds: (string | null | undefined)[], n: NewNotification, except?: string | null) {
  try {
    const ids = [...new Set(userIds.filter((u): u is string => Boolean(u) && u !== except))];
    if (!ids.length) return;
    const db = await getDb();
    await db.insert(schema.notifications).values(
      ids.map((userId) => ({ userId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 500) ?? null, link: n.link ?? null })),
    );
    // e-mail / Slack / Telegram run in the background so a slow channel never delays a request
    void import("./alerts").then((m) => m.sendOutside(ids, n));
  } catch (e) {
    console.error("notify failed", e);
  }
}

/** Notify every active member who has a permission (e.g. everyone who can approve). */
export async function notifyWho(permission: Permission, n: NewNotification, except?: string | null) {
  const db = await getDb();
  const users = await db.select({ id: schema.users.id, role: schema.users.role }).from(schema.users).where(eq(schema.users.isActive, true));
  await notify(
    users.filter((u) => can(u.role, permission)).map((u) => u.id),
    n,
    except,
  );
}

export async function listNotifications(userId: string, limit = 30): Promise<{ items: Notification[]; unread: number }> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.userId, userId))
    .orderBy(desc(schema.notifications.createdAt))
    .limit(limit);
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt)));
  return {
    unread: n,
    items: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body ?? undefined,
      link: r.link ?? undefined,
      readAt: r.readAt?.toISOString(),
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function markRead(userId: string, ids?: string[]) {
  const db = await getDb();
  await db
    .update(schema.notifications)
    .set({ readAt: sql`now()` })
    .where(
      and(
        eq(schema.notifications.userId, userId),
        isNull(schema.notifications.readAt),
        ids?.length ? inArray(schema.notifications.id, ids) : undefined,
      ),
    );
  // keep the table small
  await db.execute(sql`DELETE FROM notifications WHERE created_at < now() - interval '90 days'`);
}

const short = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n)}…` : s);
export const postLabel = (p: { title?: string; caption: string }) => short(p.title || p.caption || "ফাইল-পোস্ট");
