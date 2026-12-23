import { randomUUID } from "crypto";
import { listAccounts } from "@/lib/accounts";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/session";
import { csvObjects, parseLocalDateTime } from "@/lib/csv";
import { rejectCrossSite } from "@/lib/http";
import { adapters } from "@/lib/platforms";
import { parseTags } from "@/lib/postForm";
import { createPost, getPost } from "@/lib/posts";
import { afterSave } from "@/lib/postSave";
import { getSettings } from "@/lib/settings";
import { DRAFT, statusAfterEdit } from "@/lib/workflow";

const MAX_ROWS = 200;

interface Row {
  line: number;
  caption: string;
  title: string;
  at: string | null;
  accounts: string[];
  tags: string[];
  firstComment: string;
  repeatDays: number | null;
  error?: string;
}

/**
 * Bulk-create posts from a CSV file (form field "file").
 * Columns: caption, date (2026-12-20 19:30), accounts (names or platforms, split by |),
 * title, tags, first_comment, repeat_days. ?dry=1 only checks and returns the rows.
 */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const dry = new URL(request.url).searchParams.get("dry") === "1";

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "CSV ফাইল দিন" }, { status: 400 });
  if (file.size > 2 * 1024 * 1024) return Response.json({ error: "CSV ফাইল ২ MB-এর বেশি" }, { status: 400 });
  const records = csvObjects(await file.text());
  if (!records.length) return Response.json({ error: "ফাইলে কোনো সারি নেই (প্রথম সারিতে কলামের নাম থাকতে হবে)" }, { status: 400 });
  if (records.length > MAX_ROWS) return Response.json({ error: `একবারে সর্বোচ্চ ${MAX_ROWS}টি সারি` }, { status: 400 });
  if (!("caption" in records[0])) return Response.json({ error: "\"caption\" কলাম পাওয়া যায়নি" }, { status: 400 });

  const all = (await listAccounts()).filter((a) => a.ready);
  const find = (key: string) => {
    const k = key.trim().toLowerCase();
    if (!k) return [];
    const byName = all.filter((a) => a.name.toLowerCase() === k || a.id === k);
    if (byName.length) return byName;
    return all.filter((a) => a.platform === k || adapters[a.platform].name.toLowerCase() === k);
  };

  const rows: Row[] = records.map((r, i) => {
    const row: Row = {
      line: i + 2,
      caption: (r.caption ?? "").slice(0, 70_000),
      title: (r.title ?? "").slice(0, 300),
      at: null,
      accounts: [],
      tags: parseTags([r.tags ?? ""]),
      firstComment: (r.first_comment ?? "").slice(0, 2000),
      repeatDays: null,
    };
    const when = parseLocalDateTime(r.date ?? r.scheduled_at ?? r.time ?? "");
    if (when === undefined) row.error = "তারিখ পড়া যায়নি (যেমন 2026-12-20 19:30)";
    else if (when && when.getTime() < Date.now()) row.error = "সময়টা পেরিয়ে গেছে";
    else row.at = when?.toISOString() ?? null;
    const wanted = (r.accounts ?? r.account ?? "").split(/[|]/).map((s) => s.trim()).filter(Boolean);
    for (const w of wanted) {
      const hit = find(w);
      if (!hit.length) row.error ??= `"${w}" নামে প্রস্তুত অ্যাকাউন্ট নেই`;
      for (const a of hit) if (!row.accounts.includes(a.id)) row.accounts.push(a.id);
    }
    const rep = Number(r.repeat_days || 0);
    if (rep) {
      if (!Number.isInteger(rep) || rep < 1 || rep > 365) row.error ??= "repeat_days ১–৩৬৫ হতে হবে";
      else if (!row.at) row.error ??= "বারবার পোস্টের জন্য তারিখ দিন";
      else row.repeatDays = rep;
    }
    if (!row.caption.trim()) row.error ??= "ক্যাপশন খালি";
    for (const id of row.accounts) {
      const a = all.find((x) => x.id === id)!;
      if (row.caption.length > adapters[a.platform].limits.maxChars) row.error ??= `${adapters[a.platform].name}-এর অক্ষরসীমা পেরিয়েছে`;
      if (adapters[a.platform].limits.requires) row.error ??= `${adapters[a.platform].name}-এ ছবি/ভিডিও লাগে — CSV দিয়ে শুধু লেখা যায়`;
    }
    return row;
  });

  const ok = rows.filter((r) => !r.error);
  const accountName = (id: string) => all.find((a) => a.id === id);
  if (dry) {
    return Response.json({
      rows: rows.map((r) => ({ ...r, accountNames: r.accounts.map((id) => accountName(id)?.name ?? id) })),
      valid: ok.length,
    });
  }

  const { approvalRequired } = await getSettings();
  const created: string[] = [];
  for (const r of ok) {
    // rows without accounts become drafts to finish in the composer
    const workflow = r.accounts.length ? statusAfterEdit(auth, approvalRequired) : DRAFT;
    const id = randomUUID();
    await createPost({
      id,
      title: r.title,
      caption: r.caption,
      overrides: {},
      accounts: r.accounts.map((aid) => {
        const a = accountName(aid)!;
        return { id: a.id, platform: a.platform, name: a.name };
      }),
      scheduledAt: r.at ? new Date(r.at) : null,
      brandId: null,
      assignedTo: null,
      tags: r.tags,
      firstComment: r.firstComment,
      repeatDays: r.repeatDays,
      media: [],
      clientKey: null,
      createdBy: auth.id,
      // unscheduled rows wait as drafts so a CSV never posts everything at once by accident
      status: r.at ? workflow.status : "draft",
    });
    created.push(id);
    const post = await getPost(id);
    if (post) await afterSave(post, auth);
  }
  await audit("post.imported", { user: auth, details: { file: file.name, created: created.length, skipped: rows.length - ok.length } });
  return Response.json({ created: created.length, skipped: rows.length - ok.length, rows });
}
