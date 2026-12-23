import { getDb, schema } from "./db";
import type { SessionUser } from "./auth/session";
import { copyLibraryToPost, saveToLibrary, saveUploads } from "./media";
import { notify, notifyWho, postLabel } from "./notify";
import type { ParsedPost } from "./postForm";
import type { MediaFile, Post } from "./types";
import { emit } from "./webhooks";

/** Save new uploads and copies of chosen library files into the post's folder. */
export async function collectMedia(postId: string, p: ParsedPost, user: SessionUser, addToLibrary: boolean): Promise<MediaFile[]> {
  const uploaded = await saveUploads(postId, p.files);
  const fromLibrary = await Promise.all(p.library.map((a) => copyLibraryToPost(postId, a)));
  if (addToLibrary && p.files.length) {
    const db = await getDb();
    for (const f of p.files) {
      const file = await saveToLibrary(Buffer.from(await f.arrayBuffer()), f.name);
      await db.insert(schema.mediaAssets).values({ file, originalName: f.name, mime: f.type, size: f.size, uploadedBy: user.id });
    }
  }
  return [...uploaded, ...fromLibrary];
}

/** Tell the right people what just happened to a post. */
export async function afterSave(post: Post, user: SessionUser, previous?: Post) {
  const link = `/posts?open=${post.id}`;
  const label = postLabel(post);
  if (post.status === "pending_approval" && previous?.status !== "pending_approval") {
    await notifyWho("post.approve", { kind: "post.submitted", title: `${user.name} অনুমোদন চাইছেন`, body: label, link }, user.id);
    emit("post.submitted", { postId: post.id, by: user.name });
  }
  if (post.assignedTo && post.assignedTo !== previous?.assignedTo) {
    await notify([post.assignedTo], { kind: "post.assigned", title: `${user.name} আপনাকে একটি পোস্টের দায়িত্ব দিয়েছেন`, body: label, link: `/compose?id=${post.id}` }, user.id);
  }
}
