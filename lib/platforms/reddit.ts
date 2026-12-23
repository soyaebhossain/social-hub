import { apiFetch, redirectUri } from "../http";
import { num, PermanentError, type AccountCtx, type PlatformAdapter } from "./types";

const API = "https://oauth.reddit.com";
/** Reddit requires a descriptive User-Agent on every request. */
const UA = "web:social-hub:1.0 (self-hosted)";
const cfg = () => ({ id: process.env.REDDIT_CLIENT_ID, secret: process.env.REDDIT_CLIENT_SECRET });

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const { id, secret } = cfg();
  const { data } = await apiFetch<TokenResponse>("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "User-Agent": UA },
    body: new URLSearchParams(params),
  });
  return data;
}

async function token(ctx: AccountCtx) {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt - Date.now() > 60_000) return c.accessToken;
  if (!c.refreshToken) throw new PermanentError("Reddit টোকেনের মেয়াদ শেষ — আবার Connect করুন");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  const next = { ...c, accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
  await ctx.save(next);
  ctx.creds = next;
  return t.access_token;
}

const headers = (tok: string) => ({ Authorization: `Bearer ${tok}`, "User-Agent": UA });

async function form<T>(tok: string, path: string, params: Record<string, string>): Promise<T> {
  const { data } = await apiFetch<T & { json?: { errors?: string[][] } }>(`${API}${path}`, {
    method: "POST",
    headers: headers(tok),
    body: new URLSearchParams({ api_type: "json", ...params }),
  });
  const errs = data.json?.errors;
  if (errs?.length) throw new PermanentError(`Reddit: ${errs.map((e) => e[1] || e[0]).join("; ")}`);
  return data;
}

interface RedditComment {
  kind: string;
  data: { name: string; author: string; body?: string; created_utc: number; permalink: string };
}

export const reddit: PlatformAdapter = {
  id: "reddit",
  name: "Reddit",
  limits: { maxChars: 40000, maxImages: 0, video: false },
  connect: "oauth",
  guide: "reddit.com/prefs/apps-এ \"web app\" বানান; redirect URI দিন <APP_URL>/api/auth/reddit/callback। প্রতিটি সাবরেডিটের নিজের নিয়ম আছে — মানতে হবে।",
  setup() {
    const { id, secret } = cfg();
    const ok = Boolean(id && secret);
    return { ok, note: ok ? undefined : ".env-এ REDDIT_CLIENT_ID ও REDDIT_CLIENT_SECRET দিন" };
  },
  settings: [{ key: "subreddit", label: "Subreddit", placeholder: "যেমন bangladesh (নিজের প্রোফাইলে: u_আপনার-নাম)" }],

  oauth: {
    authUrl(state) {
      const q = new URLSearchParams({
        client_id: cfg().id!,
        response_type: "code",
        state,
        redirect_uri: redirectUri("reddit"),
        duration: "permanent",
        scope: "identity submit read",
      });
      return `https://www.reddit.com/api/v1/authorize?${q}`;
    },
    async handleCallback(code) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri("reddit") });
      const { data: me } = await apiFetch<{ name: string }>(`${API}/api/v1/me`, { headers: headers(t.access_token) });
      return {
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name: `u/${me.name}`,
        remoteId: me.name,
        extra: { subreddit: `u_${me.name}` },
      };
    },
  },

  async publish({ title, text, media }, ctx) {
    const sr = ctx.creds.extra.subreddit?.replace(/^\/?r\//, "").trim();
    if (!sr) throw new PermanentError("কোন subreddit-এ যাবে তা অ্যাকাউন্ট সেটিংসে দিন");
    const warnings: string[] = [];
    if (media.length) warnings.push("Reddit-এ ছবি/ভিডিও আপলোড এখনো যোগ হয়নি — শুধু লেখা গেছে");
    const postTitle = (title || text.split("\n")[0] || "Post").slice(0, 300);
    const d = await form<{ json: { data?: { url?: string; name?: string } } }>(await token(ctx), "/api/submit", {
      sr,
      kind: "self",
      title: postTitle,
      text,
      resubmit: "true",
    });
    return { url: d.json.data?.url, warnings, remoteId: d.json.data?.name };
  },

  async comment(thing, text, ctx) {
    await form(await token(ctx), "/api/comment", { thing_id: thing, text });
  },

  async metrics(thing, ctx) {
    const { data } = await apiFetch<{ data: { children: { data: { score?: number; num_comments?: number } }[] } }>(
      `${API}/api/info?id=${thing}`,
      { headers: headers(await token(ctx)) },
    );
    const p = data.data.children[0]?.data ?? {};
    return { likes: num(p.score), comments: num(p.num_comments) };
  },

  async fetchComments(thing, ctx) {
    const id = thing.replace(/^t3_/, "");
    const { data } = await apiFetch<[unknown, { data: { children: RedditComment[] } }]>(`${API}/comments/${id}?limit=50&depth=1&sort=new`, {
      headers: headers(await token(ctx)),
    });
    return data[1].data.children
      .filter((c) => c.kind === "t1" && c.data.body)
      .map((c) => ({
        remoteId: c.data.name,
        author: `u/${c.data.author}`,
        body: c.data.body!,
        createdAt: new Date(c.data.created_utc * 1000),
        url: `https://www.reddit.com${c.data.permalink}`,
      }));
  },

  async reply(item, text, ctx) {
    await form(await token(ctx), "/api/comment", { thing_id: item.remoteId, text });
  },
};
