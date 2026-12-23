import { apiFetch, redirectUri } from "../http";
import { isImage, isVideo } from "../media";
import { bearer } from "./google";
import { PermanentError, type AccountCtx, type PlatformAdapter } from "./types";

const SCOPE = "boards:read,pins:read,pins:write,user_accounts:read";
const SUPPORTED = ["image/jpeg", "image/png"];

const cfg = () => ({
  clientId: process.env.PINTEREST_CLIENT_ID,
  clientSecret: process.env.PINTEREST_CLIENT_SECRET,
  api: (process.env.PINTEREST_API_BASE || "https://api.pinterest.com/v5").replace(/\/+$/, ""),
});

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const { clientId, clientSecret } = cfg();
  const { data } = await apiFetch<TokenResponse>("https://api.pinterest.com/v5/oauth/token", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` },
    body: new URLSearchParams(params),
  });
  return data;
}

async function token(ctx: AccountCtx): Promise<string> {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt - Date.now() > 60_000) return c.accessToken;
  if (!c.refreshToken) throw new PermanentError("Pinterest টোকেনের মেয়াদ শেষ — আবার Connect করুন");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  const next = { ...c, accessToken: t.access_token, refreshToken: t.refresh_token ?? c.refreshToken, expiresAt: Date.now() + t.expires_in * 1000 };
  await ctx.save(next);
  ctx.creds = next;
  return t.access_token;
}

/** The "board" setting can be a board name or id; default to the first board. */
async function boardId(tok: string, board: string | undefined): Promise<{ id: string; warning?: string }> {
  const { data } = await apiFetch<{ items: { id: string; name: string }[] }>(`${cfg().api}/boards?page_size=100`, { headers: bearer(tok) });
  if (data.items.length === 0) throw new PermanentError("আপনার Pinterest-এ কোনো Board নেই — আগে একটা Board বানান");
  if (board) {
    const want = board.trim().toLowerCase();
    const match = data.items.find((b) => b.id === board.trim() || b.name.toLowerCase() === want);
    if (!match) throw new PermanentError(`"${board}" নামে কোনো Board পাওয়া যায়নি`);
    return { id: match.id };
  }
  return { id: data.items[0].id, warning: `Board বেছে দেওয়া নেই — "${data.items[0].name}" Board-এ পোস্ট হয়েছে` };
}

export const pinterest: PlatformAdapter = {
  id: "pinterest",
  name: "Pinterest",
  limits: { maxChars: 800, maxImages: 5, video: false, requires: "image" },
  connect: "oauth",
  guide: "developers.pinterest.com-এ অ্যাপ বানান। Trial access-এ শুধু sandbox-এ পোস্ট হয়; Standard access-এর জন্য আবেদন করুন।",
  setup() {
    const { clientId, clientSecret } = cfg();
    const ok = Boolean(clientId && clientSecret);
    return { ok, note: ok ? undefined : ".env-এ PINTEREST_CLIENT_ID ও PINTEREST_CLIENT_SECRET দিন" };
  },
  settings: [{ key: "board", label: "Board (নাম বা আইডি)", optional: true, placeholder: "খালি = প্রথম Board" }],

  oauth: {
    authUrl(state) {
      const q = new URLSearchParams({ client_id: cfg().clientId!, redirect_uri: redirectUri("pinterest"), response_type: "code", scope: SCOPE, state });
      return `https://www.pinterest.com/oauth/?${q}`;
    },
    async handleCallback(code) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri("pinterest") });
      let name = "Pinterest";
      try {
        name = (await apiFetch<{ username?: string }>(`${cfg().api}/user_account`, { headers: bearer(t.access_token) })).data.username ?? name;
      } catch {
        /* name is cosmetic */
      }
      return {
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name,
        remoteId: name,
        extra: { board: process.env.PINTEREST_BOARD ?? "" },
      };
    },
  },

  async publish({ title, text, media }, ctx) {
    const images = media.filter((m) => isImage(m) && SUPPORTED.includes(m.mime)).slice(0, 5);
    if (images.length === 0) throw new PermanentError("Pinterest-এ পোস্ট করতে JPG বা PNG ছবি লাগবে");
    const warnings: string[] = [];
    if (media.some(isVideo)) warnings.push("Pinterest ভিডিও এখনো যোগ হয়নি — শুধু ছবি গেছে");
    if (media.filter(isImage).length > images.length) warnings.push("Pinterest-এ সর্বোচ্চ ৫টা JPG/PNG ছবি যায় — বাকিগুলো বাদ গেছে");

    const tok = await token(ctx);
    const board = await boardId(tok, ctx.creds.extra.board);
    if (board.warning) warnings.push(board.warning);

    // The first link in the caption becomes the Pin's destination link.
    const link = text.match(/https?:\/\/[^\s]+/)?.[0];
    const media_source =
      images.length === 1
        ? { source_type: "image_base64", content_type: images[0].mime, data: images[0].data.toString("base64") }
        : { source_type: "multiple_image_base64", items: images.map((m) => ({ content_type: m.mime, data: m.data.toString("base64") })) };

    const { data } = await apiFetch<{ id: string }>(`${cfg().api}/pins`, {
      method: "POST",
      headers: { ...bearer(tok), "Content-Type": "application/json" },
      body: JSON.stringify({
        board_id: board.id,
        title: (title || text.split("\n")[0]).slice(0, 100),
        description: text.slice(0, 800),
        ...(link ? { link } : {}),
        media_source,
      }),
    });
    return { url: `https://www.pinterest.com/pin/${data.id}/`, warnings, remoteId: data.id };
  },
};
