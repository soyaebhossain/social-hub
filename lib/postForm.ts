import { and, eq, inArray } from "drizzle-orm";
import { getBrand, listAccounts } from "./accounts";
import { isUuid } from "./auth/validate";
import { getDb, schema } from "./db";
import { checkUpload } from "./media";
import type { PostContent } from "./posts";
import { parseScheduledAt } from "./schedule";
import type { PlatformId } from "./types";

export interface ParsedPost extends PostContent {
  files: File[];
  library: (typeof schema.mediaAssets.$inferSelect)[];
  keepMedia: string[];
  action: "draft" | "submit";
}

const MAX_TAGS = 10;

export function parseTags(raw: FormDataEntryValue[]): string[] {
  const out = new Set<string>();
  for (const v of raw) {
    for (const t of String(v).split(",")) {
      const tag = t.trim().replace(/^#/, "").toLowerCase().slice(0, 30);
      if (tag) out.add(tag);
    }
  }
  return [...out].slice(0, MAX_TAGS);
}

/**
 * Read and check the composer form (used by create and by full edit).
 * Drafts may be incomplete; submitting needs at least one account and some content.
 */
export async function parsePostForm(form: FormData): Promise<ParsedPost | { error: string }> {
  const action = form.get("action") === "draft" ? "draft" : "submit";
  const caption = String(form.get("caption") ?? "").slice(0, 70_000);
  const title = String(form.get("title") ?? "").trim().slice(0, 300);
  const firstComment = String(form.get("firstComment") ?? "").trim().slice(0, 2000);
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  for (const f of files) {
    const bad = checkUpload(f);
    if (bad) return { error: bad };
  }

  // accounts
  const wanted = [...new Set(form.getAll("accounts").map(String))];
  const all = await listAccounts();
  const accounts = all.filter((a) => wanted.includes(a.id)).map((a) => ({ id: a.id, platform: a.platform, name: a.name }));
  if (accounts.length !== wanted.length) return { error: "একটি অ্যাকাউন্ট আর নেই — পাতা রিফ্রেশ করে আবার বেছে নিন" };

  const platforms = new Set<PlatformId>(accounts.map((a) => a.platform));
  const overrides: Partial<Record<PlatformId, string>> = {};
  for (const p of platforms) {
    const o = form.get(`override_${p}`);
    if (typeof o === "string" && o.trim()) overrides[p] = o.slice(0, 70_000);
  }

  // media library picks
  const libIds = [...new Set(form.getAll("libraryIds").map(String))].filter(isUuid);
  const db = await getDb();
  const library = libIds.length ? await db.select().from(schema.mediaAssets).where(inArray(schema.mediaAssets.id, libIds)) : [];
  const keepMedia = form.getAll("keepMedia").map(String);

  const sched = parseScheduledAt(form.get("scheduledAt"));
  if ("error" in sched) return { error: sched.error };

  const brandRaw = String(form.get("brandId") ?? "");
  const brandId = isUuid(brandRaw) && (await getBrand(brandRaw)) ? brandRaw : null;

  const assignRaw = String(form.get("assignedTo") ?? "");
  let assignedTo: string | null = null;
  if (assignRaw) {
    if (!isUuid(assignRaw)) return { error: "যাকে দায়িত্ব দেবেন তাকে পাওয়া যায়নি" };
    const [u] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.id, assignRaw), eq(schema.users.isActive, true)));
    if (!u) return { error: "যাকে দায়িত্ব দেবেন তাকে পাওয়া যায়নি" };
    assignedTo = u.id;
  }

  const repeatRaw = Number(form.get("repeatDays") ?? 0);
  const repeatDays = Number.isInteger(repeatRaw) && repeatRaw >= 1 && repeatRaw <= 365 ? repeatRaw : null;
  if (repeatDays && !sched.at) return { error: "বারবার পোস্টের জন্য প্রথমবারের সময় (শিডিউল) দিন" };

  if (action === "submit") {
    if (!accounts.length) return { error: "অন্তত একটি অ্যাকাউন্ট বেছে নিন" };
    if (!caption.trim() && !files.length && !library.length && !keepMedia.length) {
      return { error: "ক্যাপশন বা ফাইল — অন্তত একটা দিন" };
    }
  }

  return {
    action,
    title,
    caption,
    firstComment,
    overrides,
    accounts,
    files,
    library,
    keepMedia,
    scheduledAt: sched.at,
    brandId,
    assignedTo,
    tags: parseTags(form.getAll("tags")),
    repeatDays,
  };
}
