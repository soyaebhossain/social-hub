import { eq } from "drizzle-orm";
import { getBrand, listBrands } from "@/lib/accounts";
import { AiError, describeBrandVoice } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/**
 * Learn a brand's voice from example posts and save it on the brand.
 * Body: { brandId, samples } — samples = a few of the brand's best posts, pasted.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const b = (await request.json().catch(() => ({}))) as { brandId?: unknown; samples?: unknown };
  const brand = isUuid(b.brandId) ? await getBrand(b.brandId) : undefined;
  if (!brand) return Response.json({ error: "ব্র্যান্ড পাওয়া যায়নি" }, { status: 404 });
  const samples = typeof b.samples === "string" ? b.samples.trim() : "";
  if (samples.length < 80) return Response.json({ error: "অন্তত ২-৩টি উদাহরণ পোস্ট পেস্ট করুন" }, { status: 400 });
  if (samples.length > 20000) return Response.json({ error: "উদাহরণ অনেক লম্বা (২০,০০০ অক্ষরের মধ্যে রাখুন)" }, { status: 400 });
  try {
    const voice = await describeBrandVoice(brand.name, samples);
    const db = await getDb();
    await db.update(schema.brands).set({ voice: voice.slice(0, 3000) }).where(eq(schema.brands.id, brand.id));
    await audit("brand.updated", { user: auth, target: brand.id, details: { fields: ["voice"], via: "ai" } });
    return Response.json({ voice, brands: await listBrands() });
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
