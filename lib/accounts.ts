import { and, asc, eq, sql } from "drizzle-orm";
import { decrypt, encrypt, sha256 } from "./crypto";
import { getDb, schema } from "./db";
import type { AccountSource } from "./db/schema";
import { adapters } from "./platforms";
import type { AccountCtx, Connected, Creds } from "./platforms/types";
import { isPlatformId, type AccountInfo, type Brand, type PlatformId } from "./types";

type Row = typeof schema.socialAccounts.$inferSelect;

function credsOf(row: Row): Creds {
  return {
    accessToken: decrypt(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? decrypt(row.refreshTokenEnc) : undefined,
    expiresAt: row.expiresAt?.getTime(),
    extra: row.extra ?? {},
  };
}

function tokenColumns(c: Creds) {
  return {
    accessTokenEnc: encrypt(c.accessToken),
    refreshTokenEnc: c.refreshToken ? encrypt(c.refreshToken) : null,
    expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
    extra: c.extra,
  };
}

const WEEK = 7 * 86_400_000;

/** Runs out within a week and won't renew by itself (Google renews with a refresh token, Threads by the worker). */
function expiresSoon(row: Row) {
  if (!row.expiresAt || row.refreshTokenEnc || row.platform === "threads") return false;
  return row.expiresAt.getTime() - Date.now() < WEEK;
}

/** Public view of an account — never tokens. */
function toInfo(row: Row): AccountInfo | null {
  if (!isPlatformId(row.platform)) return null;
  const a = adapters[row.platform];
  const setup = a.setup();
  const expired = Boolean(row.expiresAt && row.expiresAt.getTime() < Date.now() && !row.refreshTokenEnc);
  const settings: Record<string, string> = {};
  for (const f of a.settings ?? []) settings[f.key] = row.extra?.[f.key] ?? "";
  const needsSetting = (a.settings ?? []).find((f) => !f.optional && !settings[f.key]);
  const blocked = a.connect === "oauth" && !setup.ok;
  return {
    id: row.id,
    platform: row.platform,
    name: row.accountName ?? a.name,
    brandId: row.brandId ?? undefined,
    source: row.source,
    ready: !blocked && !expired && !needsSetting,
    note: blocked
      ? setup.note
      : expired
        ? "টোকেনের মেয়াদ শেষ — আবার Connect করুন"
        : needsSetting
          ? `সেটিংসে "${needsSetting.label}" দিন`
          : setup.note,
    expiresAt: row.expiresAt?.toISOString(),
    expiringSoon: !expired && expiresSoon(row),
    settings,
    connectedAt: row.connectedAt.toISOString(),
  };
}

// ---------- accounts from .env ----------

const g = globalThis as unknown as { __envAccountsSync?: Promise<void> };

/**
 * Accounts set up in .env (before the accounts page existed) are stored like any other
 * account, so they can be put in a brand and used the same way. Runs once per server start.
 */
export function syncEnvAccounts() {
  g.__envAccountsSync ??= doSync().catch((e) => {
    g.__envAccountsSync = undefined;
    throw e;
  });
  return g.__envAccountsSync;
}

async function doSync() {
  const db = await getDb();
  const rows = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.source, "env"));
  for (const a of Object.values(adapters)) {
    const env = a.envAccount?.() ?? null;
    const existing = rows.find((r) => r.platform === a.id);
    if (!env) {
      if (existing) await db.delete(schema.socialAccounts).where(eq(schema.socialAccounts.id, existing.id));
      continue;
    }
    const fingerprint = sha256(JSON.stringify(env.creds));
    if (existing?.envFingerprint === fingerprint) continue; // unchanged — keep refreshed tokens
    if (existing) {
      await db
        .update(schema.socialAccounts)
        .set({ ...tokenColumns(env.creds), accountName: env.name, envFingerprint: fingerprint, updatedAt: sql`now()` })
        .where(eq(schema.socialAccounts.id, existing.id));
    } else {
      await db
        .insert(schema.socialAccounts)
        .values({ platform: a.id, source: "env", accountName: env.name, envFingerprint: fingerprint, ...tokenColumns(env.creds) });
    }
  }
}

// ---------- reading ----------

export async function listAccounts(): Promise<AccountInfo[]> {
  await syncEnvAccounts();
  const db = await getDb();
  const rows = await db.select().from(schema.socialAccounts).orderBy(asc(schema.socialAccounts.connectedAt));
  return rows.map(toInfo).filter((a): a is AccountInfo => a !== null);
}

export async function getAccountInfo(id: string): Promise<AccountInfo | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id));
  return row ? (toInfo(row) ?? undefined) : undefined;
}

/** Everything an adapter needs to act for one account. */
export async function accountCtx(id: string): Promise<(AccountCtx & { platform: PlatformId; info: AccountInfo }) | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id));
  const info = row && toInfo(row);
  if (!row || !info) return undefined;
  return {
    accountId: row.id,
    name: info.name,
    platform: info.platform,
    info,
    creds: credsOf(row),
    async save(c: Creds) {
      await db
        .update(schema.socialAccounts)
        .set({ ...tokenColumns(c), updatedAt: sql`now()` })
        .where(eq(schema.socialAccounts.id, row.id));
    },
  };
}

// ---------- writing ----------

/** Store a newly connected account. Connecting the same account again updates it. */
export async function saveConnected(
  platform: PlatformId,
  source: Exclude<AccountSource, "env">,
  c: Connected,
  opts: { brandId?: string | null; userId?: string | null },
): Promise<string> {
  const db = await getDb();
  const cols = { ...tokenColumns(c), accountName: c.name, updatedAt: sql`now()` };
  if (c.remoteId) {
    const [existing] = await db
      .select()
      .from(schema.socialAccounts)
      .where(and(eq(schema.socialAccounts.platform, platform), eq(schema.socialAccounts.remoteId, c.remoteId)));
    if (existing && existing.source !== "env") {
      await db
        .update(schema.socialAccounts)
        .set({
          ...cols,
          // keep settings the team already chose
          extra: { ...c.extra, ...existing.extra, ...pickNew(c.extra, existing.extra) },
          source,
          ...(opts.brandId !== undefined ? { brandId: opts.brandId } : {}),
          connectedBy: opts.userId ?? existing.connectedBy,
          connectedAt: sql`now()`,
        })
        .where(eq(schema.socialAccounts.id, existing.id));
      return existing.id;
    }
  }
  const [row] = await db
    .insert(schema.socialAccounts)
    .values({ platform, source, remoteId: c.remoteId ?? null, brandId: opts.brandId ?? null, connectedBy: opts.userId ?? null, ...cols })
    .returning({ id: schema.socialAccounts.id });
  return row.id;
}

/** Ids and other values that come from the platform always win over stored ones. */
function pickNew(fresh: Record<string, string>, old: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fresh)) if (!(k in old) || /Id$|Urn$|^username$|^handle$/.test(k)) out[k] = v;
  return out;
}

/**
 * Add an account that uses a token/app password instead of OAuth: check it with the
 * platform first, so a typo is caught now and not when a post fails.
 */
export async function connectWithToken(
  platform: PlatformId,
  values: Record<string, unknown>,
  opts: { brandId: string | null; userId: string | null },
): Promise<{ id: string; name: string } | { error: string }> {
  const a = adapters[platform];
  if (a.connect !== "token" || !a.verify) return { error: "এই প্ল্যাটফর্ম Connect বাটন দিয়ে যুক্ত হয়" };
  const creds: Creds = { accessToken: "", extra: {} };
  for (const f of a.fields ?? []) {
    const v = typeof values[f.key] === "string" ? (values[f.key] as string).trim() : "";
    if (!v && !f.optional) return { error: `"${f.label}" দিন` };
    if (v.length > 2000) return { error: `"${f.label}" অনেক লম্বা` };
    if (f.key === "accessToken") creds.accessToken = v;
    else if (v) creds.extra[f.key] = v;
  }
  let found;
  try {
    found = await a.verify(creds);
  } catch (e) {
    return { error: `${a.name} যাচাই করা যায়নি: ${e instanceof Error ? e.message : e}` };
  }
  const id = await saveConnected(
    platform,
    "token",
    { ...creds, extra: { ...creds.extra, ...found.extra }, name: found.name, remoteId: found.remoteId },
    opts,
  );
  return { id, name: found.name };
}

/** Change the brand or the per-account settings (board, subreddit…). */
export async function updateAccount(id: string, patch: { brandId?: string | null; settings?: Record<string, string> }) {
  const db = await getDb();
  const [row] = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id));
  if (!row || !isPlatformId(row.platform)) return false;
  const allowed = new Set((adapters[row.platform].settings ?? []).map((f) => f.key));
  const extra = { ...row.extra };
  for (const [k, v] of Object.entries(patch.settings ?? {})) {
    if (allowed.has(k) && typeof v === "string") extra[k] = v.trim().slice(0, 300);
  }
  await db
    .update(schema.socialAccounts)
    .set({ extra, ...(patch.brandId !== undefined ? { brandId: patch.brandId } : {}), updatedAt: sql`now()` })
    .where(eq(schema.socialAccounts.id, id));
  return true;
}

/** Remove an account and its tokens. Accounts from .env are removed by deleting them from .env. */
export async function deleteAccount(id: string): Promise<"ok" | "env" | "missing"> {
  const db = await getDb();
  const [row] = await db.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id));
  if (!row) return "missing";
  if (row.source === "env") return "env";
  await db.delete(schema.socialAccounts).where(eq(schema.socialAccounts.id, id));
  return "ok";
}

// ---------- brands ----------

export async function listBrands(): Promise<Brand[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.brands).orderBy(asc(schema.brands.name));
  return rows.map((b) => ({ id: b.id, name: b.name, color: b.color, voice: b.voice }));
}

export async function getBrand(id: string): Promise<Brand | undefined> {
  const db = await getDb();
  const [b] = await db.select().from(schema.brands).where(eq(schema.brands.id, id));
  return b ? { id: b.id, name: b.name, color: b.color, voice: b.voice } : undefined;
}
