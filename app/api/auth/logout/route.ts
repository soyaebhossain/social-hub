import { audit } from "@/lib/audit";
import { currentUser, destroySession } from "@/lib/auth/session";
import { rejectCrossSite } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const user = await currentUser();
  await destroySession();
  if (user) await audit("auth.logout", { user });
  return Response.json({ ok: true });
}
