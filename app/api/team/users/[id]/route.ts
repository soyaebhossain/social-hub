import { and, count, eq, ne } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { ROLES, type Role } from "@/lib/db/schema";
import { rejectCrossSite } from "@/lib/http";

/** Change a member's role, or deactivate / reactivate them. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;

  const { id } = await ctx.params;
  if (!isUuid(id)) return Response.json({ error: "সদস্য পাওয়া যায়নি" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { role?: string; isActive?: boolean };
  const role = body.role as Role | undefined;
  if (role !== undefined && !ROLES.includes(role)) return Response.json({ error: "ভুল Role" }, { status: 400 });
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    return Response.json({ error: "ভুল মান" }, { status: 400 });
  }

  const db = await getDb();
  const [target] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!target) return Response.json({ error: "সদস্য পাওয়া যায়নি" }, { status: 404 });

  if (id === auth.id && (body.isActive === false || (role && role !== "admin"))) {
    return Response.json({ error: "নিজের Admin অধিকার বা অ্যাকাউন্ট নিজে বন্ধ করা যায় না" }, { status: 400 });
  }

  // Never leave the team without an active Admin.
  const losesAdmin = target.role === "admin" && target.isActive && ((role && role !== "admin") || body.isActive === false);
  if (losesAdmin) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(schema.users)
      .where(and(eq(schema.users.role, "admin"), eq(schema.users.isActive, true), ne(schema.users.id, id)));
    if (n === 0) return Response.json({ error: "অন্তত একজন সক্রিয় Admin থাকতে হবে" }, { status: 400 });
  }

  await db
    .update(schema.users)
    .set({ ...(role ? { role } : {}), ...(body.isActive !== undefined ? { isActive: body.isActive } : {}) })
    .where(eq(schema.users.id, id));

  // Role or status changed: sign them out everywhere so it takes effect immediately.
  if ((role && role !== target.role) || body.isActive === false) {
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  }

  if (role && role !== target.role) {
    await audit("team.role_changed", { user: auth, target: target.email, details: { from: target.role, to: role } });
  }
  if (body.isActive === false && target.isActive) await audit("team.deactivated", { user: auth, target: target.email });
  if (body.isActive === true && !target.isActive) await audit("team.reactivated", { user: auth, target: target.email });

  return Response.json({ ok: true });
}
