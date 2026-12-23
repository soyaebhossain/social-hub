import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { rejectCrossSite } from "@/lib/http";
import { mailReady } from "@/lib/mail";
import { buildReport, emailReport } from "@/lib/report";

const DAYS = [7, 30, 90];
const pick = (v: unknown) => (DAYS.includes(Number(v)) ? Number(v) : 30);

/** The report as data (?days=7|30|90). */
export async function GET(request: Request) {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const days = pick(new URL(request.url).searchParams.get("days"));
  return Response.json({ report: await buildReport(days), canEmail: mailReady() });
}

/** E-mail it. Body: { days, to: "me" | "team" } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const b = (await request.json().catch(() => ({}))) as { days?: number; to?: string };
  const team = b.to === "team";
  if (team) {
    const admin = await requireUser("post.approve");
    if (admin instanceof Response) return admin;
  }
  try {
    const sent = await emailReport(pick(b.days), team ? undefined : auth.email);
    await audit("report.sent", { user: auth, details: { days: pick(b.days), to: team ? "team" : "me", sent } });
    return Response.json({ sent });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
