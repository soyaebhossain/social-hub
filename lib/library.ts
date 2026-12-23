import { desc, eq, ilike, and, type SQL } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { MediaAsset } from "./types";

export async function listLibrary(opts: { q?: string; brandId?: string; kind?: "image" | "video" } = {}): Promise<MediaAsset[]> {
  const db = await getDb();
  const where: SQL[] = [];
  if (opts.q) where.push(ilike(schema.mediaAssets.originalName, `%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  if (opts.brandId) where.push(eq(schema.mediaAssets.brandId, opts.brandId));
  if (opts.kind) where.push(ilike(schema.mediaAssets.mime, `${opts.kind}/%`));
  const rows = await db
    .select({ a: schema.mediaAssets, by: schema.users.name })
    .from(schema.mediaAssets)
    .leftJoin(schema.users, eq(schema.mediaAssets.uploadedBy, schema.users.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.mediaAssets.createdAt))
    .limit(300);
  return rows.map(({ a, by }) => ({
    id: a.id,
    file: a.file,
    originalName: a.originalName,
    mime: a.mime,
    size: a.size,
    brandId: a.brandId ?? undefined,
    source: a.source,
    prompt: a.prompt ?? undefined,
    uploadedBy: by ?? undefined,
    createdAt: a.createdAt.toISOString(),
  }));
}

export async function getAsset(id: string) {
  const db = await getDb();
  const [row] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));
  return row;
}
