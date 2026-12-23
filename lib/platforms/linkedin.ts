import { apiFetch, redirectUri } from "../http";
import { isImage, isVideo } from "../media";
import { PermanentError, type AccountCtx, type PlatformAdapter } from "./types";

const SCOPE = "openid profile w_member_social";

const cfg = () => ({ clientId: process.env.LINKEDIN_CLIENT_ID, clientSecret: process.env.LINKEDIN_CLIENT_SECRET });

/** LinkedIn's versioned API wants YYYYMM; versions live ~1 year, so use one from a few months ago. */
function apiVersion() {
  if (process.env.LINKEDIN_API_VERSION) return process.env.LINKEDIN_API_VERSION;
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 3);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Posts use LinkedIn's "little text format": reserved characters must be escaped,
 * and hashtags become {hashtag|\#|tag} templates.
 */
export function toLittleText(text: string) {
  const escape = (s: string) => s.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => `\\${c}`);
  let out = "";
  let last = 0;
  for (const m of text.matchAll(/#([\p{L}\p{N}_]+)/gu)) {
    out += escape(text.slice(last, m.index)) + `{hashtag|\\#|${m[1]}}`;
    last = m.index! + m[0].length;
  }
  return out + escape(text.slice(last));
}

function headers(ctx: AccountCtx) {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt < Date.now()) throw new PermanentError("LinkedIn টোকেনের মেয়াদ শেষ (৬০ দিন) — আবার Connect করুন");
  return {
    Authorization: `Bearer ${c.accessToken}`,
    "LinkedIn-Version": apiVersion(),
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
}

export const linkedin: PlatformAdapter = {
  id: "linkedin",
  name: "LinkedIn",
  limits: { maxChars: 3000, maxImages: 20, video: false },
  connect: "oauth",
  guide:
    "linkedin.com/developers-এ অ্যাপ বানিয়ে \"Share on LinkedIn\" ও \"Sign In with LinkedIn (OpenID)\" প্রোডাক্ট যোগ করুন। এটা ব্যক্তিগত প্রোফাইলে পোস্ট করে; কোম্পানি পেজের জন্য LinkedIn-এর আলাদা অনুমোদন লাগে।",
  setup() {
    const { clientId, clientSecret } = cfg();
    const ok = Boolean(clientId && clientSecret);
    return { ok, note: ok ? undefined : ".env-এ LINKEDIN_CLIENT_ID ও LINKEDIN_CLIENT_SECRET দিন" };
  },

  oauth: {
    authUrl(state) {
      const q = new URLSearchParams({
        response_type: "code",
        client_id: cfg().clientId!,
        redirect_uri: redirectUri("linkedin"),
        scope: SCOPE,
        state,
      });
      return `https://www.linkedin.com/oauth/v2/authorization?${q}`;
    },
    async handleCallback(code) {
      const { clientId, clientSecret } = cfg();
      const { data: t } = await apiFetch<{ access_token: string; expires_in: number }>("https://www.linkedin.com/oauth/v2/accessToken", {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri("linkedin"),
          client_id: clientId!,
          client_secret: clientSecret!,
        }),
      });
      const { data: me } = await apiFetch<{ sub: string; name?: string }>("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${t.access_token}` },
      });
      return {
        accessToken: t.access_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name: me.name ?? "LinkedIn",
        remoteId: me.sub,
        extra: { personUrn: `urn:li:person:${me.sub}` },
      };
    },
  },

  async publish({ text, media }, ctx) {
    const h = headers(ctx);
    const author = ctx.creds.extra.personUrn;
    const warnings: string[] = [];
    if (media.some(isVideo)) warnings.push("LinkedIn ভিডিও আপলোড এখনো যোগ হয়নি — শুধু টেক্সট/ছবি গেছে");

    const imageUrns: string[] = [];
    for (const img of media.filter(isImage).slice(0, 20)) {
      const { data } = await apiFetch<{ value: { uploadUrl: string; image: string } }>(
        "https://api.linkedin.com/rest/images?action=initializeUpload",
        { method: "POST", headers: h, body: JSON.stringify({ initializeUploadRequest: { owner: author } }) },
      );
      await apiFetch(data.value.uploadUrl, {
        method: "PUT",
        headers: { Authorization: h.Authorization, "Content-Type": img.mime },
        body: new Uint8Array(img.data),
      });
      imageUrns.push(data.value.image);
    }

    const content =
      imageUrns.length === 1
        ? { media: { id: imageUrns[0] } }
        : imageUrns.length > 1
          ? { multiImage: { images: imageUrns.map((id) => ({ id })) } }
          : undefined;

    const { res } = await apiFetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        author,
        commentary: toLittleText(text),
        visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
        ...(content ? { content } : {}),
      }),
    });
    const urn = res.headers.get("x-restli-id") ?? undefined;
    return { url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : undefined, warnings, remoteId: urn };
  },

  async comment(urn, text, ctx) {
    await apiFetch(`https://api.linkedin.com/rest/socialActions/${encodeURIComponent(urn)}/comments`, {
      method: "POST",
      headers: headers(ctx),
      body: JSON.stringify({ actor: ctx.creds.extra.personUrn, object: urn, message: { text } }),
    });
  },
};
