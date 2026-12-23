import { desc } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { isUuid } from "@/lib/auth/validate";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

/** Saved captions and hashtag sets, shared by the whole team. */
export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db.select().from(schema.templates).orderBy(desc(schema.templates.createdAt)).limit(300);
  return Response.json({
    templates: rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, body: r.body, brandId: r.brandId, createdAt: r.createdAt.toISOString() })),
  });
}

/** Body: { kind: "caption" | "hashtags", name, body, brandId? } */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = b.kind === "hashtags" ? "hashtags" : b.kind === "caption" ? "caption" : null;
  const name = String(b.name ?? "").trim().slice(0, 80);
  let body = String(b.body ?? "").slice(0, 10_000);
  if (!kind) return Response.json({ error: "ধরন ঠিক নেই" }, { status: 400 });
  if (!name) return Response.json({ error: "একটা নাম দিন" }, { status: 400 });
  if (kind === "hashtags") {
    // keep only #words, one space apart
    const tags = [...new Set(body.split(/[\s,]+/).map((t) => t.trim().replace(/^#*/, "")).filter(Boolean))].slice(0, 60);
    body = tags.map((t) => `#${t}`).join(" ");
  }
  if (!body.trim()) return Response.json({ error: "লেখা খালি" }, { status: 400 });
  const brandId = isUuid(b.brandId) ? (b.brandId as string) : null;
  const db = await getDb();
  const [row] = await db.insert(schema.templates).values({ kind, name, body, brandId, createdBy: auth.id }).returning();
  await audit("template.created", { user: auth, target: row.id, details: { kind, name } });
  return Response.json({ template: { id: row.id, kind, name, body, brandId, createdAt: row.createdAt.toISOString() } });
}
