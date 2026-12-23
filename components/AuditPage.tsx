"use client";

import { useEffect, useState } from "react";
import { useCan } from "./AppShell";
import { api, ErrorBox } from "./ui";
import { loc } from "./meta";

interface Log {
  id: number;
  userEmail: string | null;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

const LABELS: Record<string, string> = {
  "auth.setup": "প্রথম Admin তৈরি",
  "auth.login": "লগইন",
  "auth.login_failed": "ব্যর্থ লগইন চেষ্টা",
  "auth.logout": "লগআউট",
  "team.invite": "আমন্ত্রণ পাঠানো",
  "team.invite_revoked": "আমন্ত্রণ বাতিল",
  "team.join": "টিমে যোগদান",
  "team.role_changed": "Role পরিবর্তন",
  "team.deactivated": "সদস্য নিষ্ক্রিয়",
  "team.reactivated": "সদস্য সক্রিয়",
  "account.connected": "অ্যাকাউন্ট কানেক্ট",
  "account.connect_failed": "কানেক্ট ব্যর্থ",
  "account.disconnected": "অ্যাকাউন্ট ডিসকানেক্ট",
  "account.updated": "অ্যাকাউন্ট সেটিংস বদল",
  "brand.created": "ব্র্যান্ড তৈরি",
  "brand.updated": "ব্র্যান্ড বদল",
  "brand.deleted": "ব্র্যান্ড মোছা",
  "connect_link.created": "ক্লায়েন্ট লিংক তৈরি",
  "connect_link.revoked": "ক্লায়েন্ট লিংক বন্ধ",
  "apikey.created": "API key তৈরি",
  "apikey.revoked": "API key বন্ধ",
  "webhook.created": "Webhook যোগ",
  "webhook.updated": "Webhook বদল",
  "webhook.deleted": "Webhook মোছা",
  "media.uploaded": "লাইব্রেরিতে আপলোড",
  "media.deleted": "লাইব্রেরি থেকে মোছা",
  "inbox.reply": "ইনবক্সে উত্তর",
  "analytics.refresh": "অ্যানালিটিক্স হালনাগাদ",
  "ai.caption": "AI দিয়ে লেখা",
  "ai.image": "AI দিয়ে ছবি",
  "post.draft": "ড্রাফট সেভ",
  "post.created": "পোস্ট তৈরি",
  "post.submitted": "অনুমোদনের জন্য পাঠানো",
  "post.approved": "পোস্ট অনুমোদিত",
  "post.rejected": "পোস্ট প্রত্যাখ্যাত",
  "post.edited": "পোস্ট এডিট",
  "post.cancelled": "পোস্ট বাতিল",
  "post.comment": "মন্তব্য",
  "post.published": "পাবলিশ সফল",
  "post.failed": "পাবলিশ ব্যর্থ",
  "post.retry": "আবার চেষ্টা",
  "settings.changed": "সেটিংস পরিবর্তন",
};

const BAD = new Set(["auth.login_failed", "post.failed", "account.connect_failed", "team.deactivated", "post.rejected"]);

function summary(d: Record<string, unknown> | null) {
  if (!d) return "";
  return Object.entries(d)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}

export default function AuditPage() {
  const allowed = useCan("audit.view");
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (allowed) api<{ logs: Log[] }>("/api/audit").then((d) => setLogs(d.logs), (e: Error) => setError(e.message));
  }, [allowed]);

  const shown = (logs ?? []).filter((l) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return [l.userEmail, l.action, LABELS[l.action], l.target, summary(l.details)].some((s) => s?.toLowerCase().includes(q));
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">অডিট লগ</h1>
          <p className="text-sm text-slate-500">কে, কখন, কী করেছে — সর্বশেষ ৩০০টি ঘটনা</p>
        </div>
        {allowed && (
          <input
            placeholder="খুঁজুন (ইমেইল, কাজ, প্ল্যাটফর্ম…)"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-72 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
        )}
      </div>
      <ErrorBox text={allowed ? error : "এই পেজ শুধু Admin ও Manager দেখতে পারেন"} />
      {allowed && logs === null && !error && <p className="text-slate-400">লোড হচ্ছে…</p>}
      {logs && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">সময়</th>
                <th className="px-4 py-2 font-medium">কে</th>
                <th className="px-4 py-2 font-medium">কাজ</th>
                <th className="px-4 py-2 font-medium">বিস্তারিত</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">
                    {new Date(l.createdAt).toLocaleString(loc())}
                  </td>
                  <td className="px-4 py-2">
                    <div>{l.userEmail ?? "—"}</div>
                    {l.ip && <div className="text-xs text-slate-400">{l.ip}</div>}
                  </td>
                  <td className={`whitespace-nowrap px-4 py-2 font-medium ${BAD.has(l.action) ? "text-rose-600" : ""}`}>
                    {LABELS[l.action] ?? l.action}
                  </td>
                  <td className="max-w-md break-words px-4 py-2 text-xs text-slate-600">
                    {l.target && <span className="font-mono">{l.target}</span>}
                    {l.target && l.details && " · "}
                    {summary(l.details)}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                    কিছু পাওয়া যায়নি
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
