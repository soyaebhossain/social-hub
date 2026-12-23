import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { getPost } from "@/lib/posts";
import { canChange, changeable, updateIfNotStarted } from "@/lib/workflow";

/** Cancel a post that hasn't gone out yet (scheduled, waiting for approval, or rejected). */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;

  const { id } = await ctx.params;
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });
  if (!canChange(auth, post)) return Response.json({ error: "এই পোস্ট বাতিলের অনুমতি আপনার নেই" }, { status: 403 });
  if (!changeable(post) || !(await updateIfNotStarted(id, { status: "cancelled" }))) {
    return Response.json({ error: "পোস্ট পাঠানো শুরু হয়ে গেছে বা আগেই বাতিল" }, { status: 409 });
  }
  await audit("post.cancelled", { user: auth, target: id });
  return Response.json({ post: await getPost(id) });
}
