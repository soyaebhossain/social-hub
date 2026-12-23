import { apiFetch } from "../http";
import { isImage, isVideo, toBlob } from "../media";
import { facebookLogin } from "./meta";
import { num, type AccountCtx, type PlatformAdapter } from "./types";

const version = () => process.env.FACEBOOK_GRAPH_VERSION || "v23.0";

async function graph<T>(
  ctx: Pick<AccountCtx, "creds">,
  path: string,
  body?: FormData | URLSearchParams,
  host = "graph.facebook.com",
): Promise<T> {
  const token = ctx.creds.accessToken;
  if (body) {
    body.append("access_token", token);
    return (await apiFetch<T>(`https://${host}/${version()}/${path}`, { method: "POST", body })).data;
  }
  const sep = path.includes("?") ? "&" : "?";
  return (await apiFetch<T>(`https://${host}/${version()}/${path}${sep}access_token=${encodeURIComponent(token)}`)).data;
}

export const facebook: PlatformAdapter = {
  id: "facebook",
  name: "Facebook Page",
  limits: { maxChars: 63206, maxImages: 30, video: true },
  connect: "token",
  oauth: facebookLogin,
  guide:
    "সহজ উপায়: .env-এ META_APP_ID ও META_APP_SECRET দিলে \"Facebook দিয়ে লগইন\" বাটন চালু হয় — লগইন করলেই আপনার সব Page যুক্ত হবে।\nঅথবা developers.facebook.com থেকে Page-এর access token নিয়ে হাতে বসান (pages_manage_posts, pages_read_engagement, pages_manage_engagement অনুমতি)।",
  setup: () => ({ ok: true }),
  fields: [
    { key: "pageId", label: "Page ID", placeholder: "যেমন 1234567890" },
    { key: "accessToken", label: "Page access token", secret: true },
  ],

  async verify(creds) {
    const page = await graph<{ id: string; name: string }>({ creds }, `${creds.extra.pageId}?fields=id,name`);
    return { name: page.name, remoteId: page.id };
  },

  envAccount() {
    const pageId = process.env.FACEBOOK_PAGE_ID;
    const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    if (!pageId || !token) return null;
    return { name: `Page ${pageId}`, creds: { accessToken: token, extra: { pageId } } };
  },

  async publish({ text, media }, ctx) {
    const pageId = ctx.creds.extra.pageId;
    if (!pageId) throw new Error("Page ID দেওয়া নেই");
    const warnings: string[] = [];
    const images = media.filter(isImage);
    const videos = media.filter(isVideo);

    // Video post (the Graph API can't mix a video and photos in one post).
    if (videos.length > 0) {
      if (videos.length > 1 || images.length > 0) {
        warnings.push("Facebook-এ একটি পোস্টে শুধু একটা ভিডিও যায় — প্রথম ভিডিওটা পোস্ট হয়েছে, বাকি ফাইল বাদ গেছে");
      }
      const fd = new FormData();
      fd.append("source", toBlob(videos[0]), videos[0].originalName);
      fd.append("description", text);
      const res = await graph<{ id: string }>(ctx, `${pageId}/videos`, fd, "graph-video.facebook.com");
      return { url: `https://www.facebook.com/${pageId}/videos/${res.id}`, warnings, remoteId: res.id };
    }

    if (images.length === 1) {
      const fd = new FormData();
      fd.append("source", toBlob(images[0]), images[0].originalName);
      fd.append("message", text);
      const res = await graph<{ id: string; post_id?: string }>(ctx, `${pageId}/photos`, fd);
      const id = res.post_id ?? res.id;
      return { url: `https://www.facebook.com/${id}`, warnings, remoteId: id };
    }

    const body = new URLSearchParams();
    body.append("message", text);
    if (images.length > 1) {
      const ids: string[] = [];
      for (const img of images) {
        const fd = new FormData();
        fd.append("source", toBlob(img), img.originalName);
        fd.append("published", "false");
        ids.push((await graph<{ id: string }>(ctx, `${pageId}/photos`, fd)).id);
      }
      body.append("attached_media", JSON.stringify(ids.map((id) => ({ media_fbid: id }))));
    }
    if (media.length > images.length) warnings.push("ছবি/ভিডিও ছাড়া অন্য ফাইল Facebook-এ পাঠানো হয়নি");
    const res = await graph<{ id: string }>(ctx, `${pageId}/feed`, body);
    return { url: `https://www.facebook.com/${res.id}`, warnings, remoteId: res.id };
  },

  async comment(postId, text, ctx) {
    await graph(ctx, `${postId}/comments`, new URLSearchParams({ message: text }));
  },

  async metrics(postId, ctx) {
    const d = await graph<{
      likes?: { summary?: { total_count?: number } };
      comments?: { summary?: { total_count?: number } };
      shares?: { count?: number };
    }>(ctx, `${postId}?fields=likes.summary(true).limit(0),comments.summary(true).limit(0),shares`);
    return { likes: num(d.likes?.summary?.total_count), comments: num(d.comments?.summary?.total_count), shares: num(d.shares?.count) };
  },

  async fetchComments(postId, ctx) {
    const d = await graph<{
      data: { id: string; message?: string; from?: { name?: string }; created_time: string; permalink_url?: string }[];
    }>(ctx, `${postId}/comments?fields=id,message,from,created_time,permalink_url&order=reverse_chronological&limit=50`);
    return d.data
      .filter((c) => c.message)
      .map((c) => ({ remoteId: c.id, author: c.from?.name, body: c.message!, createdAt: new Date(c.created_time), url: c.permalink_url }));
  },

  async reply(item, text, ctx) {
    await graph(ctx, `${item.remoteId}/comments`, new URLSearchParams({ message: text }));
  },
};
