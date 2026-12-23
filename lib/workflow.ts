import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { can } from "./auth/permissions";
import type { SessionUser } from "./auth/session";
import { getDb, schema } from "./db";
import type { PostStatus } from "./db/schema";
import { notStarted } from "./posts";
import type { Post } from "./types";

/** Can this user change or cancel this post (their own, or anyone's for Manager/Admin)? */
export function canChange(user: SessionUser, post: Post) {
  if (can(user.role, "post.manage_all")) return true;
  return can(user.role, "post.create") && (post.createdById === user.id || post.assignedTo === user.id);
}

/** Edit/cancel is only possible before anything was sent to any account. */
export function changeable(post: Post) {
  return post.status !== "cancelled" && notStarted(post);
}

/**
 * Update a post only if nothing has been published for it yet — checked in the same
 * statement, so the worker can't start publishing between our check and the update.
 */
export async function updateIfNotStarted(postId: string, set: Partial<typeof schema.posts.$inferInsert>, extra?: SQL) {
  const db = await getDb();
  const rows = await db
    .update(schema.posts)
    .set({ ...set, updatedAt: sql`now()` })
    .where(
      and(
        eq(schema.posts.id, postId),
        ne(schema.posts.status, "cancelled"),
        sql`NOT EXISTS (SELECT 1 FROM publish_jobs j WHERE j.post_id = ${schema.posts.id}
              AND (j.status <> 'pending' OR j.attempts > 0))`,
        extra,
      ),
    )
    .returning({ id: schema.posts.id });
  return rows.length > 0;
}

/** Status after submitting: needs approval unless the user may approve, or approval is off. */
export function statusAfterEdit(
  user: SessionUser,
  approvalRequired: boolean,
): { status: PostStatus; approvedBy: string | null; approvedAt: Date | null; reviewNote: null } {
  const approved = !approvalRequired || can(user.role, "post.approve");
  return {
    status: approved ? "approved" : "pending_approval",
    approvedBy: approved ? user.id : null,
    approvedAt: approved ? new Date() : null,
    reviewNote: null,
  };
}

export const DRAFT = { status: "draft" as PostStatus, approvedBy: null, approvedAt: null, reviewNote: null };
