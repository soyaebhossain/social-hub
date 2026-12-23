import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { rejectCrossSite } from "@/lib/http";
import { alertChannels } from "@/lib/alerts";
import { cleanSlots, getSettings, updateSettings, type AppSettings } from "@/lib/settings";

export async function GET() {
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  return Response.json({ settings: await getSettings(), channels: alertChannels() });
}

const BOOLS = ["approvalRequired", "autoRetry", "utmEnabled", "alertEmail", "alertSlack", "alertTelegram"] as const;

/** Admins only. Body: any of the AppSettings fields. */
export async function PATCH(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Partial<AppSettings> = {};
  for (const k of BOOLS) if (typeof body[k] === "boolean") patch[k] = body[k];
  if ("queueSlots" in body) {
    const slots = cleanSlots(body.queueSlots);
    if (!slots) return Response.json({ error: "সময়গুলো HH:MM আকারে দিন" }, { status: 400 });
    patch.queueSlots = slots;
  }
  if (typeof body.utmCampaign === "string") patch.utmCampaign = body.utmCampaign.trim().replace(/[^\w.-]+/g, "-").slice(0, 60);
  if (Object.keys(patch).length === 0) return Response.json({ error: "কিছু বদলানো হয়নি" }, { status: 400 });

  const before = await getSettings();
  await updateSettings(patch, auth.id);
  await audit("settings.changed", { user: auth, details: { before, after: { ...before, ...patch } } });
  return Response.json({ settings: await getSettings(), channels: alertChannels() });
}
