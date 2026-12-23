import { getBrand } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { listLibrary } from "@/lib/library";
import { checkUpload, saveToLibrary } from "@/lib/media";

/** Shared media library. Filters: q, brand, kind=image|video */
export async function GET(request: Request) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const q = new URL(request.url).searchParams;
  const kind = q.get("kind");
  const brand = q.get("brand");
  return Response.json({
    assets: await listLibrary({
      q: q.get("q")?.trim().slice(0, 100) || undefined,
      brandId: isUuid(brand) ? brand : undefined,
      kind: kind === "image" || kind === "video" ? kind : undefined,
    }),
  });
}

/** Upload files to the library (multipart: files[], brandId?) */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const form = await request.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return Response.json({ error: "ফাইল বেছে নিন" }, { status: 400 });
  for (const f of files) {
    const bad = checkUpload(f);
    if (bad) return Response.json({ error: bad }, { status: 400 });
  }
  const brandRaw = String(form.get("brandId") ?? "");
  const brandId = isUuid(brandRaw) && (await getBrand(brandRaw)) ? brandRaw : null;
  const db = await getDb();
  for (const f of files) {
    const file = await saveToLibrary(Buffer.from(await f.arrayBuffer()), f.name);
    await db.insert(schema.mediaAssets).values({ file, originalName: f.name, mime: f.type, size: f.size, brandId, uploadedBy: auth.id });
  }
  await audit("media.uploaded", { user: auth, details: { files: files.map((f) => f.name) } });
  return Response.json({ assets: await listLibrary() });
}
