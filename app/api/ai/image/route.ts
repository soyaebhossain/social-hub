import { getBrand } from "@/lib/accounts";
import { AiError, generateImage } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";
import { saveToLibrary } from "@/lib/media";

const SIZES = ["1024x1024", "1536x1024", "1024x1536"] as const;

/** Make an image from a description; it goes into the media library. Body: { prompt, size?, brandId? } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const b = (await request.json().catch(() => ({}))) as { prompt?: unknown; size?: unknown; brandId?: unknown };
  const prompt = typeof b.prompt === "string" ? b.prompt.trim().slice(0, 2000) : "";
  if (prompt.length < 5) return Response.json({ error: "ছবিতে কী থাকবে, লিখুন" }, { status: 400 });
  const size = SIZES.find((s) => s === b.size) ?? "1024x1024";
  const brandId = isUuid(b.brandId) && (await getBrand(b.brandId)) ? b.brandId : null;
  try {
    const png = await generateImage(prompt, size);
    const name = `ai-${prompt.slice(0, 30)}.png`;
    const file = await saveToLibrary(png, name);
    const db = await getDb();
    const [row] = await db
      .insert(schema.mediaAssets)
      .values({ file, originalName: name, mime: "image/png", size: png.length, brandId, source: "ai", prompt, uploadedBy: auth.id })
      .returning({ id: schema.mediaAssets.id });
    await audit("ai.image", { user: auth, target: row.id, details: { size } });
    return Response.json({ id: row.id, url: `/api/library/${row.id}` });
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
