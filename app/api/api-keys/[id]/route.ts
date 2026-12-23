import { and, eq, isNull, sql } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/** Revoke a key — programs using it stop working at once. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  const db = await getDb();
  await db
    .update(schema.apiKeys)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(schema.apiKeys.id, id), isNull(schema.apiKeys.revokedAt)));
  await audit("apikey.revoked", { user: auth, target: id });
  return Response.json({ ok: true });
}
