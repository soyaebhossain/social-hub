import { eq } from "drizzle-orm";
import { getBrand, listBrands } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
const COLOR = /^#[0-9a-fA-F]{6}$/;

/** Body: { name?, color?, voice? } — voice is the brand's tone, used by the AI writer. */
export async function PATCH(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!isUuid(id) || !(await getBrand(id))) return Response.json({ error: "ব্র্যান্ড পাওয়া যায়নি" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { name?: unknown; color?: unknown; voice?: unknown };
  const set: { name?: string; color?: string; voice?: string } = {};
  if (typeof body.name === "string" && body.name.trim()) set.name = body.name.trim().slice(0, 60);
  if (typeof body.color === "string" && COLOR.test(body.color)) set.color = body.color;
  if (typeof body.voice === "string") set.voice = body.voice.slice(0, 3000);
  if (!Object.keys(set).length) return Response.json({ error: "কিছু বদলানো হয়নি" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.brands).set(set).where(eq(schema.brands.id, id));
  await audit("brand.updated", { user: auth, target: id, details: { fields: Object.keys(set) } });
  return Response.json({ brands: await listBrands() });
}

/** Accounts and posts of the brand stay; they just no longer belong to a brand. */
export async function DELETE(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const brand = isUuid(id) ? await getBrand(id) : undefined;
  if (!brand) return Response.json({ error: "ব্র্যান্ড পাওয়া যায়নি" }, { status: 404 });
  const db = await getDb();
  await db.delete(schema.brands).where(eq(schema.brands.id, id));
  await audit("brand.deleted", { user: auth, target: id, details: { name: brand.name } });
  return Response.json({ brands: await listBrands() });
}
