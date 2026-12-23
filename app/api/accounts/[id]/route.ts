import { deleteAccount, getAccountInfo, getBrand, listAccounts, updateAccount } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Body: { brandId?: string | null, settings?: { board: "…" } } */
export async function PATCH(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const acc = isUuid(id) ? await getAccountInfo(id) : undefined;
  if (!acc) return Response.json({ error: "অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { brandId?: string | null; settings?: Record<string, string> };
  let brandId: string | null | undefined;
  if (body.brandId === null || body.brandId === "") brandId = null;
  else if (body.brandId !== undefined) {
    if (!isUuid(body.brandId) || !(await getBrand(body.brandId))) return Response.json({ error: "ব্র্যান্ড পাওয়া যায়নি" }, { status: 400 });
    brandId = body.brandId;
  }
  await updateAccount(id, { brandId, settings: body.settings });
  await audit("account.updated", { user: auth, target: acc.platform, details: { account: acc.name, brandId, settings: body.settings } });
  return Response.json({ accounts: await listAccounts() });
}

/** Remove the account and its stored tokens. */
export async function DELETE(request: Request, ctx: Ctx) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("accounts.manage");
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const acc = isUuid(id) ? await getAccountInfo(id) : undefined;
  if (!acc) return Response.json({ error: "অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 });
  const r = await deleteAccount(id);
  if (r === "env") return Response.json({ error: "এই অ্যাকাউন্ট .env ফাইল থেকে এসেছে — সরাতে .env থেকে মান মুছে অ্যাপ আবার চালু করুন" }, { status: 400 });
  await audit("account.disconnected", { user: auth, target: acc.platform, details: { account: acc.name } });
  return Response.json({ accounts: await listAccounts() });
}
