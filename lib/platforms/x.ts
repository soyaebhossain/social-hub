import { apiFetch, redirectUri } from "../http";
import { isImage, isVideo, toBlob } from "../media";
import type { LoadedMedia } from "../types";
import { bearer } from "./google";
import { num, PermanentError, type AccountCtx, type PlatformAdapter } from "./types";

const API = "https://api.x.com/2";
const SCOPE = "tweet.read tweet.write users.read offline.access media.write";

const cfg = () => ({ id: process.env.X_CLIENT_ID, secret: process.env.X_CLIENT_SECRET });

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const { id, secret } = cfg();
  const { data } = await apiFetch<TokenResponse>(`${API}/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
    body: new URLSearchParams({ client_id: id!, ...params }),
  });
  return data;
}

/** X access tokens live 2 hours; the refresh token changes on every refresh. */
async function token(ctx: AccountCtx) {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt - Date.now() > 60_000) return c.accessToken;
  if (!c.refreshToken) throw new PermanentError("X টোকেনের মেয়াদ শেষ — আবার Connect করুন");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  const next = { ...c, accessToken: t.access_token, refreshToken: t.refresh_token ?? c.refreshToken, expiresAt: Date.now() + t.expires_in * 1000 };
  await ctx.save(next);
  ctx.creds = next;
  return t.access_token;
}

async function json<T>(tok: string, path: string, body?: unknown): Promise<T> {
  const { data } = await apiFetch<T>(`${API}/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...bearer(tok), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return data;
}

async function uploadImage(tok: string, m: LoadedMedia): Promise<string> {
  const fd = new FormData();
  fd.append("media", toBlob(m), m.originalName);
  fd.append("media_category", m.mime === "image/gif" ? "tweet_gif" : "tweet_image");
  const { data } = await apiFetch<{ data: { id: string } }>(`${API}/media/upload`, { method: "POST", headers: bearer(tok), body: fd });
  return data.data.id;
}

/** Videos go up in chunks, then X processes them before they can be attached. */
async function uploadVideo(tok: string, m: LoadedMedia): Promise<string> {
  const init = await json<{ data: { id: string } }>(tok, "media/upload/initialize", {
    media_type: m.mime,
    total_bytes: m.data.length,
    media_category: "tweet_video",
  });
  const id = init.data.id;
  const CHUNK = 4 * 1024 * 1024;
  for (let i = 0, seg = 0; i < m.data.length; i += CHUNK, seg++) {
    const fd = new FormData();
    fd.append("segment_index", String(seg));
    fd.append("media", new Blob([new Uint8Array(m.data.subarray(i, i + CHUNK))]), m.originalName);
    await apiFetch(`${API}/media/upload/${id}/append`, { method: "POST", headers: bearer(tok), body: fd });
  }
  let info = (await json<{ data: { processing_info?: { state: string; check_after_secs?: number } } }>(tok, `media/upload/${id}/finalize`, {}))
    .data.processing_info;
  for (let i = 0; info && info.state !== "succeeded" && i < 60; i++) {
    if (info.state === "failed") throw new Error("X ভিডিওটি প্রসেস করতে পারেনি");
    await new Promise((r) => setTimeout(r, (info?.check_after_secs ?? 3) * 1000));
    info = (
      await json<{ data: { processing_info?: { state: string; check_after_secs?: number } } }>(
        tok,
        `media/upload?command=STATUS&media_id=${id}`,
      )
    ).data.processing_info;
  }
  return id;
}

export const x: PlatformAdapter = {
  id: "x",
  name: "X (Twitter)",
  limits: { maxChars: 280, maxImages: 4, video: true },
  connect: "oauth",
  guide:
    "developer.x.com-এ অ্যাপ বানান (User authentication: OAuth 2.0, Web App, Read and write)। পোস্ট করার API-র জন্য X টাকা নেয় — আপনার প্ল্যান দেখে নিন।",
  setup() {
    const { id, secret } = cfg();
    const ok = Boolean(id && secret);
    return { ok, note: ok ? undefined : ".env-এ X_CLIENT_ID ও X_CLIENT_SECRET দিন" };
  },

  oauth: {
    pkce: true,
    authUrl(state, challenge) {
      const q = new URLSearchParams({
        response_type: "code",
        client_id: cfg().id!,
        redirect_uri: redirectUri("x"),
        scope: SCOPE,
        state,
        code_challenge: challenge!,
        code_challenge_method: "S256",
      });
      return `https://x.com/i/oauth2/authorize?${q}`;
    },
    async handleCallback(code, verifier) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri("x"), code_verifier: verifier! });
      const me = await json<{ data: { id: string; username: string } }>(t.access_token, "users/me");
      return {
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name: `@${me.data.username}`,
        remoteId: me.data.id,
        extra: { username: me.data.username },
      };
    },
  },

  async publish({ text, media }, ctx) {
    const tok = await token(ctx);
    const warnings: string[] = [];
    const videos = media.filter(isVideo);
    const images = media.filter(isImage);
    let ids: string[] = [];
    if (videos.length) {
      ids = [await uploadVideo(tok, videos[0])];
      if (media.length > 1) warnings.push("X-এ একটা পোস্টে একটা ভিডিও যায় — শুধু প্রথম ভিডিও গেছে");
    } else if (images.length) {
      for (const img of images.slice(0, 4)) ids.push(await uploadImage(tok, img));
      if (images.length > 4) warnings.push("X-এ সর্বোচ্চ ৪টা ছবি যায় — বাকিগুলো বাদ গেছে");
    }
    const res = await json<{ data: { id: string } }>(tok, "tweets", { text, ...(ids.length ? { media: { media_ids: ids } } : {}) });
    const user = ctx.creds.extra.username;
    return { url: user ? `https://x.com/${user}/status/${res.data.id}` : undefined, warnings, remoteId: res.data.id };
  },

  async comment(tweetId, text, ctx) {
    await json(await token(ctx), "tweets", { text, reply: { in_reply_to_tweet_id: tweetId } });
  },

  async metrics(tweetId, ctx) {
    const d = await json<{
      data: { public_metrics?: { like_count?: number; reply_count?: number; retweet_count?: number; quote_count?: number; impression_count?: number } };
    }>(await token(ctx), `tweets/${tweetId}?tweet.fields=public_metrics`);
    const m = d.data.public_metrics ?? {};
    return { likes: num(m.like_count), comments: num(m.reply_count), shares: (m.retweet_count ?? 0) + (m.quote_count ?? 0), views: num(m.impression_count) };
  },

  /** Needs a paid API plan with search; on the free plan this fails and the inbox just skips X. */
  async fetchComments(tweetId, ctx) {
    const d = await json<{
      data?: { id: string; text: string; author_id: string; created_at: string }[];
      includes?: { users?: { id: string; username: string }[] };
    }>(await token(ctx), `tweets/search/recent?query=conversation_id:${tweetId}&tweet.fields=created_at,author_id&expansions=author_id&max_results=50`);
    const users = new Map(d.includes?.users?.map((u) => [u.id, u.username]));
    return (d.data ?? []).map((t) => ({
      remoteId: t.id,
      author: users.has(t.author_id) ? `@${users.get(t.author_id)}` : undefined,
      body: t.text,
      createdAt: new Date(t.created_at),
      url: users.has(t.author_id) ? `https://x.com/${users.get(t.author_id)}/status/${t.id}` : undefined,
    }));
  },

  async reply(item, text, ctx) {
    await json(await token(ctx), "tweets", { text, reply: { in_reply_to_tweet_id: item.remoteId } });
  },
};
