import { findConnectLink, startOAuth } from "@/lib/oauthFlow";
import { isPlatformId } from "@/lib/types";

/** Public: a client starts connecting an OAuth platform from their link. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string; platform: string }> }) {
  const { token, platform } = await ctx.params;
  const link = await findConnectLink(token);
  if (!link) return new Response("এই লিংক আর চালু নেই", { status: 404 });
  if (!isPlatformId(platform) || !link.platforms.includes(platform)) return new Response("Not allowed", { status: 400 });
  return startOAuth(platform, { brandId: link.brandId, linkToken: token });
}
