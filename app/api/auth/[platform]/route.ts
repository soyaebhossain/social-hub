import { getBrand } from "@/lib/accounts";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { startOAuth } from "@/lib/oauthFlow";
import { isPlatformId } from "@/lib/types";

/** Start OAuth for a new account: /api/auth/x?brand=<id>. Admins only. */
export async function GET(request: Request, ctx: { params: Promise<{ platform: string }> }) {
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { platform } = await ctx.params;
  if (!isPlatformId(platform)) return new Response("Unknown platform", { status: 404 });
  const brand = new URL(request.url).searchParams.get("brand");
  const brandId = isUuid(brand) && (await getBrand(brand)) ? brand : null;
  return startOAuth(platform, { brandId });
}
