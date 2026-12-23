import { apiFetch, redirectUri } from "../http";
import type { PlatformId } from "../types";
import { PermanentError, type Connected, type OAuthProvider } from "./types";

/**
 * "Log in with Facebook" for Facebook Pages and Instagram (one Meta app: META_APP_ID /
 * META_APP_SECRET), and "Log in with Threads" (the Threads app id inside the same Meta app:
 * THREADS_APP_ID / THREADS_APP_SECRET). Pasting a token by hand keeps working as a fallback.
 */
const version = () => process.env.FACEBOOK_GRAPH_VERSION || "v23.0";
const meta = () => ({ id: process.env.META_APP_ID, secret: process.env.META_APP_SECRET });
const threadsApp = () => ({
  id: process.env.THREADS_APP_ID || process.env.META_APP_ID,
  secret: process.env.THREADS_APP_SECRET || process.env.META_APP_SECRET,
});

export const metaReady = () => Boolean(meta().id && meta().secret);
export const threadsReady = () => Boolean(threadsApp().id && threadsApp().secret);

interface PageRow {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: { id: string; username?: string };
}

/** Code → long-lived user token → every Page the user manages (Page tokens from a long-lived user token don't expire). */
async function pagesFor(platform: PlatformId, code: string): Promise<PageRow[]> {
  const { id, secret } = meta();
  const base = `https://graph.facebook.com/${version()}`;
  const { data: short } = await apiFetch<{ access_token: string }>(
    `${base}/oauth/access_token?${new URLSearchParams({ client_id: id!, client_secret: secret!, redirect_uri: redirectUri(platform), code })}`,
  );
  const { data: long } = await apiFetch<{ access_token: string }>(
    `${base}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: id!, client_secret: secret!, fb_exchange_token: short.access_token })}`,
  );
  const { data } = await apiFetch<{ data: PageRow[] }>(
    `${base}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(long.access_token)}`,
  );
  return data.data ?? [];
}

function facebookAuthUrl(platform: PlatformId, scope: string, state: string) {
  const q = new URLSearchParams({ client_id: meta().id!, redirect_uri: redirectUri(platform), state, scope, response_type: "code" });
  return `https://www.facebook.com/${version()}/dialog/oauth?${q}`;
}

export const facebookLogin: OAuthProvider = {
  ready: metaReady,
  authUrl: (state) =>
    facebookAuthUrl("facebook", "pages_show_list,pages_manage_posts,pages_read_engagement,pages_manage_engagement,business_management", state),
  async handleCallback(code): Promise<Connected[]> {
    const pages = await pagesFor("facebook", code);
    if (!pages.length) throw new PermanentError("এই Facebook অ্যাকাউন্টে কোনো Page পাওয়া যায়নি, বা Page বেছে নেওয়া হয়নি");
    return pages.map((p) => ({ name: p.name, remoteId: p.id, accessToken: p.access_token, extra: { pageId: p.id } }));
  },
};

export const instagramLogin: OAuthProvider = {
  ready: metaReady,
  authUrl: (state) =>
    facebookAuthUrl(
      "instagram",
      "instagram_basic,instagram_content_publish,instagram_manage_comments,instagram_manage_insights,pages_show_list,pages_read_engagement,business_management",
      state,
    ),
  async handleCallback(code): Promise<Connected[]> {
    const pages = (await pagesFor("instagram", code)).filter((p) => p.instagram_business_account);
    if (!pages.length) {
      throw new PermanentError("কোনো Instagram Business/Creator অ্যাকাউন্ট পাওয়া যায়নি — Instagram-কে একটা Facebook Page-এর সাথে যুক্ত করুন");
    }
    return pages.map((p) => {
      const igAcc = p.instagram_business_account!;
      return {
        name: igAcc.username ? `@${igAcc.username}` : `Instagram (${p.name})`,
        remoteId: igAcc.id,
        accessToken: p.access_token,
        extra: { igUserId: igAcc.id },
      };
    });
  },
};

export const threadsLogin: OAuthProvider = {
  ready: threadsReady,
  authUrl(state) {
    const q = new URLSearchParams({
      client_id: threadsApp().id!,
      redirect_uri: redirectUri("threads"),
      scope: "threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights",
      response_type: "code",
      state,
    });
    return `https://threads.net/oauth/authorize?${q}`;
  },
  async handleCallback(code): Promise<Connected> {
    const { id, secret } = threadsApp();
    const { data: short } = await apiFetch<{ access_token: string; user_id: string | number }>("https://graph.threads.net/oauth/access_token", {
      method: "POST",
      body: new URLSearchParams({ client_id: id!, client_secret: secret!, grant_type: "authorization_code", redirect_uri: redirectUri("threads"), code }),
    });
    const { data: long } = await apiFetch<{ access_token: string; expires_in: number }>(
      `https://graph.threads.net/access_token?${new URLSearchParams({ grant_type: "th_exchange_token", client_secret: secret!, access_token: short.access_token })}`,
    );
    const { data: me } = await apiFetch<{ id: string; username?: string }>(
      `https://graph.threads.net/v1.0/me?fields=id,username&access_token=${encodeURIComponent(long.access_token)}`,
    );
    return {
      name: me.username ? `@${me.username}` : "Threads",
      remoteId: me.id,
      accessToken: long.access_token,
      expiresAt: Date.now() + long.expires_in * 1000,
      extra: { username: me.username ?? "", refreshedAt: String(Date.now()) },
    };
  },
};
