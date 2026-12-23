import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { removePostFiles } from "@/lib/media";
import { parsePostForm } from "@/lib/postForm";
import { getPost, isDue, replacePostContent } from "@/lib/posts";
import { afterSave, collectMedia } from "@/lib/postSave";
import { publishPost } from "@/lib/publish";
import { parseScheduledAt } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";
import { canChange, changeable, DRAFT, statusAfterEdit, updateIfNotStarted } from "@/lib/workflow";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 });
  return Response.json({ post });
}

async function loadChangeable(id: string, auth: Exclude<Awaited<ReturnType<typeof requireUser>>, Response>) {
  const post = isUuid(id) ? await getPost(id) : undefined;
  if (!post) return { error: Response.json({ error: "পোস্ট পাওয়া যায়নি" }, { status: 404 }) };
  if (!canChange(auth, post)) return { error: Response.json({ error: "এই পোস্ট বদলানোর অনুমতি আপনার নেই" }, { status: 403 }) };
  if (!changeable(post)) {
    return { error: Response.json({ error: "পোস্ট পাঠানো শুরু হয়ে গেছে বা বাতিল — আর বদলানো যাবে না" }, { status: 409 }) };
  }
  return { post };
}

/**
 * Quick edit of the text or the publish time (e.g. dragging in the calendar).
 * Body: { caption?, title?, scheduledAt? (ISO, or "" / null = as soon as possible) }
 */
export async function PATCH(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const r = await loadChangeable(id, auth);
  if (r.error) return r.error;
  const post = r.post;

  const body = (await request.json().catch(() => ({}))) as { caption?: unknown; title?: unknown; scheduledAt?: unknown };
  const set: { caption?: string; title?: string; scheduledAt?: Date | null } = {};
  if (typeof body.caption === "string") set.caption = body.caption;
  if (typeof body.title === "string") set.title = body.title.trim();
  if ("scheduledAt" in body) {
    const s = parseScheduledAt(body.scheduledAt);
    if ("error" in s) return Response.json({ error: s.error }, { status: 400 });
    set.scheduledAt = s.at;
  }
  if (Object.keys(set).length === 0) return Response.json({ error: "কিছু বদলানো হয়নি" }, { status: 400 });
  const nextCaption = set.caption ?? post.caption;
  if (post.status !== "draft" && !nextCaption.trim() && post.media.length === 0) {
    return Response.json({ error: "ক্যাপশন খালি রাখা যাবে না" }, { status: 400 });
  }

  const { approvalRequired } = await getSettings();
  const textChanged = set.caption !== undefined && set.caption !== post.caption;
  // Changing only the time keeps the post's state; changing the words needs a new review.
  const workflow =
    post.status !== "draft" && (textChanged || set.title !== undefined || post.status !== "approved")
      ? statusAfterEdit(auth, approvalRequired)
      : {};
  const ok = await updateIfNotStarted(id, { ...set, ...workflow });
  if (!ok) return Response.json({ error: "পোস্ট পাঠানো শুরু হয়ে গেছে — আর বদলানো যাবে না" }, { status: 409 });

  await audit("post.edited", {
    user: auth,
    target: id,
    details: {
      fields: Object.keys(set),
      scheduledAt: set.scheduledAt === undefined ? undefined : (set.scheduledAt?.toISOString() ?? "asap"),
      status: "status" in workflow ? workflow.status : undefined,
    },
  });

  const updated = (await getPost(id))!;
  await afterSave(updated, auth, post);
  if (isDue(updated)) return Response.json({ post: await publishPost(id, undefined, auth) });
  return Response.json({ post: updated });
}

/**
 * Full edit from the composer (multipart, same fields as creating) of a draft or a
 * post that hasn't gone out yet. keepMedia = files of the post to keep.
 */
export async function PUT(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const r = await loadChangeable(id, auth);
  if (r.error) return r.error;
  const post = r.post;

  const form = await request.formData();
  const p = await parsePostForm(form);
  if ("error" in p) return Response.json({ error: p.error }, { status: 400 });

  const kept = post.media.filter((m) => p.keepMedia.includes(m.file));
  const removed = post.media.filter((m) => !p.keepMedia.includes(m.file));
  const added = await collectMedia(id, p, auth, form.get("addToLibrary") === "1");
  const { approvalRequired } = await getSettings();
  const workflow = p.action === "draft" ? DRAFT : statusAfterEdit(auth, approvalRequired);

  const ok = await replacePostContent(id, { ...p, media: [...kept, ...added], workflow });
  if (!ok) {
    await removePostFiles(id, added.map((m) => m.file));
    return Response.json({ error: "পোস্ট পাঠানো শুরু হয়ে গেছে — আর বদলানো যাবে না" }, { status: 409 });
  }
  await removePostFiles(id, removed.map((m) => m.file));
  await audit(p.action === "draft" ? "post.draft" : "post.edited", {
    user: auth,
    target: id,
    details: { accounts: p.accounts.map((a) => `${a.platform}:${a.name}`), files: kept.length + added.length, status: workflow.status },
  });

  const updated = (await getPost(id))!;
  await afterSave(updated, auth, post);
  if (isDue(updated)) return Response.json({ post: await publishPost(id, undefined, auth) });
  return Response.json({ post: updated });
}
