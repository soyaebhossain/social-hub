import { connectWithToken, getBrand } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { rejectCrossSite } from "@/lib/http";
import { findConnectLink, markLinkUsed } from "@/lib/oauthFlow";
import { platformInfos } from "@/lib/platforms";
import { isPlatformId } from "@/lib/types";

type Ctx = { params: Promise<{ token: string }> };

/** Public (no login): what a client sees when they open their connect link. */
export async function GET(_req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  const link = await findConnectLink(token);
  if (!link) return Response.json({ error: "লিংকটি আর চালু নেই — যিনি পাঠিয়েছেন তাঁর কাছে নতুন লিংক চান" }, { status: 404 });
  const brand = link.brandId ? await getBrand(link.brandId) : undefined;
  return Response.json({
    brand: brand ? { name: brand.name, color: brand.color } : null,
    note: link.note,
    expiresAt: link.expiresAt.toISOString(),
    platforms: platformInfos()
      .filter((p) => link.platforms.includes(p.id))
      .map((p) => ({ id: p.id, name: p.name, connect: p.connect, setupOk: p.setupOk, oauthLogin: p.oauthLogin, fields: p.fields, guide: p.guide })),
  });
}

/** A client adds a token-based account (e.g. Bluesky) through their link. */
export async function POST(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const { token } = await ctx.params;
  const link = await findConnectLink(token);
  if (!link) return Response.json({ error: "লিংকটি আর চালু নেই" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { platform?: string; values?: Record<string, unknown> };
  if (!isPlatformId(body.platform) || !link.platforms.includes(body.platform)) {
    return Response.json({ error: "এই লিংক দিয়ে এই প্ল্যাটফর্ম যুক্ত করা যাবে না" }, { status: 400 });
  }
  const r = await connectWithToken(body.platform, body.values ?? {}, { brandId: link.brandId, userId: null });
  if ("error" in r) return Response.json({ error: r.error }, { status: 400 });
  await markLinkUsed(link.id);
  await audit("account.connected", { email: "client-link", target: body.platform, details: { account: r.name, via: "client link" } });
  return Response.json({ name: r.name });
}
