import { eq, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/** Revoke a client link (accounts already connected through it stay). */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  const db = await getDb();
  await db.update(schema.connectLinks).set({ revokedAt: sql`now()` }).where(eq(schema.connectLinks.id, id));
  await audit("connect_link.revoked", { user: auth, target: id });
  return Response.json({ ok: true });
}
