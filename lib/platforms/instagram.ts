import { apiFetch } from "../http";
import { isImage, isVideo, publicMediaUrl } from "../media";
import { instagramLogin } from "./meta";
import { num, PermanentError, type AccountCtx, type Creds, type PlatformAdapter } from "./types";

const version = () => process.env.FACEBOOK_GRAPH_VERSION || "v23.0";

/** Tokens from "Instagram Login" start with IG and use graph.instagram.com; Facebook Login tokens use graph.facebook.com. */
const host = (c: Creds) => (c.accessToken.startsWith("IG") ? "graph.instagram.com" : "graph.facebook.com");

async function ig<T>(creds: Creds, path: string, params?: Record<string, string>): Promise<T> {
  const base = `https://${host(creds)}/${version()}/${path}`;
  if (params) {
    return (await apiFetch<T>(base, { method: "POST", body: new URLSearchParams({ ...params, access_token: creds.accessToken }) })).data;
  }
  const sep = path.includes("?") ? "&" : "?";
  return (await apiFetch<T>(`${base}${sep}access_token=${encodeURIComponent(creds.accessToken)}`)).data;
}

/** Containers are processed asynchronously — wait until Instagram has fetched and checked the file. */
async function waitReady(creds: Creds, id: string) {
  for (let i = 0; i < 60; i++) {
    const s = await ig<{ status_code?: string; status?: string }>(creds, `${id}?fields=status_code,status`);
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
      throw new Error(`Instagram ফাইলটি নিতে পারেনি: ${s.status ?? s.status_code}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Instagram-এ ফাইল প্রসেস হতে অনেক সময় লাগছে");
}

export const instagram: PlatformAdapter = {
  id: "instagram",
  name: "Instagram",
  limits: { maxChars: 2200, maxImages: 10, video: true, requires: "media" },
  connect: "token",
  oauth: instagramLogin,
  guide:
    "সহজ উপায়: .env-এ META_APP_ID ও META_APP_SECRET দিলে \"Facebook দিয়ে লগইন\" বাটনে Page-এর সাথে যুক্ত সব Instagram যুক্ত হবে।\nঅথবা হাতে: Instagram Business/Creator অ্যাকাউন্ট লাগবে। Meta অ্যাপ থেকে instagram_content_publish অনুমতিসহ টোকেন আর Instagram user ID নিন। ছবি পাঠাতে PUBLIC_BASE_URL লাগবে।",
  setup: () => ({
    ok: true,
    note: process.env.PUBLIC_BASE_URL ? undefined : "Instagram ছবি/ভিডিও লিংক থেকে নেয় — PUBLIC_BASE_URL সেট না করলে পোস্ট যাবে না",
  }),
  fields: [
    { key: "igUserId", label: "Instagram user ID", placeholder: "যেমন 17841400000000000" },
    { key: "accessToken", label: "Access token", secret: true },
  ],

  async verify(creds) {
    const me = await ig<{ id: string; username: string }>(creds, `${creds.extra.igUserId}?fields=id,username`);
    return { name: `@${me.username}`, remoteId: me.id };
  },

  envAccount() {
    const id = process.env.INSTAGRAM_USER_ID;
    const token = process.env.INSTAGRAM_ACCESS_TOKEN;
    return id && token ? { name: `Instagram ${id}`, creds: { accessToken: token, extra: { igUserId: id } } } : null;
  },

  async publish({ text, media, postId }, ctx: AccountCtx) {
    const c = ctx.creds;
    const user = c.extra.igUserId;
    if (!user) throw new PermanentError("Instagram user ID দেওয়া নেই");
    const files = media.filter((m) => isImage(m) || isVideo(m)).slice(0, 10);
    if (files.length === 0) throw new PermanentError("Instagram-এ পোস্ট করতে ছবি বা ভিডিও লাগবে");
    if (!process.env.PUBLIC_BASE_URL) {
      throw new PermanentError("Instagram ফাইল লিংক থেকে নেয় — .env-এ PUBLIC_BASE_URL সেট করুন");
    }
    const warnings: string[] = [];
    if (media.length > files.length) warnings.push("Instagram-এ সর্বোচ্চ ১০টা ছবি/ভিডিও যায় — বাকিগুলো বাদ গেছে");
    const url = (f: (typeof files)[number]) => publicMediaUrl(postId, f.file)!;

    let container: string;
    if (files.length === 1) {
      const f = files[0];
      container = (
        await ig<{ id: string }>(c, `${user}/media`, {
          caption: text,
          ...(isVideo(f) ? { media_type: "REELS", video_url: url(f) } : { image_url: url(f) }),
        })
      ).id;
    } else {
      const children: string[] = [];
      for (const f of files) {
        const child = await ig<{ id: string }>(c, `${user}/media`, {
          is_carousel_item: "true",
          ...(isVideo(f) ? { media_type: "VIDEO", video_url: url(f) } : { image_url: url(f) }),
        });
        children.push(child.id);
      }
      for (const ch of children) await waitReady(c, ch);
      container = (await ig<{ id: string }>(c, `${user}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: text })).id;
    }
    await waitReady(c, container);
    const published = await ig<{ id: string }>(c, `${user}/media_publish`, { creation_id: container });
    let link: string | undefined;
    try {
      link = (await ig<{ permalink?: string }>(c, `${published.id}?fields=permalink`)).permalink;
    } catch {
      /* the post is up even if the link lookup fails */
    }
    return { url: link, warnings, remoteId: published.id };
  },

  async comment(mediaId, text, ctx) {
    await ig(ctx.creds, `${mediaId}/comments`, { message: text });
  },

  async metrics(mediaId, ctx) {
    const d = await ig<{ like_count?: number; comments_count?: number }>(ctx.creds, `${mediaId}?fields=like_count,comments_count`);
    return { likes: num(d.like_count), comments: num(d.comments_count) };
  },

  async fetchComments(mediaId, ctx) {
    const d = await ig<{ data: { id: string; text: string; username?: string; timestamp: string }[] }>(
      ctx.creds,
      `${mediaId}/comments?fields=id,text,username,timestamp&limit=50`,
    );
    return d.data.map((c) => ({ remoteId: c.id, author: c.username, body: c.text, createdAt: new Date(c.timestamp) }));
  },

  async reply(item, text, ctx) {
    await ig(ctx.creds, `${item.remoteId}/replies`, { message: text });
  },
};
