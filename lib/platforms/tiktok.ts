import { apiFetch, redirectUri } from "../http";
import { isVideo } from "../media";
import { bearer } from "./google";
import { PermanentError, type AccountCtx, type PlatformAdapter } from "./types";

const API = "https://open.tiktokapis.com/v2";
const cfg = () => ({ key: process.env.TIKTOK_CLIENT_KEY, secret: process.env.TIKTOK_CLIENT_SECRET });

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  open_id?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const { key, secret } = cfg();
  const { data } = await apiFetch<TokenResponse & { error?: string; error_description?: string }>(`${API}/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: key!, client_secret: secret!, ...params }),
  });
  if (!data.access_token) throw new Error(data.error_description || data.error || "TikTok টোকেন পাওয়া যায়নি");
  return data;
}

async function token(ctx: AccountCtx) {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt - Date.now() > 60_000) return c.accessToken;
  if (!c.refreshToken) throw new PermanentError("TikTok টোকেনের মেয়াদ শেষ — আবার Connect করুন");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  const next = { ...c, accessToken: t.access_token, refreshToken: t.refresh_token ?? c.refreshToken, expiresAt: Date.now() + t.expires_in * 1000 };
  await ctx.save(next);
  ctx.creds = next;
  return t.access_token;
}

async function call<T>(tok: string, path: string, body: unknown): Promise<T> {
  const { data } = await apiFetch<{ data: T; error?: { code: string; message?: string } }>(`${API}/${path}`, {
    method: "POST",
    headers: { ...bearer(tok), "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body),
  });
  if (data.error && data.error.code !== "ok") throw new Error(`TikTok: ${data.error.message || data.error.code}`);
  return data.data;
}

export const tiktok: PlatformAdapter = {
  id: "tiktok",
  name: "TikTok",
  limits: { maxChars: 2200, maxImages: 0, video: true, requires: "video" },
  connect: "oauth",
  guide:
    "developers.tiktok.com-এ অ্যাপ বানিয়ে Login Kit ও Content Posting API (Direct Post) যোগ করুন। TikTok অডিট পাস না করা পর্যন্ত ভিডিও শুধু \"Only me\" (প্রাইভেট) হিসেবে যায়।",
  setup() {
    const { key, secret } = cfg();
    const ok = Boolean(key && secret);
    return { ok, note: ok ? undefined : ".env-এ TIKTOK_CLIENT_KEY ও TIKTOK_CLIENT_SECRET দিন" };
  },
  settings: [{ key: "privacy", label: "কারা দেখবে", optional: true, placeholder: "PUBLIC_TO_EVERYONE / SELF_ONLY", help: "খালি রাখলে যেটা অনুমোদিত তার মধ্যে সবচেয়ে খোলা" }],

  oauth: {
    authUrl(state) {
      const q = new URLSearchParams({
        client_key: cfg().key!,
        scope: "user.info.basic,video.publish",
        response_type: "code",
        redirect_uri: redirectUri("tiktok"),
        state,
      });
      return `https://www.tiktok.com/v2/auth/authorize/?${q}`;
    },
    async handleCallback(code) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri("tiktok") });
      let name = "TikTok";
      try {
        const { data } = await apiFetch<{ data: { user: { display_name?: string } } }>(`${API}/user/info/?fields=open_id,display_name`, {
          headers: bearer(t.access_token),
        });
        name = data.data.user.display_name || name;
      } catch {
        /* name is cosmetic */
      }
      return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: Date.now() + t.expires_in * 1000, name, remoteId: t.open_id, extra: {} };
    },
  },

  async publish({ text, media }, ctx) {
    const video = media.find(isVideo);
    if (!video) throw new PermanentError("TikTok-এ পোস্ট করতে একটা ভিডিও লাগবে");
    const warnings: string[] = [];
    if (media.length > 1) warnings.push("TikTok-এ শুধু প্রথম ভিডিওটা গেছে");
    const tok = await token(ctx);

    // TikTok requires choosing one of the privacy levels this creator is allowed to use.
    const info = await call<{ privacy_level_options: string[] }>(tok, "post/publish/creator_info/query/", {});
    const options = info.privacy_level_options ?? [];
    const wanted = ctx.creds.extra.privacy;
    const privacy = wanted && options.includes(wanted) ? wanted : (["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"].find((p) => options.includes(p)) ?? "SELF_ONLY");
    if (privacy === "SELF_ONLY") warnings.push("ভিডিওটা \"Only me\" হিসেবে গেছে — TikTok অ্যাপ অডিট না হওয়া পর্যন্ত এমনই থাকবে");

    // One chunk up to 64 MB; bigger files in 10 MB chunks (the last one takes the rest).
    const size = video.data.length;
    const chunk = size <= 64 * 1024 * 1024 ? size : 10 * 1024 * 1024;
    const count = Math.max(1, Math.floor(size / chunk));
    const init = await call<{ publish_id: string; upload_url: string }>(tok, "post/publish/video/init/", {
      post_info: { title: text.slice(0, 2200), privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false },
      source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunk, total_chunk_count: count },
    });
    for (let i = 0; i < count; i++) {
      const start = i * chunk;
      const end = i === count - 1 ? size : start + chunk;
      await apiFetch(init.upload_url, {
        method: "PUT",
        headers: { "Content-Type": video.mime, "Content-Range": `bytes ${start}-${end - 1}/${size}` },
        body: new Uint8Array(video.data.subarray(start, end)),
      });
    }

    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const s = await call<{ status: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(
        tok,
        "post/publish/status/fetch/",
        { publish_id: init.publish_id },
      );
      if (s.status === "FAILED") throw new Error(`TikTok পোস্ট ব্যর্থ: ${s.fail_reason ?? "অজানা কারণ"}`);
      if (s.status === "PUBLISH_COMPLETE") {
        const id = s.publicaly_available_post_id?.[0];
        return { warnings, remoteId: id ? String(id) : init.publish_id };
      }
    }
    warnings.push("TikTok এখনো ভিডিও প্রসেস করছে — কয়েক মিনিট পর অ্যাপে দেখা যাবে");
    return { warnings, remoteId: init.publish_id };
  },
};
