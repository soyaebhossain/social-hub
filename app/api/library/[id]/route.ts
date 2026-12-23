import { promises as fs } from "fs";
import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { getAsset } from "@/lib/library";
import { deleteFromLibrary, libraryPath } from "@/lib/media";

type Ctx = { params: Promise<{ id: string }> };

/** The file itself (for signed-in team members; posts get their own public copy). */
export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const a = isUuid(id) ? await getAsset(id) : undefined;
  const p = a && libraryPath(a.file);
  if (!a || !p) return new Response("Not found", { status: 404 });
  const data = await fs.readFile(/*turbopackIgnore: true*/ p).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}

/** Remove from the library. Posts that used it keep their own copy. */
export async function DELETE(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const a = isUuid(id) ? await getAsset(id) : undefined;
  if (!a) return Response.json({ error: "ফাইল পাওয়া যায়নি" }, { status: 404 });
  if (a.uploadedBy !== auth.id && !can(auth.role, "post.manage_all")) {
    return Response.json({ error: "অন্যের ফাইল মুছতে পারবেন না" }, { status: 403 });
  }
  const db = await getDb();
  await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));
  await deleteFromLibrary(a.file);
  await audit("media.deleted", { user: auth, target: id, details: { file: a.originalName } });
  return Response.json({ ok: true });
}
