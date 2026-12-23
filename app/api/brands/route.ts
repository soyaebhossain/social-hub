import { listBrands } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

const COLOR =/^#[0-9a-fA-F]{6}$/;

export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  return Response.json({ brands: await listBrands() });
}

/** Body: { name, color?, voice? } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { name?: unknown; color?: unknown; voice?: unknown };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!name) return Response.json({ error: "ব্র্যান্ডের নাম দিন" }, { status: 400 });
  const color = typeof body.color === "string" && COLOR.test(body.color) ? body.color : "#6366f1";
  const voice = typeof body.voice === "string" ? body.voice.slice(0, 3000) : "";
  const db = await getDb();
  const [row] = await db.insert(schema.brands).values({ name, color, voice }).returning({ id: schema.brands.id });
  await audit("brand.created", { user: auth, target: row.id, details: { name } });
  return Response.json({ id: row.id, brands: await listBrands() });
}
