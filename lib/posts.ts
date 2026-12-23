import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "./db";
import type { PostStatus } from "./db/schema";
import { isPlatformId, PLATFORM_IDS, type MediaFile, type PlatformId, type Post, type PostComment, type Target } from "./types";

const approver = alias(schema.users, "approver");
const assignee = alias(schema.users, "assignee");

// The query builder is "thenable", so it must not be returned from an async function.
function selectPosts(db: Awaited<ReturnType<typeof getDb>>) {
  return db
    .select({
      id: schema.posts.id,
      title: schema.posts.title,
      caption: schema.posts.caption,
      overrides: schema.posts.overrides,
      createdBy: schema.posts.createdBy,
      createdAt: schema.posts.createdAt,
      status: schema.posts.status,
      scheduledAt: schema.posts.scheduledAt,
      approvedAt: schema.posts.approvedAt,
      reviewNote: schema.posts.reviewNote,
      brandId: schema.posts.brandId,
      assignedTo: schema.posts.assignedTo,
      tags: schema.posts.tags,
      firstComment: schema.posts.firstComment,
      repeatDays: schema.posts.repeatDays,
      repeatOf: schema.posts.repeatOf,
      createdByName: schema.users.name,
      approvedByName: approver.name,
      assignedToName: assignee.name,
    })
    .from(schema.posts)
    .leftJoin(schema.users, eq(schema.posts.createdBy, schema.users.id))
    .leftJoin(approver, eq(schema.posts.approvedBy, approver.id))
    .leftJoin(assignee, eq(schema.posts.assignedTo, assignee.id));
}

type PostRow = Awaited<ReturnType<ReturnType<typeof selectPosts>["execute"]>>[number];
type JobRow = typeof schema.publishJobs.$inferSelect;

export function toTarget(j: JobRow): Target | null {
  if (!isPlatformId(j.platform)) return null;
  return {
    jobId: j.id,
    platform: j.platform,
    accountId: j.accountId ?? undefined,
    accountName: j.accountName ?? j.platform,
    status: j.status === "publishing" ? "pending" : j.status,
    url: j.url ?? undefined,
    error: j.error ?? undefined,
    warnings: j.warnings ?? undefined,
    at: j.updatedAt.toISOString(),
    attempts: j.attempts,
    nextAttemptAt: j.nextAttemptAt?.toISOString(),
    publishedAt: j.publishedAt?.toISOString(),
    metrics: j.metrics ?? undefined,
  };
}

const order = (p: PlatformId) => PLATFORM_IDS.indexOf(p);

/** Turn rows from posts / post_media / publish_jobs / comments into the Post shape the UI uses. */
async function hydrate(rows: PostRow[]): Promise<Post[]> {
  if (rows.length === 0) return [];
  const db = await getDb();
  const ids = rows.map((r) => r.id);
  const media = await db.select().from(schema.postMedia).where(inArray(schema.postMedia.postId, ids)).orderBy(asc(schema.postMedia.sortOrder));
  const jobs = await db.select().from(schema.publishJobs).where(inArray(schema.publishJobs.postId, ids));
  const comments = await db
    .select({ postId: schema.postComments.postId, n: count() })
    .from(schema.postComments)
    .where(inArray(schema.postComments.postId, ids))
    .groupBy(schema.postComments.postId);

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    caption: r.caption,
    overrides: r.overrides as Post["overrides"],
    media: media.filter((m) => m.postId === r.id).map((m) => ({ file: m.file, originalName: m.originalName, mime: m.mime, size: m.size })),
    targets: jobs
      .filter((j) => j.postId === r.id)
      .map(toTarget)
      .filter((t): t is Target => t !== null)
      .sort((a, b) => order(a.platform) - order(b.platform) || a.accountName.localeCompare(b.accountName)),
    createdAt: r.createdAt.toISOString(),
    createdBy: r.createdByName ?? undefined,
    createdById: r.createdBy ?? undefined,
    status: r.status,
    scheduledAt: r.scheduledAt?.toISOString(),
    approvedBy: r.approvedByName ?? undefined,
    approvedAt: r.approvedAt?.toISOString(),
    reviewNote: r.reviewNote ?? undefined,
    commentCount: comments.find((c) => c.postId === r.id)?.n ?? 0,
    brandId: r.brandId ?? undefined,
    assignedTo: r.assignedTo ?? undefined,
    assignedToName: r.assignedToName ?? undefined,
    tags: r.tags ?? [],
    firstComment: r.firstComment,
    repeatDays: r.repeatDays ?? undefined,
    repeatOf: r.repeatOf ?? undefined,
  }));
}

/** When a post shows up in the calendar: its scheduled time, otherwise when it was written. */
const postTime = sql`coalesce(${schema.posts.scheduledAt}, ${schema.posts.createdAt})`;

const NOT_STARTED = sql`NOT EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id} AND (j.status <> 'pending' OR j.attempts > 0))`;

export type PostView = "scheduled" | "problems" | "published";

export interface PostQuery {
  limit?: number;
  status?: PostStatus;
  view?: PostView;
  from?: Date;
  to?: Date;
  q?: string;
  platform?: PlatformId;
  accountId?: string;
  brandId?: string;
  tag?: string;
  assignedTo?: string;
}

export async function listPosts(opts: PostQuery = {}): Promise<Post[]> {
  const where: SQL[] = [];
  if (opts.status) where.push(eq(schema.posts.status, opts.status));
  if (opts.from) where.push(gte(postTime, opts.from));
  if (opts.to) where.push(lt(postTime, opts.to));
  if (opts.q) {
    const like = `%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(schema.posts.caption, like), ilike(schema.posts.title, like), sql`${like} ILIKE ANY(${schema.posts.tags})`)!);
  }
  if (opts.brandId) where.push(eq(schema.posts.brandId, opts.brandId));
  if (opts.assignedTo) where.push(eq(schema.posts.assignedTo, opts.assignedTo));
  if (opts.tag) where.push(sql`${opts.tag} = ANY(${schema.posts.tags})`);
  if (opts.platform) where.push(sql`EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id} AND j.platform = ${opts.platform})`);
  if (opts.accountId) where.push(sql`EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id} AND j.account_id = ${opts.accountId})`);
  if (opts.view === "scheduled") {
    where.push(eq(schema.posts.status, "approved"), sql`${schema.posts.scheduledAt} > now()`, NOT_STARTED);
  } else if (opts.view === "problems") {
    where.push(
      or(
        eq(schema.posts.status, "rejected"),
        sql`EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id} AND j.status = 'failed')`,
      )!,
    );
  } else if (opts.view === "published") {
    where.push(sql`EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id} AND j.status = 'success')`);
  }
  const rows = await selectPosts(await getDb())
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(postTime))
    .limit(Math.min(opts.limit ?? 50, 500));
  return hydrate(rows);
}

export async function getPost(id: string): Promise<Post | undefined> {
  const rows = await selectPosts(await getDb()).where(eq(schema.posts.id, id));
  return (await hydrate(rows))[0];
}

export async function findPostByClientKey(clientKey: string): Promise<Post | undefined> {
  const rows = await selectPosts(await getDb()).where(eq(schema.posts.clientKey, clientKey));
  return (await hydrate(rows))[0];
}

export interface TargetAccount {
  id: string;
  platform: PlatformId;
  name: string;
}

export interface PostContent {
  title: string;
  caption: string;
  overrides: Partial<Record<PlatformId, string>>;
  accounts: TargetAccount[];
  scheduledAt: Date | null;
  brandId: string | null;
  assignedTo: string | null;
  tags: string[];
  firstComment: string;
  /** go out again every N days; null = once */
  repeatDays: number | null;
}

const jobRows = (postId: string, accounts: TargetAccount[]) =>
  accounts.map((a) => ({ postId, platform: a.platform, accountId: a.id, accountName: a.name }));

/** Create the post, its media and one pending job per account — all or nothing. */
export async function createPost(
  input: PostContent & { id: string; media: MediaFile[]; clientKey: string | null; createdBy: string; status: PostStatus },
) {
  const db = await getDb();
  const approved = input.status === "approved";
  await db.transaction(async (tx) => {
    await tx.insert(schema.posts).values({
      id: input.id,
      title: input.title,
      caption: input.caption,
      overrides: input.overrides as Record<string, string>,
      clientKey: input.clientKey,
      createdBy: input.createdBy,
      status: input.status,
      scheduledAt: input.scheduledAt,
      approvedBy: approved ? input.createdBy : null,
      approvedAt: approved ? new Date() : null,
      brandId: input.brandId,
      assignedTo: input.assignedTo,
      tags: input.tags,
      firstComment: input.firstComment,
      repeatDays: input.repeatDays,
    });
    if (input.media.length) {
      await tx.insert(schema.postMedia).values(input.media.map((m, i) => ({ postId: input.id, ...m, sortOrder: i })));
    }
    if (input.accounts.length) await tx.insert(schema.publishJobs).values(jobRows(input.id, input.accounts));
  });
}

/**
 * Replace everything about a post that hasn't gone out yet (used when a draft or a
 * waiting post is opened again in the composer). Returns false if publishing started.
 */
export async function replacePostContent(
  postId: string,
  input: PostContent & { media: MediaFile[]; workflow: Partial<typeof schema.posts.$inferInsert> },
): Promise<boolean> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(schema.posts)
      .set({
        title: input.title,
        caption: input.caption,
        overrides: input.overrides as Record<string, string>,
        scheduledAt: input.scheduledAt,
        brandId: input.brandId,
        assignedTo: input.assignedTo,
        tags: input.tags,
        firstComment: input.firstComment,
        repeatDays: input.repeatDays,
        updatedAt: sql`now()`,
        ...input.workflow,
      })
      .where(and(eq(schema.posts.id, postId), sql`${schema.posts.status} <> 'cancelled'`, NOT_STARTED))
      .returning({ id: schema.posts.id });
    if (!updated.length) return false;
    await tx.delete(schema.postMedia).where(eq(schema.postMedia.postId, postId));
    if (input.media.length) await tx.insert(schema.postMedia).values(input.media.map((m, i) => ({ postId, ...m, sortOrder: i })));
    await tx.delete(schema.publishJobs).where(eq(schema.publishJobs.postId, postId));
    if (input.accounts.length) await tx.insert(schema.publishJobs).values(jobRows(postId, input.accounts));
    return true;
  });
}

/** True while nothing has been sent anywhere yet — the post can still be edited or cancelled. */
export function notStarted(post: Post) {
  return post.targets.every((t) => t.status === "pending" && !t.attempts);
}

/** Is the post due now (approved, and its time has come or it has no time)? */
export function isDue(post: Pick<Post, "status" | "scheduledAt">) {
  return post.status === "approved" && (!post.scheduledAt || new Date(post.scheduledAt) <= new Date());
}

export async function mediaOf(postId: string, file: string) {
  const db = await getDb();
  const rows = await db.select().from(schema.postMedia).where(eq(schema.postMedia.postId, postId));
  return rows.find((m) => m.file === file);
}

export async function listComments(postId: string): Promise<PostComment[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.postComments.id,
      body: schema.postComments.body,
      createdAt: schema.postComments.createdAt,
      userId: schema.postComments.userId,
      userName: schema.users.name,
    })
    .from(schema.postComments)
    .leftJoin(schema.users, eq(schema.postComments.userId, schema.users.id))
    .where(eq(schema.postComments.postId, postId))
    .orderBy(asc(schema.postComments.createdAt));
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    userId: r.userId ?? undefined,
    userName: r.userName ?? undefined,
  }));
}

export async function addComment(postId: string, userId: string, body: string) {
  const db = await getDb();
  await db.insert(schema.postComments).values({ postId, userId, body });
}

/** Tags used so far, most used first (for suggestions and filters). */
export async function allTags(): Promise<string[]> {
  const db = await getDb();
  const r = await db.execute<{ tag: string }>(sql`SELECT tag FROM (SELECT unnest(tags) AS tag FROM posts) t GROUP BY tag ORDER BY count(*) DESC LIMIT 100`);
  return r.rows.map((x) => x.tag);
}
