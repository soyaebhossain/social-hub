import { apiFetch, redirectUri } from "../http";
import type { PlatformId } from "../types";
import type { AccountCtx, Connected, OAuthProvider } from "./types";

/** Blogger, YouTube and Google Business Profile share one Google Cloud OAuth client. */
export function googleSetup() {
  const ok = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return { ok, note: ok ? undefined : ".env-এ GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET দিন" };
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const { data } = await apiFetch<TokenResponse>("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...params,
    }),
  });
  return data;
}

export function googleOAuth(
  platform: PlatformId,
  scope: string,
  /** account details right after connecting */
  describe: (accessToken: string) => Promise<Pick<Connected, "name" | "remoteId"> & { extra?: Record<string, string> }>,
): OAuthProvider {
  return {
    authUrl(state) {
      const q = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        redirect_uri: redirectUri(platform),
        response_type: "code",
        scope,
        access_type: "offline",
        prompt: "consent select_account",
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async handleCallback(code) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri(platform) });
      const d = await describe(t.access_token);
      return {
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: Date.now() + t.expires_in * 1000,
        name: d.name,
        remoteId: d.remoteId,
        extra: d.extra ?? {},
      };
    },
  };
}

/** A valid access token for a Google account, refreshed when about to expire. */
export async function googleToken(ctx: AccountCtx, label: string): Promise<string> {
  const c = ctx.creds;
  if (c.expiresAt && c.expiresAt - Date.now() > 60_000) return c.accessToken;
  if (!c.refreshToken) throw new Error(`${label} টোকেনের মেয়াদ শেষ — আবার Connect করুন`);
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  const next = { ...c, accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
  await ctx.save(next);
  ctx.creds = next;
  return t.access_token;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export function hashtags(text: string, max = 20) {
  return [...new Set([...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]))].slice(0, max);
}
