import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { rejectCrossSite } from "@/lib/http";
import { listNotifications, markRead } from "@/lib/notify";

export async function GET() {
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  return Response.json(await listNotifications(auth.id));
}

/** Mark as read. Body: { ids?: string[] } — without ids, all of them. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown[] };
  const ids = Array.isArray(body.ids) ? body.ids.filter(isUuid) : undefined;
  await markRead(auth.id, ids);
  return Response.json(await listNotifications(auth.id));
}
