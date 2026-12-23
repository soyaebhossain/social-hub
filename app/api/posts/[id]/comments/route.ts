import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { notify, postLabel } from "@/lib/notify";
import { addComment, getPost, listComments } from "@/lib/posts";

type Ctx = { params: Promise<{ id: string }> };
const MAX_COMMENT = 2000;

export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });
  return Response.json({ comments: await listComments(id) });
}

export async function POST(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.comment");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { body?: unknown };
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!text) return Response.json({ error: "মন্তব্য খালি" }, { status: 400 });
  if (text.length > MAX_COMMENT) return Response.json({ error: "মন্তব্য অনেক লম্বা" }, { status: 400 });

  await addComment(id, auth.id, text);
  await audit("post.comment", { user: auth, target: id });
  // Everyone already in the conversation, plus the author and the assignee.
  const others = (await listComments(id)).map((c) => c.userId);
  await notify(
    [post.createdById, post.assignedTo, ...others],
    { kind: "post.comment", title: `${auth.name} মন্তব্য করেছেন`, body: `${postLabel(post)}: ${text.slice(0, 120)}`, link: `/posts?open=${id}` },
    auth.id,
  );
  return Response.json({ comments: await listComments(id) });
}
