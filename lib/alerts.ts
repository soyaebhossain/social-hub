import { inArray } from "drizzle-orm";
import { getDb, schema } from "./db";
import { appUrl } from "./http";
import { mailReady, sendMail } from "./mail";
import { getSettings } from "./settings";

/** Kinds that matter enough to leave the app (e-mail, Slack, Telegram). */
const OUTSIDE_KINDS = new Set(["post.failed", "post.submitted", "post.rejected", "post.assigned", "account.health"]);
/** Kinds posted to the team chat (once, not per person). */
const TEAM_KINDS = new Set(["post.failed", "post.submitted", "account.health"]);

const telegramToken = () => process.env.ALERT_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;

/** Which outside channels are configured on the server (values never leave the server). */
export function alertChannels() {
  return {
    email: mailReady(),
    slack: Boolean(process.env.SLACK_WEBHOOK_URL),
    telegram: Boolean(telegramToken() && process.env.ALERT_TELEGRAM_CHAT_ID),
  };
}

export interface Alert {
  kind: string;
  title: string;
  body?: string;
  link?: string;
}

const full = (link?: string) => (link ? `${appUrl()}${link.startsWith("/") ? link : `/${link}`}` : appUrl());

/** Send an alert outside the app. Never throws — a broken channel must not break posting. */
export async function sendOutside(userIds: string[], a: Alert) {
  if (!OUTSIDE_KINDS.has(a.kind)) return;
  try {
    const s = await getSettings();
    const ch = alertChannels();
    const text = `${a.title}${a.body ? `\n${a.body}` : ""}`;
    const jobs: Promise<unknown>[] = [];

    if (s.alertEmail && ch.email && userIds.length) {
      const db = await getDb();
      const users = await db
        .select({ email: schema.users.email, on: schema.users.emailAlerts, active: schema.users.isActive })
        .from(schema.users)
        .where(inArray(schema.users.id, userIds));
      for (const u of users.filter((x) => x.on && x.active)) {
        jobs.push(sendMail(u.email, a.title, text, { label: "Social Hub-এ দেখুন", url: full(a.link) }));
      }
    }
    if (TEAM_KINDS.has(a.kind)) {
      if (s.alertSlack && ch.slack) {
        jobs.push(
          fetch(process.env.SLACK_WEBHOOK_URL!, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: `*${a.title}*${a.body ? `\n${a.body}` : ""}\n<${full(a.link)}|খুলুন>` }),
            signal: AbortSignal.timeout(10_000),
          }),
        );
      }
      if (s.alertTelegram && ch.telegram) {
        jobs.push(
          fetch(`https://api.telegram.org/bot${telegramToken()}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: process.env.ALERT_TELEGRAM_CHAT_ID, text: `${text}\n${full(a.link)}`, disable_web_page_preview: true }),
            signal: AbortSignal.timeout(10_000),
          }),
        );
      }
    }
    const results = await Promise.allSettled(jobs);
    for (const r of results) if (r.status === "rejected") console.error("[alerts] send failed:", r.reason instanceof Error ? r.reason.message : r.reason);
  } catch (e) {
    console.error("[alerts] failed", e);
  }
}

/** Send a test message to every configured team channel and to one person's e-mail. */
export async function testAlerts(email: string) {
  const ch = alertChannels();
  const out: Record<string, string> = {};
  const msg = "Social Hub থেকে পরীক্ষামূলক বার্তা — এটা পেলে সেটআপ ঠিক আছে ✅";
  const run = async (name: string, ok: boolean, f: () => Promise<unknown>) => {
    if (!ok) return void (out[name] = "সেটআপ করা নেই");
    try {
      const r = await f();
      if (r instanceof Response && !r.ok) throw new Error(`HTTP ${r.status}`);
      out[name] = "পাঠানো হয়েছে";
    } catch (e) {
      out[name] = `যায়নি: ${e instanceof Error ? e.message : e}`;
    }
  };
  await run("email", ch.email, () => sendMail(email, "Social Hub পরীক্ষা", msg));
  await run("slack", ch.slack, () =>
    fetch(process.env.SLACK_WEBHOOK_URL!, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg }), signal: AbortSignal.timeout(10_000) }),
  );
  await run("telegram", ch.telegram, () =>
    fetch(`https://api.telegram.org/bot${telegramToken()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: process.env.ALERT_TELEGRAM_CHAT_ID, text: msg }),
      signal: AbortSignal.timeout(10_000),
    }),
  );
  return out;
}
