import { eq, sql } from "drizzle-orm";
import { accountCtx, listAccounts } from "./accounts";
import { getDb, schema } from "./db";
import { notifyWho } from "./notify";
import { adapters } from "./platforms";
import { keepThreadsAlive } from "./platforms/threads";

const KEY = "health:lastRun";
const DAY = 86_400_000;

/**
 * Once a day: renew Threads tokens that nobody used lately, and warn the people who manage
 * accounts about any connection that has stopped working or will stop within a week —
 * so posts don't fail silently.
 */
export async function checkAccountHealth(force = false) {
  const db = await getDb();
  const [last] = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY));
  if (!force && last && Date.now() - new Date(String(last.value)).getTime() < DAY) return;
  await db
    .insert(schema.settings)
    .values({ key: KEY, value: new Date().toISOString() })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: new Date().toISOString(), updatedAt: sql`now()` } });

  const accounts = await listAccounts();
  for (const a of accounts.filter((x) => x.platform === "threads" && x.source !== "env")) {
    try {
      const ctx = await accountCtx(a.id);
      if (ctx) await keepThreadsAlive(ctx);
    } catch (e) {
      console.error("[health] threads refresh failed", a.id, e);
    }
  }

  const fresh = await listAccounts();
  const broken = fresh.filter((a) => !a.ready && a.note?.includes("মেয়াদ"));
  const soon = fresh.filter((a) => a.expiringSoon);
  if (!broken.length && !soon.length) return;
  const label = (a: (typeof fresh)[number]) => `${a.name} (${adapters[a.platform].name})`;
  const body = [
    broken.length ? `কাজ করছে না: ${broken.map(label).join(", ")}` : "",
    soon.length ? `৭ দিনের মধ্যে মেয়াদ শেষ: ${soon.map(label).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  await notifyWho("accounts.manage", {
    kind: "account.health",
    title: "অ্যাকাউন্ট আবার Connect করতে হবে",
    body,
    link: "/accounts",
  });
}
