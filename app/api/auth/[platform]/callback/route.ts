import type { NextRequest } from "next/server";
import { getBrand, saveConnected } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { appUrl } from "@/lib/http";
import { clearFlowCookie, findConnectLink, markLinkUsed, readFlow } from "@/lib/oauthFlow";
import { adapters } from "@/lib/platforms";
import { isPlatformId, type PlatformId } from "@/lib/types";

function back(platform: PlatformId, path: string, query: Record<string, string>) {
  const q = new URLSearchParams({ platform, ...query });
  return new Response(null, { status: 302, headers: { Location: `${appUrl()}${path}?${q}`, "Set-Cookie": clearFlowCookie(platform) } });
}

/** The platform sends the user back here after they allowed (or refused) access. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ platform: string }> }) {
  const { platform } = await ctx.params;
  if (!isPlatformId(platform) || !adapters[platform].oauth) return new Response("Unknown platform", { status: 404 });
  const provider = adapters[platform].oauth!;
  const flow = readFlow(request.cookies.get(`oauth_${platform}`)?.value);

  // Who is connecting: a client through their link, or a signed-in admin.
  const link = flow?.l ? await findConnectLink(flow.l) : undefined;
  const page = flow?.l ? `/connect/${flow.l}` : "/accounts";
  let userId: string | null = null;
  let user: { id: string; email: string } | null = null;
  if (flow?.l) {
    if (!link || !link.platforms.includes(platform)) return back(platform, page, { error: "লিংকের মেয়াদ শেষ বা বাতিল — নতুন লিংক চান" });
  } else {
    const auth = await requireUser("accounts.manage");
    if (auth instanceof Response) return back(platform, page, { error: "শুধু Admin অ্যাকাউন্ট কানেক্ট করতে পারেন" });
    user = auth;
    userId = auth.id;
  }

  const sp = request.nextUrl.searchParams;
  const error = sp.get("error_description") || sp.get("error");
  if (error) return back(platform, page, { error });
  const code = sp.get("code");
  if (!code || !flow || sp.get("state") !== flow.s) {
    return back(platform, page, { error: "নিরাপত্তা যাচাই ব্যর্থ (state মেলেনি) — আবার চেষ্টা করুন" });
  }

  try {
    const got = await provider.handleCallback(code, flow.v);
    const list = Array.isArray(got) ? got : [got];
    const brandId = link ? link.brandId : flow.b && (await getBrand(flow.b)) ? flow.b : undefined;
    for (const conn of list) await saveConnected(platform, "oauth", conn, { brandId, userId });
    if (link) await markLinkUsed(link.id);
    const names = list.map((c) => c.name).join(", ");
    await audit("account.connected", {
      user,
      email: link ? "client-link" : undefined,
      target: platform,
      details: { account: names, via: link ? "client link" : "admin" },
    });
    return back(platform, page, { connected: String(list.length), name: names });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await audit("account.connect_failed", { user, email: link ? "client-link" : undefined, target: platform, details: { error: msg } });
    return back(platform, page, { error: msg });
  }
}
