import { getBrand } from "@/lib/accounts";
import { AiError, aiStatus, generateCaptions } from "@/lib/ai";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { isPlatformId } from "@/lib/types";

export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  return Response.json(aiStatus());
}

/** Body: { brief, mode?, platforms?, tone?, language?, variants?, brandId? } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const brief = typeof b.brief === "string" ? b.brief.trim() : "";
  if (!brief) return Response.json({ error: "কী নিয়ে লিখবে, কয়েক শব্দে বলুন" }, { status: 400 });
  if (brief.length > 8000) return Response.json({ error: "লেখাটা অনেক লম্বা (৮০০০ অক্ষরের মধ্যে রাখুন)" }, { status: 400 });
  const mode = (["write", "improve", "shorten", "translate"] as const).find((m) => m === b.mode) ?? "write";
  const language = (["bn", "en", "auto"] as const).find((l) => l === b.language) ?? "auto";
  const platforms = [...new Set(Array.isArray(b.platforms) ? b.platforms.filter(isPlatformId) : [])];
  const variants = Math.min(Math.max(Number(b.variants) || 3, 1), 5);
  const tone = typeof b.tone === "string" ? b.tone.slice(0, 60) : undefined;
  const brand = isUuid(b.brandId) ? await getBrand(b.brandId) : undefined;
  try {
    const result = await generateCaptions({
      brief,
      mode,
      language,
      platforms,
      variants,
      tone,
      brandName: brand?.name,
      brandVoice: brand?.voice || undefined,
    });
    await audit("ai.caption", { user: auth, details: { mode, platforms, variants, brand: brand?.name } });
    return Response.json(result);
  } catch (e) {
    if (e instanceof AiError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
