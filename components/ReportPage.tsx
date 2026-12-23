"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Report } from "@/lib/report";
import { bn, loc } from "./meta";
import { Icon } from "./icons";
import { api, cx, errText } from "./ui";

const METRICS = [
  ["posts", "পোস্ট"],
  ["likes", "লাইক"],
  ["comments", "মন্তব্য"],
  ["shares", "শেয়ার"],
  ["views", "ভিউ"],
] as const;

const day = (iso: string) => new Date(iso).toLocaleDateString(loc(), { day: "numeric", month: "long", year: "numeric" });

/** A clean one-page report: print it (→ Save as PDF) or e-mail it. */
export default function ReportPage({ initialDays }: { initialDays: number }) {
  const [days, setDays] = useState(initialDays);
  const [report, setReport] = useState<Report | null>(null);
  const [canEmail, setCanEmail] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api<{ report: Report; canEmail: boolean }>(`/api/reports?days=${days}`).then(
      (d) => {
        setReport(d.report);
        setCanEmail(d.canEmail);
      },
      (e) => setMsg({ ok: false, text: errText(e) }),
    );
    window.history.replaceState(null, "", `/reports?days=${days}`);
  }, [days]);

  async function email() {
    setSending(true);
    setMsg(null);
    try {
      await api("/api/reports", { method: "POST", json: { days, to: "me" } });
      setMsg({ ok: true, text: "আপনার ই-মেইলে পাঠানো হয়েছে" });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setSending(false);
    }
  }

  const r = report;
  return (
    <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-2 px-4 print:hidden">
        <Link href="/analytics" className={cx.btn2}>
          <Icon name="chevronLeft" size={16} /> অ্যানালিটিক্স
        </Link>
        <div className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={`rounded-md px-3 py-1 text-sm ${days === d ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              {bn(d)} দিন
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {canEmail && (
          <button onClick={email} disabled={sending} className={`${cx.btn2} disabled:opacity-50`}>
            <Icon name="mail" size={16} /> {sending ? "পাঠানো হচ্ছে…" : "ই-মেইলে পাঠান"}
          </button>
        )}
        <button onClick={() => window.print()} className={cx.btn}>
          <Icon name="download" size={16} /> PDF / প্রিন্ট
        </button>
      </div>
      {msg && (
        <p className={`mx-auto mb-4 max-w-3xl rounded-lg px-4 py-2 text-sm print:hidden ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`} role="status">
          {msg.text}
        </p>
      )}

      <article className="mx-auto max-w-3xl rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200 print:max-w-none print:rounded-none print:p-0 print:shadow-none print:ring-0">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <div className="text-sm font-semibold text-indigo-600">Social Hub</div>
            <h1 className="text-2xl font-bold">সোশ্যাল মিডিয়া রিপোর্ট</h1>
            {r && (
              <p className="text-sm text-slate-500">
                {day(r.from)} – {day(r.to)} (গত {bn(r.days)} দিন)
              </p>
            )}
          </div>
        </header>
        {!r && <p className="py-10 text-center text-slate-400">লোড হচ্ছে…</p>}
        {r && (
          <>
            <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {METRICS.map(([k, label]) => {
                const cur = r.totals[k];
                const prev = r.previous[k];
                const pct = prev ? Math.round(((cur - prev) / prev) * 100) : null;
                return (
                  <div key={k} className="rounded-xl border border-slate-200 p-3">
                    <div className="text-xs text-slate-500">{label}</div>
                    <div className="tabular text-2xl font-bold">{bn(cur)}</div>
                    {pct !== null && (
                      <div className={`text-xs font-medium ${pct >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                        {pct >= 0 ? "▲" : "▼"} {bn(Math.abs(pct))}% আগের তুলনায়
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
            {r.totals.failed > 0 && <p className="mb-6 text-sm text-rose-700">এই সময়ে {bn(r.totals.failed)}টি পোস্ট কোনো অ্যাকাউন্টে যায়নি।</p>}

            <section className="mb-8 break-inside-avoid">
              <h2 className="mb-2 font-semibold">প্ল্যাটফর্ম অনুযায়ী</h2>
              {r.byPlatform.length === 0 ? (
                <p className="text-sm text-slate-400">এই সময়ে কোনো পোস্ট নেই</p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 font-medium">প্ল্যাটফর্ম</th>
                      {METRICS.map(([k, l]) => (
                        <th key={k} className="py-2 text-right font-medium">
                          {l}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {r.byPlatform.map((p) => (
                      <tr key={p.platform}>
                        <td className="py-2 font-medium">{p.name}</td>
                        {METRICS.map(([k]) => (
                          <td key={k} className="tabular py-2 text-right">
                            {bn(p[k])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="break-inside-avoid">
              <h2 className="mb-2 font-semibold">সেরা ১০টি পোস্ট</h2>
              {r.top.length === 0 ? (
                <p className="text-sm text-slate-400">এখনো ডেটা নেই</p>
              ) : (
                <ol className="divide-y divide-slate-100 text-sm">
                  {r.top.map((p, i) => (
                    <li key={`${p.postId}-${p.platform}-${i}`} className="flex gap-3 py-2">
                      <span className="w-6 text-slate-400">{bn(i + 1)}.</span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-1">{p.label || "ফাইল-পোস্ট"}</span>
                        <span className="text-xs text-slate-500">{p.accountName}</span>
                      </span>
                      <span className="tabular whitespace-nowrap text-xs text-slate-600">
                        ♥ {bn(p.likes)} · 💬 {bn(p.comments)} · ↗ {bn(p.shares)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <footer className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-400">তৈরি: {new Date().toLocaleString(loc())}</footer>
          </>
        )}
      </article>
    </div>
  );
}
