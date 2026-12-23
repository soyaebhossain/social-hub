import { desc, eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { newToken, sha256 } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

const ROLES = ["manager", "editor", "viewer"] as const;

/** Keys other programs use: "Authorization: Bearer shk_…". */
export async function GET() {
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  const db = await getDb();
  const rows = await db
    .select({ k: schema.apiKeys, by: schema.users.name })
    .from(schema.apiKeys)
    .leftJoin(schema.users, eq(schema.apiKeys.createdBy, schema.users.id))
    .orderBy(desc(schema.apiKeys.createdAt));
  return Response.json({
    keys: rows.map(({ k, by }) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      role: k.role,
      createdBy: by ?? undefined,
      createdAt: k.createdAt.toISOString(),
      lastUsedAt: k.lastUsedAt?.toISOString(),
      revoked: Boolean(k.revokedAt),
    })),
  });
}

/** Body: { name, role } → the key is shown once, only its hash is stored. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("team.manage");
  if (auth instanceof Response) return auth;
  if (auth.apiKey) return Response.json({ error: "API key দিয়ে নতুন key বানানো যায় না" }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { name?: unknown; role?: unknown };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  if (!name) return Response.json({ error: "key-এর একটি নাম দিন (যেমন: Website)" }, { status: 400 });
  const role = ROLES.find((r) => r === body.role) ?? "editor";
  const key = `shk_${newToken()}`;
  const db = await getDb();
  const [row] = await db
    .insert(schema.apiKeys)
    .values({ name, role, keyHash: sha256(key), prefix: key.slice(0, 10), createdBy: auth.id })
    .returning({ id: schema.apiKeys.id });
  await audit("apikey.created", { user: auth, target: row.id, details: { name, role } });
  return Response.json({ id: row.id, key });
}
