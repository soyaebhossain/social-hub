import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/** Delete a template: your own, or anyone's for Manager/Admin. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  const db = await getDb();
  const [row] = await db.select().from(schema.templates).where(eq(schema.templates.id, id));
  if (!row) return Response.json({ error: "পাওয়া যায়নি" }, { status: 404 });
  if (row.createdBy !== auth.id && !can(auth.role, "post.manage_all")) return Response.json({ error: "অনুমতি নেই" }, { status: 403 });
  await db.delete(schema.templates).where(eq(schema.templates.id, id));
  await audit("template.deleted", { user: auth, target: id, details: { name: row.name } });
  return Response.json({ ok: true });
}
