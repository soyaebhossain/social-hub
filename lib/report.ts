import { eq, sql } from "drizzle-orm";
import { can } from "./auth/permissions";
import { getDb, schema } from "./db";
import { appUrl } from "./http";
import { mailReady, sendMail } from "./mail";
import { adapters } from "./platforms";
import { isPlatformId } from "./types";

export interface Report {
  days: number;
  from: string;
  to: string;
  totals: { posts: number; likes: number; comments: number; shares: number; views: number; failed: number };
  previous: { posts: number; likes: number; comments: number; shares: number; views: number };
  byPlatform: { platform: string; name: string; posts: number; likes: number; comments: number; shares: number; views: number }[];
  top: { postId: string; platform: string; accountName: string; url: string | null; label: string; likes: number; comments: number; shares: number; views: number }[];
}

const n = (k: string) => sql.raw(`coalesce((j.metrics->>'${k}')::bigint, 0)`);
const num = (v: unknown) => Number(v ?? 0);

/** Engagement summary for the last N days, with the N days before it for comparison. */
export async function buildReport(days: number): Promise<Report> {
  const db = await getDb();
  const sums = sql`count(*)::int AS posts, sum(${n("likes")})::int AS likes, sum(${n("comments")})::int AS comments,
    sum(${n("shares")})::int AS shares, sum(${n("views")})::int AS views`;
  const period = sql`j.status = 'success' AND j.published_at > now() - make_interval(days => ${days})`;
  const [cur, prev, failed, byPlatform, top] = await Promise.all([
    db.execute(sql`SELECT ${sums} FROM publish_jobs j WHERE ${period}`),
    db.execute(sql`SELECT ${sums} FROM publish_jobs j WHERE j.status = 'success'
      AND j.published_at > now() - make_interval(days => ${days * 2}) AND j.published_at <= now() - make_interval(days => ${days})`),
    db.execute(sql`SELECT count(*)::int AS n FROM publish_jobs j WHERE j.status = 'failed' AND j.updated_at > now() - make_interval(days => ${days})`),
    db.execute(sql`SELECT j.platform, ${sums} FROM publish_jobs j WHERE ${period} GROUP BY 1 ORDER BY 2 DESC`),
    db.execute(sql`SELECT j.post_id AS "postId", j.platform, j.account_name AS "accountName", j.url,
        left(coalesce(nullif(p.title, ''), p.caption), 120) AS label,
        ${n("likes")}::int AS likes, ${n("comments")}::int AS comments, ${n("shares")}::int AS shares, ${n("views")}::int AS views
      FROM publish_jobs j JOIN posts p ON p.id = j.post_id WHERE ${period}
      ORDER BY (${n("likes")} + 2 * ${n("comments")} + 3 * ${n("shares")}) DESC, j.published_at DESC LIMIT 10`),
  ]);
  const row = (r: Record<string, unknown> | undefined) => ({
    posts: num(r?.posts),
    likes: num(r?.likes),
    comments: num(r?.comments),
    shares: num(r?.shares),
    views: num(r?.views),
  });
  return {
    days,
    from: new Date(Date.now() - days * 86_400_000).toISOString(),
    to: new Date().toISOString(),
    totals: { ...row(cur.rows[0] as Record<string, unknown>), failed: num((failed.rows[0] as Record<string, unknown>)?.n) },
    previous: row(prev.rows[0] as Record<string, unknown>),
    byPlatform: (byPlatform.rows as Record<string, unknown>[]).map((r) => ({
      platform: String(r.platform),
      name: isPlatformId(r.platform) ? adapters[r.platform].name : String(r.platform),
      ...row(r),
    })),
    top: (top.rows as Record<string, unknown>[]).map((r) => ({
      postId: String(r.postId),
      platform: String(r.platform),
      accountName: String(r.accountName ?? ""),
      url: (r.url as string | null) ?? null,
      label: String(r.label ?? ""),
      likes: num(r.likes),
      comments: num(r.comments),
      shares: num(r.shares),
      views: num(r.views),
    })),
  };
}

const bnNum = (x: number) => x.toLocaleString("bn-BD");
const change = (cur: number, prev: number) => (prev ? ` (${cur >= prev ? "▲" : "▼"} ${bnNum(Math.round((Math.abs(cur - prev) / prev) * 100))}%)` : "");

/** The report as plain text, for e-mail. */
export function reportText(r: Report) {
  const t = r.totals;
  const lines = [
    `গত ${bnNum(r.days)} দিনের সারাংশ`,
    "",
    `পোস্ট: ${bnNum(t.posts)}${change(t.posts, r.previous.posts)}`,
    `লাইক: ${bnNum(t.likes)}${change(t.likes, r.previous.likes)}`,
    `মন্তব্য: ${bnNum(t.comments)}${change(t.comments, r.previous.comments)}`,
    `শেয়ার: ${bnNum(t.shares)}${change(t.shares, r.previous.shares)}`,
    `ভিউ: ${bnNum(t.views)}${change(t.views, r.previous.views)}`,
    t.failed ? `ব্যর্থ: ${bnNum(t.failed)}` : "",
    "",
    r.byPlatform.length ? "প্ল্যাটফর্ম অনুযায়ী:" : "",
    ...r.byPlatform.map((p) => `• ${p.name}: ${bnNum(p.posts)} পোস্ট, ${bnNum(p.likes)} লাইক, ${bnNum(p.comments)} মন্তব্য`),
    "",
    r.top.length ? "সেরা পোস্ট:" : "",
    ...r.top.slice(0, 5).map((p, i) => `${bnNum(i + 1)}. ${p.label.replace(/\s+/g, " ").slice(0, 70)} — ${bnNum(p.likes)} লাইক (${p.accountName})`),
  ];
  return lines.filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

/** E-mail the report to every active Admin/Manager who has e-mail alerts on. Returns how many got it. */
export async function emailReport(days = 7, onlyTo?: string): Promise<number> {
  if (!mailReady()) throw new Error("ই-মেইল সেটআপ করা নেই (SMTP_* আর MAIL_FROM)");
  const db = await getDb();
  const users = await db.select().from(schema.users).where(eq(schema.users.isActive, true));
  const to = onlyTo ? [onlyTo] : users.filter((u) => u.emailAlerts && can(u.role, "post.approve")).map((u) => u.email);
  if (!to.length) return 0;
  const r = await buildReport(days);
  await sendMail(to, `Social Hub — গত ${bnNum(days)} দিনের রিপোর্ট`, reportText(r), { label: "পুরো রিপোর্ট দেখুন", url: `${appUrl()}/reports?days=${days}` });
  return to.length;
}

const KEY = "report:lastSent";

/** Worker: every Monday after 9:00 (server time) send last week's report, once. */
export async function weeklyReport() {
  if (!mailReady()) return;
  const now = new Date();
  if (now.getDay() !== 1 || now.getHours() < 9) return;
  const db = await getDb();
  const today = now.toISOString().slice(0, 10);
  const [last] = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY));
  if (last?.value === today) return;
  await db
    .insert(schema.settings)
    .values({ key: KEY, value: today })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: today, updatedAt: sql`now()` } });
  const sent = await emailReport(7);
  if (sent) console.log(`[report] weekly report sent to ${sent}`);
}
