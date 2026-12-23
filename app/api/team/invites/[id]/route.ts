import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/** Revoke a pending invitation. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ ok: true });
  const db = await getDb();
  const [row] = await db
    .delete(schema.invitations)
    .where(eq(schema.invitations.id, id))
    .returning({ email: schema.invitations.email });
  if (row) await audit("team.invite_revoked", { user: auth, target: row.email });
  return Response.json({ ok: true });
}
