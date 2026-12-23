import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { getPost } from "@/lib/posts";
import { stopRepeating } from "@/lib/repeat";
import { canChange } from "@/lib/workflow";

/** Stop a repeating post: no further copies are scheduled. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });
  if (!canChange(auth, post)) return Response.json({ error: "অনুমতি নেই" }, { status: 403 });
  await stopRepeating(id);
  await audit("post.repeat_stopped", { user: auth, target: id });
  return Response.json({ post: await getPost(id) });
}
