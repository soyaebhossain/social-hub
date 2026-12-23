import { apiFetch } from "../http";
import { isImage, isVideo, publicMediaUrl } from "../media";
import type { LoadedMedia } from "../types";
import { threadsLogin } from "./meta";
import { num, type AccountCtx, type PlatformAdapter } from "./types";

/** Keep a Threads token alive even when nothing is posted for weeks (called by the worker). */
export async function keepThreadsAlive(ctx: AccountCtx) {
  await token(ctx);
}

const API = "https://graph.threads.net/v1.0";
const REFRESH_EVERY = 7 * 24 * 60 * 60 * 1000;

/**
 * Threads uses a long-lived token (60 days). Refreshing it about once a week keeps it
 * alive for good; the new token is stored on the account.
 */
async function token(ctx: AccountCtx): Promise<string> {
  const c = ctx.creds;
  const refreshedAt = Number(c.extra.refreshedAt ?? 0);
  if (Date.now() - refreshedAt < REFRESH_EVERY) return c.accessToken;
  try {
    const { data } = await apiFetch<{ access_token: string; expires_in: number }>(
      `https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(c.accessToken)}`,
    );
    const next = { ...c, accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, extra: { ...c.extra, refreshedAt: String(Date.now()) } };
    await ctx.save(next);
    ctx.creds = next;
    return data.access_token;
  } catch {
    // A token younger than 24h can't be refreshed yet — just use it.
    return c.accessToken;
  }
}

async function post<T>(path: string, params: Record<string, string>, tok: string): Promise<T> {
  return (await apiFetch<T>(`${API}/${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: tok }) })).data;
}

async function get<T>(path: string, tok: string): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  return (await apiFetch<T>(`${API}/${path}${sep}access_token=${encodeURIComponent(tok)}`)).data;
}

/** Media containers are processed asynchronously; wait until they are ready. */
async function waitReady(id: string, tok: string) {
  for (let i = 0; i < 60; i++) {
    const s = await get<{ status: string; error_message?: string }>(`${id}?fields=status,error_message`, tok);
    if (s.status === "FINISHED") return;
    if (s.status === "ERROR" || s.status === "EXPIRED") throw new Error(`Threads মিডিয়া প্রসেস করতে পারেনি: ${s.error_message ?? s.status}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Threads মিডিয়া প্রসেসিং-এ অনেক সময় লাগছে");
}

const mediaParams = (m: LoadedMedia, url: string): Record<string, string> =>
  isVideo(m) ? { media_type: "VIDEO", video_url: url } : { media_type: "IMAGE", image_url: url };

/** Create a text post (optionally a reply) and publish it. */
async function textPost(tok: string, text: string, replyTo?: string) {
  const me = await get<{ id: string }>("me?fields=id", tok);
  const c = await post<{ id: string }>(`${me.id}/threads`, { media_type: "TEXT", text, ...(replyTo ? { reply_to_id: replyTo } : {}) }, tok);
  await waitReady(c.id, tok);
  return post<{ id: string }>(`${me.id}/threads_publish`, { creation_id: c.id }, tok);
}

export const threads: PlatformAdapter = {
  id: "threads",
  name: "Threads",
  limits: { maxChars: 500, maxImages: 20, video: true },
  connect: "token",
  oauth: threadsLogin,
  guide:
    "সহজ উপায়: .env-এ THREADS_APP_ID ও THREADS_APP_SECRET (Meta অ্যাপের Threads অংশ থেকে) দিলে \"Threads দিয়ে লগইন\" বাটন চালু হয়।\nঅথবা হাতে: Meta অ্যাপে Threads API যোগ করে threads_content_publish (আর ইনবক্সের জন্য threads_read_replies, threads_manage_replies, threads_manage_insights) অনুমতিসহ long-lived token নিন।",
  setup: () => ({
    ok: true,
    note: process.env.PUBLIC_BASE_URL ? undefined : "ছবি/ভিডিও পাঠাতে PUBLIC_BASE_URL লাগবে — আপাতত শুধু টেক্সট যাবে",
  }),
  fields: [{ key: "accessToken", label: "Long-lived access token", secret: true }],

  async verify(creds) {
    const me = await get<{ id: string; username?: string }>("me?fields=id,username", creds.accessToken);
    return { name: me.username ? `@${me.username}` : "Threads", remoteId: me.id, extra: { username: me.username ?? "" } };
  },

  envAccount() {
    const t = process.env.THREADS_ACCESS_TOKEN;
    return t ? { name: "Threads (.env)", creds: { accessToken: t, extra: {} } } : null;
  },

  async publish({ text, media, postId }, ctx) {
    const tok = await token(ctx);
    const me = await get<{ id: string; username?: string }>("me?fields=id,username", tok);
    const warnings: string[] = [];

    // Threads downloads media from a public URL, so local files need PUBLIC_BASE_URL.
    let files = media.filter((m) => isImage(m) || isVideo(m)).slice(0, 20);
    if (files.length && !process.env.PUBLIC_BASE_URL) {
      warnings.push("PUBLIC_BASE_URL সেট করা নেই — ছবি/ভিডিও ছাড়া শুধু টেক্সট পোস্ট হয়েছে");
      files = [];
    }
    if (media.length > files.length && process.env.PUBLIC_BASE_URL) warnings.push("কিছু ফাইল Threads-এ যায়নি (সর্বোচ্চ ২০টা ছবি/ভিডিও)");

    let containerId: string;
    if (files.length === 0) {
      containerId = (await post<{ id: string }>(`${me.id}/threads`, { media_type: "TEXT", text }, tok)).id;
    } else if (files.length === 1) {
      containerId = (await post<{ id: string }>(`${me.id}/threads`, { ...mediaParams(files[0], publicMediaUrl(postId, files[0].file)!), text }, tok)).id;
      await waitReady(containerId, tok);
    } else {
      const children: string[] = [];
      for (const f of files) {
        const c = await post<{ id: string }>(`${me.id}/threads`, { ...mediaParams(f, publicMediaUrl(postId, f.file)!), is_carousel_item: "true" }, tok);
        children.push(c.id);
      }
      for (const c of children) await waitReady(c, tok);
      containerId = (await post<{ id: string }>(`${me.id}/threads`, { media_type: "CAROUSEL", children: children.join(","), text }, tok)).id;
      await waitReady(containerId, tok);
    }

    const published = await post<{ id: string }>(`${me.id}/threads_publish`, { creation_id: containerId }, tok);
    let url: string | undefined;
    try {
      url = (await get<{ permalink?: string }>(`${published.id}?fields=permalink`, tok)).permalink;
    } catch {
      url = me.username ? `https://www.threads.net/@${me.username}` : undefined;
    }
    return { url, warnings, remoteId: published.id };
  },

  async comment(id, text, ctx) {
    await textPost(await token(ctx), text, id);
  },

  async metrics(id, ctx) {
    const d = await get<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(
      `${id}/insights?metric=likes,replies,reposts,quotes,views`,
      await token(ctx),
    );
    const v = (n: string) => {
      const m = d.data.find((x) => x.name === n);
      return num(m?.total_value?.value ?? m?.values?.[0]?.value);
    };
    return { likes: v("likes"), comments: v("replies"), shares: (v("reposts") ?? 0) + (v("quotes") ?? 0), views: v("views") };
  },

  async fetchComments(id, ctx) {
    const d = await get<{ data: { id: string; text?: string; username?: string; timestamp: string; permalink?: string }[] }>(
      `${id}/replies?fields=id,text,username,timestamp,permalink`,
      await token(ctx),
    );
    return d.data
      .filter((r) => r.text)
      .map((r) => ({ remoteId: r.id, author: r.username ? `@${r.username}` : undefined, body: r.text!, createdAt: new Date(r.timestamp), url: r.permalink }));
  },

  async reply(item, text, ctx) {
    await textPost(await token(ctx), text, item.remoteId);
  },
};
