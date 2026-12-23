import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { newToken, sha256 } from "../crypto";
import { getDb, schema } from "../db";
import type { Role } from "../db/schema";
import { appUrl } from "../http";
import { can, lowerRole, type Permission } from "./permissions";

export const SESSION_COOKIE = "sh_session";
const SESSION_DAYS = 14;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** signed in with an API key, not a browser session */
  apiKey?: boolean;
}

export async function clientInfo() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

export async function createSession(userId: string) {
  const db = await getDb();
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const { ip, userAgent } = await clientInfo();
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt, ip, userAgent });
  // clean up expired sessions now and then
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));

  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      role: schema.users.role,
      isActive: schema.users.isActive,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())));
  if (!row || !row.isActive) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

/**
 * A request from another program: "Authorization: Bearer shk_…".
 * undefined = no key sent; null = a key was sent but isn't valid.
 */
async function apiKeyUser(): Promise<SessionUser | null | undefined> {
  const auth = (await headers()).get("authorization");
  if (!auth?.startsWith("Bearer shk_")) return undefined;
  const db = await getDb();
  const [row] = await db
    .select({
      keyId: schema.apiKeys.id,
      name: schema.apiKeys.name,
      role: schema.apiKeys.role,
      lastUsedAt: schema.apiKeys.lastUsedAt,
      userId: schema.users.id,
      userRole: schema.users.role,
      isActive: schema.users.isActive,
    })
    .from(schema.apiKeys)
    .innerJoin(schema.users, eq(schema.apiKeys.createdBy, schema.users.id))
    .where(and(eq(schema.apiKeys.keyHash, sha256(auth.slice(7).trim())), isNull(schema.apiKeys.revokedAt)));
  if (!row || !row.isActive) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.keyId));
  }
  return { id: row.userId, email: `api:${row.name}`, name: `API: ${row.name}`, role: lowerRole(row.role, row.userRole), apiKey: true };
}

/**
 * Use at the top of a route handler:
 *   const auth = await requireUser("post.create"); if (auth instanceof Response) return auth;
 * Accepts the session cookie, or an API key from Settings → Integrations.
 */
export async function requireUser(permission?: Permission): Promise<SessionUser | Response> {
  const key = await apiKeyUser();
  if (key === null) return Response.json({ error: "API key ভুল বা বাতিল" }, { status: 401 });
  const user = key ?? (await currentUser());
  if (!user) return Response.json({ error: "লগইন করুন" }, { status: 401 });
  if (permission && !can(user.role, permission)) {
    return Response.json({ error: "এই কাজের অনুমতি আপনার নেই" }, { status: 403 });
  }
  return user;
}

// ---------- brute-force protection for login ----------

const g = globalThis as unknown as { __loginFails?: Map<string, { count: number; until: number }> };
const fails = (g.__loginFails ??= new Map());
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

export function loginLocked(key: string): boolean {
  const f = fails.get(key);
  return Boolean(f && f.count >= MAX_FAILS && f.until > Date.now());
}

export function recordLoginFailure(key: string) {
  const f = fails.get(key);
  const fresh = !f || f.until < Date.now();
  fails.set(key, { count: fresh ? 1 : f.count + 1, until: Date.now() + LOCK_MS });
}

export function clearLoginFailures(key: string) {
  fails.delete(key);
}
