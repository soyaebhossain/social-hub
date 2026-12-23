"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { cx } from "./ui";

const RATIOS: { label: string; hint: string; r: number | null }[] = [
  { label: "আসল", hint: "যেমন আছে", r: null },
  { label: "১:১", hint: "Instagram, Facebook", r: 1 },
  { label: "৪:৫", hint: "Instagram পোর্ট্রেট", r: 4 / 5 },
  { label: "১৬:৯", hint: "YouTube, X, LinkedIn", r: 16 / 9 },
  { label: "৯:১৬", hint: "Story, Reels, TikTok", r: 9 / 16 },
  { label: "২:৩", hint: "Pinterest", r: 2 / 3 },
];

const VIEW = 360; // longest side of the on-screen frame

/** Crop an image to a social-media shape: pick a ratio, drag to move, slide to zoom. */
export default function CropImage({ src, name, onDone, onClose }: { src: string; name: string; onDone: (file: File) => void; onClose: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [ratio, setRatio] = useState<number | null>(1);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 }); // centre of the crop, as a fraction of the image
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);

  if (!img) {
    return (
      <Shell onClose={onClose}>
        <p className="py-16 text-center text-sm text-slate-400">ছবি লোড হচ্ছে…</p>
      </Shell>
    );
  }

  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const r = ratio ?? W / H;
  // biggest crop of this ratio that fits, then shrink by zoom
  let cw = W;
  let ch = W / r;
  if (ch > H) {
    ch = H;
    cw = H * r;
  }
  cw /= zoom;
  ch /= zoom;
  const cx0 = Math.min(Math.max(pos.x * W - cw / 2, 0), W - cw);
  const cy0 = Math.min(Math.max(pos.y * H - ch / 2, 0), H - ch);
  // frame on screen
  const fw = r >= 1 ? VIEW : VIEW * r;
  const fh = r >= 1 ? VIEW / r : VIEW;
  const scale = fw / cw;

  function onDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: (cx0 + cw / 2) / W, py: (cy0 + ch / 2) / H };
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    setPos({ x: d.px - (e.clientX - d.x) / scale / W, y: d.py - (e.clientY - d.y) / scale / H });
  }

  async function apply() {
    setSaving(true);
    const outW = Math.round(Math.min(cw, 2160));
    const outH = Math.round(outW / r);
    const c = document.createElement("canvas");
    c.width = outW;
    c.height = outH;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(img!, cx0, cy0, cw, ch, 0, 0, outW, outH);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
    setSaving(false);
    if (!blob) return;
    onDone(new File([blob], `${name.replace(/\.[^.]+$/, "")}-crop.jpg`, { type: "image/jpeg" }));
  }

  return (
    <Shell onClose={onClose}>
      <div className="flex flex-wrap justify-center gap-1.5 px-5 pt-4">
        {RATIOS.map((x) => (
          <button
            key={x.label}
            type="button"
            title={x.hint}
            onClick={() => {
              setRatio(x.r);
              setZoom(1);
              setPos({ x: 0.5, y: 0.5 });
            }}
            className={`${cx.chip} ${ratio === x.r ? cx.chipOn : cx.chipOff}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-center text-xs text-slate-400">{RATIOS.find((x) => x.r === ratio)?.hint} · টেনে সরান</p>
      <div className="flex justify-center px-5 py-4">
        <div
          className="relative cursor-grab touch-none overflow-hidden rounded-lg bg-slate-900 ring-1 ring-slate-300 active:cursor-grabbing"
          style={{ width: fw, height: fh }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={() => (drag.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none select-none"
            style={{ width: W * scale, height: H * scale, left: -cx0 * scale, top: -cy0 * scale }}
          />
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i} className="border border-white/20" />
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 px-5 pb-2">
        <span className="text-xs text-slate-500">জুম</span>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-indigo-600" aria-label="জুম" />
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
        <button onClick={onClose} className={cx.btn2}>
          বাতিল
        </button>
        <button onClick={apply} disabled={saving} className={`${cx.btn} disabled:opacity-50`}>
          <Icon name="crop" size={16} /> {saving ? "হচ্ছে…" : "ক্রপ করুন"}
        </button>
      </div>
    </Shell>
  );
}

function Shell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal aria-label="ছবি ক্রপ" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="font-semibold">ছবি ক্রপ</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="বন্ধ">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
