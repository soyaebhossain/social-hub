"use client";

import { useEffect, useState } from "react";
import type { MediaAsset, PlatformId } from "@/lib/types";
import { SHORT } from "./meta";
import { api, cx, errText } from "./ui";
import { Icon } from "./icons";

interface Variant {
  caption: string;
  hashtags: string[];
  perPlatform: { platform: string; text: string }[];
}

const MODES = [
  { id: "write", label: "নতুন লিখুন" },
  { id: "improve", label: "আরও ভালো করুন" },
  { id: "shorten", label: "ছোট করুন" },
  { id: "translate", label: "অনুবাদ (বাংলা ↔ English)" },
] as const;

const TONES = ["", "বন্ধুসুলভ", "পেশাদার", "মজার", "উৎসাহী", "সংক্ষিপ্ত ও সরাসরি"];

/** AI writer (Claude) and image maker, inside the composer. */
export function AiPanel({
  brandId,
  brandName,
  hasVoice,
  platforms,
  draft,
  onUse,
  onImage,
  onClose,
}: {
  brandId: string;
  brandName?: string;
  hasVoice: boolean;
  platforms: PlatformId[];
  draft: string;
  onUse: (caption: string, perPlatform?: Partial<Record<PlatformId, string>>) => void;
  onImage: (asset: MediaAsset) => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<{ text: boolean; image: boolean } | null>(null);
  const [kind, setKind] = useState<"text" | "image">("text");
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("write");
  const [brief, setBrief] = useState("");
  const [tone, setTone] = useState("");
  const [language, setLanguage] = useState<"auto" | "bn" | "en">("auto");
  const [perPlatform, setPerPlatform] = useState(true);
  const [variants, setVariants] = useState<Variant[] | null>(null);
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ text: boolean; image: boolean }>("/api/ai/caption").then(setStatus, () => setStatus({ text: false, image: false }));
  }, []);

  const input = mode === "write" ? brief : draft;

  async function write() {
    setBusy(true);
    setError(null);
    try {
      const d = await api<{ variants: Variant[] }>("/api/ai/caption", {
        method: "POST",
        json: { brief: input, mode, tone, language, variants: mode === "write" ? 3 : 2, platforms: perPlatform ? platforms : [], brandId },
      });
      setVariants(d.variants);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function makeImage() {
    setBusy(true);
    setError(null);
    try {
      const d = await api<{ id: string }>("/api/ai/image", { method: "POST", json: { prompt, size, brandId } });
      const { assets } = await api<{ assets: MediaAsset[] }>("/api/library");
      const asset = assets.find((a) => a.id === d.id);
      if (asset) onImage(asset);
      setPrompt("");
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const use = (v: Variant) => {
    const tags = v.hashtags.length ? `\n\n${v.hashtags.map((h) => `#${h}`).join(" ")}` : "";
    const per: Partial<Record<PlatformId, string>> = {};
    for (const x of v.perPlatform) per[x.platform as PlatformId] = x.text;
    onUse(v.caption + tags, v.perPlatform.length ? per : undefined);
  };

  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-50 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-violet-700"><Icon name="sparkles" size={18} /> AI সহকারী</h2>
        <div className="flex gap-1" role="tablist">
          <button role="tab" aria-selected={kind === "text"} onClick={() => setKind("text")} className={`${cx.chip} ${kind === "text" ? cx.chipOn : cx.chipOff}`}>
            লেখা
          </button>
          <button role="tab" aria-selected={kind === "image"} onClick={() => setKind("image")} className={`${cx.chip} ${kind === "image" ? cx.chipOn : cx.chipOff}`}>
            ছবি
          </button>
        </div>
        <button onClick={onClose} className="ml-auto text-sm text-slate-500 hover:underline">
          বন্ধ
        </button>
      </div>

      {status && kind === "text" && !status.text && (
        <p className="text-sm text-slate-600">
          AI লেখা চালু করতে সার্ভারের <code>.env.local</code>-এ <code>ANTHROPIC_API_KEY</code> দিন (Admin-এর কাজ)। README-তে ধাপগুলো আছে।
        </p>
      )}
      {status && kind === "image" && !status.image && (
        <p className="text-sm text-slate-600">
          ছবি বানানো চালু করতে <code>.env.local</code>-এ <code>OPENAI_API_KEY</code> দিন (Admin-এর কাজ)।
        </p>
      )}

      {kind === "text" && status?.text && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1">
            {MODES.map((m) => (
              <button key={m.id} onClick={() => setMode(m.id)} className={`${cx.chip} ${mode === m.id ? cx.chipOn : cx.chipOff}`}>
                {m.label}
              </button>
            ))}
          </div>
          {mode === "write" ? (
            <textarea
              rows={3}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="কী নিয়ে পোস্ট? যেমন: ঈদ উপলক্ষে সব পণ্যে ২০% ছাড়, ৩ দিন, ফ্রি ডেলিভারি"
              className={cx.input}
              aria-label="পোস্টের বিষয়"
            />
          ) : (
            <p className="rounded-lg bg-white px-3 py-2 text-sm text-slate-600">
              {draft.trim() ? `উপরের ক্যাপশনটি ব্যবহার হবে (${draft.length} অক্ষর)` : "আগে ক্যাপশনে কিছু লিখুন"}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select value={tone} onChange={(e) => setTone(e.target.value)} className={cx.select} aria-label="ধরন">
              {TONES.map((t) => (
                <option key={t} value={t}>
                  {t || "ধরন: স্বাভাবিক"}
                </option>
              ))}
            </select>
            <select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)} className={cx.select} aria-label="ভাষা">
              <option value="auto">ভাষা: যেমন লিখেছি</option>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
            {platforms.length > 0 && (
              <label className="flex items-center gap-1.5 text-slate-600">
                <input type="checkbox" checked={perPlatform} onChange={(e) => setPerPlatform(e.target.checked)} className="accent-indigo-600" />
                প্রতিটি প্ল্যাটফর্মের মতো করে আলাদা লেখা
              </label>
            )}
          </div>
          {brandName && (
            <p className="text-xs text-slate-500">
              ব্র্যান্ড: {brandName} — {hasVoice ? "ব্র্যান্ড ভয়েস অনুযায়ী লিখবে" : "ব্র্যান্ড ভয়েস সেট করা নেই (অ্যাকাউন্ট ও ব্র্যান্ড পাতায় সেট করুন)"}
            </p>
          )}
          <button onClick={write} disabled={busy || !input.trim()} className={cx.btn}>
            {busy ? "লিখছে…" : "লিখে দাও"}
          </button>
          {variants && (
            <div className="grid gap-3 md:grid-cols-2">
              {variants.map((v, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                  <p translate="no" className="whitespace-pre-line">{v.caption}</p>
                  {v.hashtags.length > 0 && <p className="mt-1 text-indigo-600">{v.hashtags.map((h) => `#${h}`).join(" ")}</p>}
                  {v.perPlatform.length > 0 && (
                    <details className="mt-2 text-xs text-slate-500">
                      <summary className="cursor-pointer">প্ল্যাটফর্ম অনুযায়ী ({v.perPlatform.length})</summary>
                      {v.perPlatform.map((x) => (
                        <div key={x.platform} className="mt-1.5">
                          <span className="font-medium">{SHORT[x.platform as PlatformId] ?? x.platform}:</span> {x.text}
                        </div>
                      ))}
                    </details>
                  )}
                  <button onClick={() => use(v)} className={`${cx.btn2} mt-2 py-1`}>
                    এটা ব্যবহার করুন
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {kind === "image" && status?.image && (
        <div className="space-y-3">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="ছবিতে কী থাকবে? যেমন: সবুজ পটভূমিতে ঈদ অফারের পোস্টার, চাঁদ আর তারা, কোনো লেখা নয়"
            className={cx.input}
            aria-label="ছবির বর্ণনা"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select value={size} onChange={(e) => setSize(e.target.value)} className={cx.select} aria-label="মাপ">
              <option value="1024x1024">বর্গ (Instagram, Facebook)</option>
              <option value="1536x1024">চওড়া (X, LinkedIn, ব্লগ)</option>
              <option value="1024x1536">লম্বা (Pinterest, স্টোরি)</option>
            </select>
            <button onClick={makeImage} disabled={busy || prompt.trim().length < 5} className={cx.btn}>
              {busy ? "বানাচ্ছে… (৩০-৬০ সেকেন্ড)" : "ছবি বানাও"}
            </button>
          </div>
          <p className="text-xs text-slate-500">বানানো ছবি পোস্টে যোগ হবে আর মিডিয়া লাইব্রেরিতেও থাকবে।</p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  );
}
