import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { notify, postLabel } from "@/lib/notify";
import { emit } from "@/lib/webhooks";
import { getPost, isDue } from "@/lib/posts";
import { publishPost } from "@/lib/publish";
import { updateIfNotStarted } from "@/lib/workflow";

/** Approve or reject a post waiting for approval. Body: { decision: "approve" | "reject", note? } */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.approve");
  if (auth instanceof Response) return auth;

  const { id } = await ctx.params;
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { decision?: string; note?: unknown };
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  if (body.decision !== "approve" && body.decision !== "reject") {
    return Response.json({ error: "approve অথবা reject দিন" }, { status: 400 });
  }
  if (body.decision === "reject" && !note) {
    return Response.json({ error: "কেন প্রত্যাখ্যান করছেন, সংক্ষেপে লিখুন" }, { status: 400 });
  }

  const approve = body.decision === "approve";
  // Only a post that is still waiting can be decided — two reviewers can't both act on it.
  const ok = await updateIfNotStarted(
    id,
    approve
      ? { status: "approved", approvedBy: auth.id, approvedAt: new Date(), reviewNote: note || null }
      : { status: "rejected", approvedBy: null, approvedAt: null, reviewNote: note },
    eq(schema.posts.status, "pending_approval"),
  );
  if (!ok) return Response.json({ error: "পোস্টটি এখন আর অনুমোদনের অপেক্ষায় নেই" }, { status: 409 });

  await audit(approve ? "post.approved" : "post.rejected", { user: auth, target: id, details: note ? { note } : undefined });
  await notify(
    [post.createdById, post.assignedTo],
    {
      kind: approve ? "post.approved" : "post.rejected",
      title: approve ? `${auth.name} পোস্ট অনুমোদন করেছেন` : `${auth.name} পোস্ট ফেরত পাঠিয়েছেন`,
      body: note ? `${postLabel(post)} — ${note}` : postLabel(post),
      link: approve ? `/posts?open=${id}` : `/compose?id=${id}`,
    },
    auth.id,
  );
  emit(approve ? "post.approved" : "post.rejected", { postId: id, by: auth.name, note: note || null });

  const updated = (await getPost(id))!;
  if (isDue(updated)) return Response.json({ post: await publishPost(id, undefined, auth) });
  return Response.json({ post: updated });
}
