"use client";

import { useState } from "react";
import { bn, loc } from "./meta";
import { Icon } from "./icons";
import { api, cx, errText } from "./ui";

interface Row {
  line: number;
  caption: string;
  at: string | null;
  accountNames?: string[];
  tags: string[];
  repeatDays: number | null;
  error?: string;
}

const SAMPLE = `caption,date,accounts,tags,first_comment,repeat_days
"নতুন অফার! ২০% ছাড় 🎉 https://example.com/offer",2026-12-20 19:30,facebook|telegram,offer,,
"সপ্তাহের টিপস: ...",2026-12-21 09:00,telegram,tips,,7
`;

/** Bulk-create posts from a CSV: pick a file, check the rows, then create them. */
export default function ImportCsv({ onClose, onDone }: { onClose: () => void; onDone: (n: number) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(dry: boolean, f = file) {
    if (!f) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", f);
    try {
      const d = await api<{ rows: Row[]; created?: number }>(`/api/posts/import${dry ? "?dry=1" : ""}`, { method: "POST", body: fd });
      if (dry) setRows(d.rows);
      else onDone(d.created ?? 0);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const sampleUrl = `data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + SAMPLE)}`;
  const valid = rows?.filter((r) => !r.error).length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal aria-label="CSV থেকে পোস্ট">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold">CSV থেকে একসাথে অনেক পোস্ট</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="বন্ধ">
            <Icon name="x" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5 text-sm">
          <p className="text-slate-600">
            প্রথম সারিতে কলামের নাম: <code>caption</code> (জরুরি), <code>date</code> (যেমন 2026-12-20 19:30), <code>accounts</code> (অ্যাকাউন্টের নাম বা
            প্ল্যাটফর্ম, | দিয়ে আলাদা), <code>tags</code>, <code>title</code>, <code>first_comment</code>, <code>repeat_days</code>। তারিখ না দিলে বা অ্যাকাউন্ট না দিলে
            পোস্টটা ড্রাফট হয়ে থাকবে।{" "}
            <a href={sampleUrl} download="social-hub-sample.csv" className="font-medium text-indigo-600 hover:underline">
              নমুনা ফাইল নামান
            </a>
          </p>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40">
            <Icon name="upload" />
            {file ? file.name : "CSV ফাইল বেছে নিন"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                setRows(null);
                if (f) void send(true, f);
              }}
            />
          </label>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>}
          {rows && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">সারি</th>
                    <th className="px-3 py-2 font-medium">ক্যাপশন</th>
                    <th className="px-3 py-2 font-medium">কখন</th>
                    <th className="px-3 py-2 font-medium">অ্যাকাউন্ট</th>
                    <th className="px-3 py-2 font-medium">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.line} className={r.error ? "bg-rose-50/60" : ""}>
                      <td className="px-3 py-2 text-slate-400">{bn(r.line)}</td>
                      <td translate="no" className="max-w-64 truncate px-3 py-2">{r.caption}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {r.at ? new Date(r.at).toLocaleString(loc(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "ড্রাফট"}
                        {r.repeatDays ? ` · প্রতি ${bn(r.repeatDays)} দিনে` : ""}
                      </td>
                      <td className="px-3 py-2">{r.accountNames?.join(", ") || "—"}</td>
                      <td className="px-3 py-2">{r.error ? <span className="text-rose-700">{r.error}</span> : <span className="text-emerald-700">ঠিক আছে</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {rows && <span className="mr-auto text-sm text-slate-500">{bn(valid)}টি তৈরি হবে, {bn(rows.length - valid)}টি বাদ যাবে</span>}
          <button onClick={onClose} className={cx.btn2}>
            বাতিল
          </button>
          <button onClick={() => send(false)} disabled={!rows || valid === 0 || busy} className={`${cx.btn} disabled:opacity-50`}>
            {busy ? "হচ্ছে…" : `${bn(valid)}টি পোস্ট তৈরি করুন`}
          </button>
        </div>
      </div>
    </div>
  );
}
