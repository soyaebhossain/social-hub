import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { newTotpSecret, otpauthUrl, verifyTotp } from "@/lib/auth/totp";
import { decrypt, encrypt, verifyPassword } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { rejectCrossSite } from "@/lib/http";

async function me(id: string) {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  return u;
}

/** Start turning on 2-step login: a new secret and its QR code (not active until confirmed). */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  if (auth.apiKey) return Response.json({ error: "API key দিয়ে করা যায় না" }, { status: 403 });
  const u = await me(auth.id);
  if (u?.totpEnabled) return Response.json({ error: "২-ধাপের লগইন আগেই চালু" }, { status: 409 });
  const secret = newTotpSecret();
  const db = await getDb();
  await db.update(schema.users).set({ totpSecretEnc: encrypt(secret), totpEnabled: false }).where(eq(schema.users.id, auth.id));
  const url = otpauthUrl(secret, auth.email);
  return Response.json({ secret, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
}

/** Confirm with a code from the app. Body: { code } */
export async function PUT(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  const { code } = (await request.json().catch(() => ({}))) as { code?: string };
  const u = await me(auth.id);
  if (!u?.totpSecretEnc) return Response.json({ error: "আগে QR কোড স্ক্যান করুন" }, { status: 400 });
  if (!verifyTotp(decrypt(u.totpSecretEnc), String(code ?? ""))) return Response.json({ error: "কোড মেলেনি — অ্যাপে এখনকার কোডটা দিন" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.users).set({ totpEnabled: true }).where(eq(schema.users.id, auth.id));
  await audit("auth.2fa_enabled", { user: auth });
  return Response.json({ ok: true });
}

/** Turn it off — needs the password. Body: { password } */
export async function DELETE(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser();
  if (auth instanceof Response) return auth;
  if (auth.apiKey) return Response.json({ error: "API key দিয়ে করা যায় না" }, { status: 403 });
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  const u = await me(auth.id);
  if (!u || !(await verifyPassword(String(password ?? ""), u.passwordHash))) return Response.json({ error: "পাসওয়ার্ড ভুল" }, { status: 400 });
  const db = await getDb();
  await db.update(schema.users).set({ totpEnabled: false, totpSecretEnc: null }).where(eq(schema.users.id, auth.id));
  await audit("auth.2fa_disabled", { user: auth });
  return Response.json({ ok: true });
}
