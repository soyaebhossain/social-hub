import { createHash, randomBytes } from "crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { newToken, sha256 } from "./crypto";
import { getDb, schema } from "./db";
import { appUrl } from "./http";
import { adapters } from "./platforms";
import type { PlatformId } from "./types";

interface FlowState {
  /** state sent to the platform */
  s: string;
  /** PKCE verifier */
  v?: string;
  /** brand chosen by the admin */
  b?: string;
  /** raw client-link token (client flow) */
  l?: string;
}

const cookieName = (p: PlatformId) => `oauth_${p}`;

/** Redirect to the platform's consent page, remembering what to do on the way back. */
export function startOAuth(platform: PlatformId, opts: { brandId?: string | null; linkToken?: string }): Response {
  const a = adapters[platform];
  if (!a.oauth) return new Response("This platform is connected with a token, not OAuth", { status: 400 });
  const setup = a.setup();
  const ready = a.oauth.ready ? a.oauth.ready() : setup.ok;
  if (!ready) return new Response(setup.note ?? "Not configured", { status: 400 });
  const state: FlowState = { s: randomBytes(16).toString("hex") };
  let challenge: string | undefined;
  if (a.oauth.pkce) {
    state.v = randomBytes(32).toString("base64url");
    challenge = createHash("sha256").update(state.v).digest("base64url");
  }
  if (opts.brandId) state.b = opts.brandId;
  if (opts.linkToken) state.l = opts.linkToken;
  const value = Buffer.from(JSON.stringify(state)).toString("base64url");
  const secure = appUrl().startsWith("https://") ? "; Secure" : "";
  return new Response(null, {
    status: 302,
    headers: {
      Location: a.oauth.authUrl(state.s, challenge),
      "Set-Cookie": `${cookieName(platform)}=${value}; Path=/api/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`,
    },
  });
}

export function readFlow(cookieValue: string | undefined): FlowState | null {
  if (!cookieValue) return null;
  try {
    const v = JSON.parse(Buffer.from(cookieValue, "base64url").toString("utf8")) as FlowState;
    return typeof v.s === "string" ? v : null;
  } catch {
    return null;
  }
}

export const clearFlowCookie = (p: PlatformId) => `${cookieName(p)}=; Path=/api/; HttpOnly; SameSite=Lax; Max-Age=0`;

// ---------- client connect links ----------

const LINK_DAYS = 7;

export async function createConnectLink(input: { brandId: string | null; platforms: PlatformId[]; note: string | null; userId: string }) {
  const db = await getDb();
  const token = newToken();
  const [row] = await db
    .insert(schema.connectLinks)
    .values({
      tokenHash: sha256(token),
      brandId: input.brandId,
      platforms: input.platforms,
      note: input.note,
      createdBy: input.userId,
      expiresAt: new Date(Date.now() + LINK_DAYS * 86_400_000),
    })
    .returning({ id: schema.connectLinks.id });
  return { id: row.id, link: `${appUrl()}/connect/${token}` };
}

/** A link that can still be used. */
export async function findConnectLink(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return undefined;
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.connectLinks)
    .where(and(eq(schema.connectLinks.tokenHash, sha256(token)), isNull(schema.connectLinks.revokedAt), gt(schema.connectLinks.expiresAt, new Date())));
  return row;
}

export async function markLinkUsed(id: string) {
  const db = await getDb();
  await db
    .update(schema.connectLinks)
    .set({ usedCount: sql`${schema.connectLinks.usedCount} + 1` })
    .where(eq(schema.connectLinks.id, id));
}
