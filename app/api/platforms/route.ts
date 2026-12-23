import { listAccounts, listBrands } from "@/lib/accounts";
import { requireUser } from "@/lib/auth/session";
import { platformInfos } from "@/lib/platforms";

/** Everything the composer and the accounts page need: platforms, connected accounts, brands. */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const [accounts, brands] = await Promise.all([listAccounts(), listBrands()]);
  return Response.json({ platforms: platformInfos(), accounts, brands });
}
