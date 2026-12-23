import { desc } from "drizzle-orm";
import { getBrand } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { createConnectLink } from "@/lib/oauthFlow";
import { isPlatformId } from "@/lib/types";

/** Links sent to clients so they can connect their own accounts. */
export async function GET() {
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db.select().from(schema.connectLinks).orderBy(desc(schema.connectLinks.createdAt)).limit(50);
  return Response.json({
    links: rows.map((r) => ({
      id: r.id,
      brandId: r.brandId ?? undefined,
      platforms: r.platforms,
      note: r.note ?? undefined,
      expiresAt: r.expiresAt.toISOString(),
      usedCount: r.usedCount,
      revoked: Boolean(r.revokedAt),
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

/** Body: { brandId?, platforms: [...], note? } → the link is shown once. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { brandId?: string; platforms?: unknown[]; note?: unknown };
  const platforms = [...new Set((body.platforms ?? []).filter(isPlatformId))];
  if (!platforms.length) return Response.json({ error: "অন্তত একটি প্ল্যাটফর্ম বেছে নিন" }, { status: 400 });
  const brandId = isUuid(body.brandId) && (await getBrand(body.brandId)) ? body.brandId : null;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  const r = await createConnectLink({ brandId, platforms, note, userId: auth.id });
  await audit("connect_link.created", { user: auth, target: r.id, details: { platforms, brandId } });
  return Response.json(r);
}
