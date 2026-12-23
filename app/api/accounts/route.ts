import { connectWithToken, getBrand, listAccounts } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { isPlatformId } from "@/lib/types";

/** Connected accounts (no tokens). */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  return Response.json({ accounts: await listAccounts() });
}

/** Add a token-based account. Body: { platform, brandId?, values: { accessToken, … } } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { platform?: string; brandId?: string; values?: Record<string, unknown> };
  if (!isPlatformId(body.platform)) return Response.json({ error: "প্ল্যাটফর্ম বেছে নিন" }, { status: 400 });
  const brandId = isUuid(body.brandId) && (await getBrand(body.brandId)) ? body.brandId : null;
  const r = await connectWithToken(body.platform, body.values ?? {}, { brandId, userId: auth.id });
  if ("error" in r) {
    await audit("account.connect_failed", { user: auth, target: body.platform, details: { error: r.error } });
    return Response.json({ error: r.error }, { status: 400 });
  }
  await audit("account.connected", { user: auth, target: body.platform, details: { account: r.name } });
  return Response.json({ id: r.id, accounts: await listAccounts() });
}
