import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { listAccounts } from "./accounts";
import { audit } from "./audit";
import { getDb, schema } from "./db";
import { mediaPath } from "./media";
import { createPost, getPost } from "./posts";
import { nextRun } from "./time";
import { emit } from "./webhooks";

export { nextRun };

/**
 * For every repeating post whose run is over (nothing pending or waiting for a retry),
 * schedule a fresh copy for the next run. Each post is copied once (repeated_at is set
 * atomically first), so two workers never make two copies.
 */
export async function scheduleRepeats(): Promise<number> {
  const db = await getDb();
  const due = await db.execute<{ id: string }>(sql`
    SELECT p.id FROM posts p
    WHERE p.repeat_days IS NOT NULL AND p.repeated_at IS NULL
      AND p.status = 'approved' AND p.scheduled_at IS NOT NULL AND p.scheduled_at <= now()
      AND EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = p.id)
      AND NOT EXISTS (
        SELECT 1 FROM publish_jobs j WHERE j.post_id = p.id
          AND (j.status IN ('pending','publishing') OR (j.status = 'failed' AND j.next_attempt_at IS NOT NULL))
      )
    LIMIT 50`);
  let made = 0;
  for (const { id } of due.rows) {
    const claimed = await db
      .update(schema.posts)
      .set({ repeatedAt: sql`now()` })
      .where(and(eq(schema.posts.id, id), isNull(schema.posts.repeatedAt)))
      .returning({ id: schema.posts.id });
    if (!claimed.length) continue;
    try {
      if (await copyForNextRun(id)) made++;
    } catch (e) {
      console.error("[repeat] copy failed", id, e);
    }
  }
  return made;
}

async function copyForNextRun(id: string): Promise<boolean> {
  const post = await getPost(id);
  if (!post?.repeatDays || !post.scheduledAt) return false;
  const live = new Set((await listAccounts()).map((a) => a.id));
  const accounts = post.targets
    .filter((t) => t.accountId && live.has(t.accountId))
    .map((t) => ({ id: t.accountId!, platform: t.platform, name: t.accountName }));
  if (!accounts.length) return false; // every account was removed — stop repeating

  const newId = randomUUID();
  // copy the files, so deleting one run never breaks the next
  for (const m of post.media) {
    const from = mediaPath(id, m.file);
    const to = mediaPath(newId, m.file);
    if (!from || !to) continue;
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(to), { recursive: true });
    await fs.copyFile(/*turbopackIgnore: true*/ from, to);
  }

  const db = await getDb();
  const [row] = await db.select({ createdBy: schema.posts.createdBy }).from(schema.posts).where(eq(schema.posts.id, id));
  const at = nextRun(new Date(post.scheduledAt), post.repeatDays);
  await createPost({
    id: newId,
    title: post.title,
    caption: post.caption,
    overrides: post.overrides,
    accounts,
    scheduledAt: at,
    brandId: post.brandId ?? null,
    assignedTo: post.assignedTo ?? null,
    tags: post.tags,
    firstComment: post.firstComment,
    repeatDays: post.repeatDays,
    media: post.media,
    clientKey: null,
    createdBy: row?.createdBy ?? post.createdById ?? "",
    status: "approved",
  });
  await db.update(schema.posts).set({ repeatOf: id }).where(eq(schema.posts.id, newId));
  await audit("post.repeat_scheduled", { email: "system", target: newId, details: { from: id, at: at.toISOString() } });
  emit("post.scheduled", { postId: newId, scheduledAt: at.toISOString(), repeatOf: id });
  return true;
}

/** Stop a series: the post (and any copy waiting to go out) won't repeat again. */
export async function stopRepeating(postId: string) {
  const db = await getDb();
  const ids = [postId];
  // walk forward through the copies that were made from it
  for (let i = 0; i < 1000; i++) {
    const next = await db.select({ id: schema.posts.id }).from(schema.posts).where(eq(schema.posts.repeatOf, ids[ids.length - 1]));
    if (!next.length) break;
    ids.push(next[0].id);
  }
  await db.update(schema.posts).set({ repeatDays: null }).where(inArray(schema.posts.id, ids));
}
