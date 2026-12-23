"use client";

import { useEffect, useState } from "react";
import type { MediaAsset } from "@/lib/types";
import { bn } from "./meta";
import { api, cx } from "./ui";

/** Choose files from the shared media library (modal). */
export function LibraryPicker({ onPick, onClose }: { onPick: (a: MediaAsset[]) => void; onClose: () => void }) {
  const [assets, setAssets] = useState<MediaAsset[] | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const t = setTimeout(() => {
      api<{ assets: MediaAsset[] }>(`/api/library?q=${encodeURIComponent(q)}`).then((d) => setAssets(d.assets), () => setAssets([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="মিডিয়া লাইব্রেরি">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3">
          <h2 className="font-semibold">মিডিয়া লাইব্রেরি</h2>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="নাম দিয়ে খুঁজুন" className={`${cx.input} max-w-xs`} aria-label="খুঁজুন" />
          <button onClick={onClose} className="ml-auto text-slate-500" aria-label="বন্ধ">
            ✕
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto p-5">
          {assets === null && <p className="text-sm text-slate-400">লোড হচ্ছে…</p>}
          {assets?.length === 0 && <p className="text-sm text-slate-400">লাইব্রেরি খালি — কম্পোজারে ফাইল দিলে বা লাইব্রেরি পাতায় আপলোড করলে এখানে আসবে।</p>}
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {assets?.map((a) => {
              const on = picked.includes(a.id);
              return (
                <button
                  key={a.id}
                  onClick={() => toggle(a.id)}
                  aria-pressed={on}
                  className={`relative aspect-square overflow-hidden rounded-lg bg-slate-100 ring-offset-2 ${on ? "ring-2 ring-indigo-500" : ""}`}
                  title={a.originalName}
                >
                  {a.mime.startsWith("video/") ? (
                    <video src={`/api/library/${a.id}`} className="h-full w-full object-cover" muted preload="metadata" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/library/${a.id}`} alt={a.originalName} className="h-full w-full object-cover" loading="lazy" />
                  )}
                  {on && <span className="absolute right-1 top-1 rounded-full bg-indigo-600 px-1.5 text-xs text-white">{bn(picked.indexOf(a.id) + 1)}</span>}
                  {a.source === "ai" && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">AI</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
          <button onClick={onClose} className={cx.ghost}>
            থাক
          </button>
          <button
            onClick={() => onPick(picked.map((id) => assets!.find((a) => a.id === id)!).filter(Boolean))}
            disabled={!picked.length}
            className={cx.btn}
          >
            {bn(picked.length)}টি যোগ করুন
          </button>
        </div>
      </div>
    </div>
  );
}
