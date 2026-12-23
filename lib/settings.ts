import { sql } from "drizzle-orm";
import { getDb, schema } from "./db";

/** Team-wide settings an Admin can change in the app. */
export interface AppSettings {
  /** Posts by Editors must be approved by a Manager or Admin before they go out. */
  approvalRequired: boolean;
  /** Failed posts are retried automatically (temporary errors only). */
  autoRetry: boolean;
  /** Times of day (HH:MM, server local time) that "add to queue" fills, in order. */
  queueSlots: string[];
  /** Add utm_source / utm_medium / utm_campaign to links in captions when publishing. */
  utmEnabled: boolean;
  /** utm_campaign value; empty = the post's first tag, else "social-hub". */
  utmCampaign: string;
  /** Where to send failure / approval alerts besides the in-app bell (each also needs its env setting). */
  alertEmail: boolean;
  alertSlack: boolean;
  alertTelegram: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  approvalRequired: false,
  autoRetry: true,
  queueSlots: ["09:00", "13:00", "19:00"],
  utmEnabled: false,
  utmCampaign: "",
  alertEmail: true,
  alertSlack: true,
  alertTelegram: true,
};

export { cleanSlots } from "./time";

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const rows = await db.select().from(schema.settings);
  const out: AppSettings = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in out && typeof r.value === typeof out[r.key as keyof AppSettings]) {
      (out as unknown as Record<string, unknown>)[r.key] = r.value;
    }
  }
  return out;
}

export async function updateSettings(patch: Partial<AppSettings>, userId: string) {
  const db = await getDb();
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS) || typeof value !== typeof DEFAULT_SETTINGS[key as keyof AppSettings]) continue;
    await db
      .insert(schema.settings)
      .values({ key, value, updatedBy: userId })
      .onConflictDoUpdate({
        target: schema.settings.key,
        set: { value, updatedBy: userId, updatedAt: sql`now()` },
      });
  }
}
