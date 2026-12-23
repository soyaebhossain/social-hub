"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaAsset } from "@/lib/types";
import { PageHeader, useCan, useMe, usePlatformData } from "./AppShell";
import { bn, fileSize, when } from "./meta";
import { Banner, Empty, api, cx, errText } from "./ui";
import { Icon } from "./icons";

export default function LibraryPage() {
  const me = useMe();
  const canUpload = useCan("post.create");
  const canManageAll = useCan("post.manage_all");
  const { data: pd } = usePlatformData();
  const [assets, setAssets] = useState<MediaAsset[] | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [brand, setBrand] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<MediaAsset | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (kind) p.set("kind", kind);
    if (brand) p.set("brand", brand);
    const d = await api<{ assets: MediaAsset[] }>(`/api/library?${p}`);
    setAssets(d.assets);
  }, [q, kind, brand]);

  useEffect(() => {
    const t = setTimeout(() => void load().catch((e) => setBanner({ kind: "err", text: errText(e) })), 250);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    api<{ image: boolean }>("/api/ai/caption").then((s) => setAiOn(s.image), () => {});
  }, []);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const fd = new FormData();
    for (const f of files) fd.append("files", f);
    if (brand) fd.append("brandId", brand);
    try {
      await api("/api/library", { method: "POST", body: fd });
      await load();
      setBanner({ kind: "ok", text: `${bn(files.length)}টি ফাইল লাইব্রেরিতে যোগ হয়েছে` });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    setBusy(true);
    try {
      await api("/api/ai/image", { method: "POST", json: { prompt, size, brandId: brand } });
      setPrompt("");
      await load();
      setBanner({ kind: "ok", text: "AI ছবি তৈরি হয়ে লাইব্রেরিতে যোগ হয়েছে" });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: MediaAsset) {
    if (!confirm(`“${a.originalName}” লাইব্রেরি থেকে মুছবেন? যেসব পোস্টে আগেই ব্যবহার হয়েছে, সেগুলোতে থেকে যাবে।`)) return;
    try {
      await api(`/api/library/${a.id}`, { method: "DELETE" });
      setOpen(null);
      await load();
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="মিডিয়া লাইব্রেরি"
        subtitle="টিমের সব ছবি ও ভিডিও এক জায়গায় — কম্পোজারে “লাইব্রেরি থেকে” বেছে আবার ব্যবহার করুন"
        actions={
          canUpload && (
            <>
              <button onClick={() => input.current?.click()} disabled={busy} className={cx.btn}>
                <Icon name="upload" size={16} />
                {busy ? "অপেক্ষা করুন…" : "আপলোড"}
              </button>
              <input
                ref={input}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={(e) => {
                  void upload(e.target.files);
                  e.target.value = "";
                }}
              />
            </>
          )
        }
      />
      <Banner banner={banner} onClose={() => setBanner(null)} />

      {canUpload && aiOn && (
        <section className="mb-5 rounded-2xl border border-violet-200 bg-violet-50 p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-violet-700"><Icon name="sparkles" size={18} /> AI দিয়ে ছবি বানান</h2>
          <div className="flex flex-wrap gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="যেমন: কাঠের টেবিলে ধোঁয়া ওঠা এক কাপ চা, সকালের আলো"
              className={`${cx.input} min-w-64 flex-1`}
              aria-label="ছবির বর্ণনা"
            />
            <select value={size} onChange={(e) => setSize(e.target.value)} className={cx.select} aria-label="মাপ">
              <option value="1024x1024">বর্গ</option>
              <option value="1536x1024">চওড়া</option>
              <option value="1024x1536">লম্বা</option>
            </select>
            <button onClick={generate} disabled={busy || prompt.trim().length < 5} className={cx.btn}>
              {busy ? "বানাচ্ছে…" : "বানাও"}
            </button>
          </div>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="নাম বা AI বর্ণনায় খুঁজুন" className={`${cx.input} w-full sm:w-64`} aria-label="খুঁজুন" />
        {[
          { id: "", label: "সব" },
          { id: "image", label: "ছবি" },
          { id: "video", label: "ভিডিও" },
        ].map((k) => (
          <button key={k.id} onClick={() => setKind(k.id)} className={`${cx.chip} ${kind === k.id ? cx.chipOn : cx.chipOff}`} aria-pressed={kind === k.id}>
            {k.label}
          </button>
        ))}
        {(pd?.brands.length ?? 0) > 0 && (
          <select value={brand} onChange={(e) => setBrand(e.target.value)} className={cx.select} aria-label="ব্র্যান্ড">
            <option value="">সব ব্র্যান্ড</option>
            {pd!.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div
        onDragOver={(e) => canUpload && e.preventDefault()}
        onDrop={(e) => {
          if (!canUpload) return;
          e.preventDefault();
          void upload(e.dataTransfer.files);
        }}
      >
        {assets === null ? (
          <p className="text-sm text-slate-400">লোড হচ্ছে…</p>
        ) : assets.length === 0 ? (
          <Empty>{q || kind ? "কিছু পাওয়া যায়নি" : "লাইব্রেরি খালি — ফাইল এখানে টেনে আনুন বা আপলোড করুন"}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {assets.map((a) => (
              <button
                key={a.id}
                onClick={() => setOpen(a)}
                className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100 text-left"
                title={a.originalName}
              >
                {a.mime.startsWith("video/") ? (
                  <video src={`/api/library/${a.id}`} className="h-full w-full object-cover" muted preload="metadata" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/library/${a.id}`} alt={a.originalName} className="h-full w-full object-cover transition group-hover:scale-105" loading="lazy" />
                )}
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-xs text-white">
                  {a.source === "ai" ? "✨ " : a.mime.startsWith("video/") ? "▶ " : ""}
                  {a.originalName}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-black">
              {open.mime.startsWith("video/") ? (
                <video src={`/api/library/${open.id}`} className="max-h-[60vh] w-full object-contain" controls />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/library/${open.id}`} alt={open.originalName} className="max-h-[60vh] w-full object-contain" />
              )}
            </div>
            <div className="space-y-1 p-4 text-sm">
              <div className="font-semibold">{open.originalName}</div>
              <div className="text-slate-500">
                {fileSize(open.size)} · {open.uploadedBy ?? "—"} · {when(open.createdAt)}
              </div>
              {open.prompt && <div className="text-slate-600">AI বর্ণনা: {open.prompt}</div>}
              <div className="flex gap-2 pt-2">
                <Link href="/compose" className={cx.btn2}>
                  কম্পোজারে যান
                </Link>
                <a href={`/api/library/${open.id}`} download={open.originalName} className={cx.btn2}>
                  ⬇ নামান
                </a>
                {(canManageAll || open.uploadedBy === me.name) && (
                  <button onClick={() => remove(open)} className="ml-auto rounded-lg px-3 py-1.5 text-rose-600 hover:bg-rose-50">
                    মুছুন
                  </button>
                )}
                <button onClick={() => setOpen(null)} className={cx.ghost}>
                  বন্ধ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
