import { randomUUID } from "crypto";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { POST_STATUSES, type PostStatus } from "@/lib/db/schema";
import { rejectCrossSite } from "@/lib/http";
import { removePostFiles } from "@/lib/media";
import { parsePostForm } from "@/lib/postForm";
import { createPost, findPostByClientKey, getPost, isDue, listPosts, type PostView } from "@/lib/posts";
import { afterSave, collectMedia } from "@/lib/postSave";
import { publishPost } from "@/lib/publish";
import { getSettings } from "@/lib/settings";
import { isPlatformId } from "@/lib/types";
import { DRAFT, statusAfterEdit } from "@/lib/workflow";

function parseDate(v: string | null) {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const VIEWS: PostView[] = ["scheduled", "problems", "published"];

/**
 * List posts. Filters (all optional): q, status, view (scheduled|problems|published),
 * platform, account, brand, tag, assignee, from, to (ISO), limit.
 */
export async function GET(request: Request) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const q = new URL(request.url).searchParams;
  const status = q.get("status") as PostStatus | null;
  const view = q.get("view") as PostView | null;
  const platform = q.get("platform");
  const from = parseDate(q.get("from"));
  const to = parseDate(q.get("to"));
  const uuid = (k: string) => {
    const v = q.get(k);
    return v === "me" && k === "assignee" ? auth.id : isUuid(v) ? v : undefined;
  };
  const posts = await listPosts({
    q: q.get("q")?.trim().slice(0, 100) || undefined,
    status: status && POST_STATUSES.includes(status) ? status : undefined,
    view: view && VIEWS.includes(view) ? view : undefined,
    platform: isPlatformId(platform) ? platform : undefined,
    accountId: uuid("account"),
    brandId: uuid("brand"),
    assignedTo: uuid("assignee"),
    tag: q.get("tag")?.trim().toLowerCase().slice(0, 30) || undefined,
    from,
    to,
    limit: Number(q.get("limit")) || (from || to ? 500 : 50),
  });
  return Response.json({ posts });
}

/** Create a post from the composer (multipart form). action=draft saves without sending. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;

  const form = await request.formData();
  const clientKey = String(form.get("clientKey") ?? "").slice(0, 100) || null;
  // Same composer submit sent twice (double click, network retry)? Return the first one.
  if (clientKey) {
    const existing = await findPostByClientKey(clientKey);
    if (existing) return Response.json({ post: existing, duplicate: true });
  }

  const p = await parsePostForm(form);
  if ("error" in p) return Response.json({ error: p.error }, { status: 400 });

  const { approvalRequired } = await getSettings();
  const workflow = p.action === "draft" ? DRAFT : statusAfterEdit(auth, approvalRequired);

  const id = randomUUID();
  const media = await collectMedia(id, p, auth, form.get("addToLibrary") === "1");
  try {
    await createPost({ ...p, id, media, clientKey, createdBy: auth.id, status: workflow.status });
  } catch (e) {
    await removePostFiles(id, media.map((m) => m.file));
    // lost a race against an identical submit
    const existing = clientKey ? await findPostByClientKey(clientKey) : undefined;
    if (existing) return Response.json({ post: existing, duplicate: true });
    throw e;
  }
  await audit(p.action === "draft" ? "post.draft" : workflow.status === "pending_approval" ? "post.submitted" : "post.created", {
    user: auth,
    target: id,
    details: {
      accounts: p.accounts.map((a) => `${a.platform}:${a.name}`),
      files: media.length,
      scheduledAt: p.scheduledAt?.toISOString(),
      tags: p.tags.length ? p.tags : undefined,
    },
  });

  const post = (await getPost(id))!;
  await afterSave(post, auth);
  // Approved and not scheduled for later: publish right away. Otherwise the worker does it.
  if (isDue(post)) return Response.json({ post: await publishPost(id, undefined, auth) });
  return Response.json({ post });
}
