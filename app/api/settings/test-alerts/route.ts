import { testAlerts } from "@/lib/alerts";
import { requireUser } from "@/lib/auth/session";
import { rejectCrossSite } from "@/lib/http";

/** Send a test message to every configured alert channel (and to the admin's own e-mail). */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  return Response.json({ results: await testAlerts(auth.email) });
}
