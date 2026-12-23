import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { getPost } from "@/lib/posts";
import { publishPost } from "@/lib/publish";

/** Try failed accounts again. Body: { jobId? } — without it, every failed account. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.retry");
  if (auth instanceof Response) return auth;

  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { jobId?: string };
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });

  // Only failed ones — a successful account is never posted twice.
  const failed = post.targets.filter((t) => t.status === "failed");
  const targets = body.jobId ? failed.filter((t) => t.jobId === body.jobId) : failed;
  if (targets.length === 0) return Response.json({ post });

  await audit("post.retry", { user: auth, target: id, details: { accounts: targets.map((t) => `${t.platform}:${t.accountName}`) } });
  return Response.json({
    post: await publishPost(
      id,
      targets.map((t) => t.jobId),
      auth,
    ),
  });
}
