import type { PlatformId, Post } from "@/lib/types";

export const COLORS: Record<PlatformId, string> = {
  facebook: "#1877F2",
  instagram: "#E1306C",
  x: "#111111",
  linkedin: "#0A66C2",
  threads: "#333333",
  bluesky: "#1185FE",
  tiktok: "#00C2C7",
  youtube: "#FF0000",
  pinterest: "#E60023",
  reddit: "#FF4500",
  gbp: "#34A853",
  blogger: "#F57C00",
  telegram: "#229ED9",
};

export const SHORT: Record<PlatformId, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X",
  linkedin: "LinkedIn",
  threads: "Threads",
  bluesky: "Bluesky",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
  reddit: "Reddit",
  gbp: "Google Business",
  blogger: "Blogger",
  telegram: "Telegram",
};

/** Two-letter badge used where there's no room for a name. */
export const INITIALS: Record<PlatformId, string> = {
  facebook: "f",
  instagram: "IG",
  x: "X",
  linkedin: "in",
  threads: "@",
  bluesky: "bs",
  tiktok: "TT",
  youtube: "▶",
  pinterest: "P",
  reddit: "r",
  gbp: "G",
  blogger: "B",
  telegram: "✈",
};

/** Locale for numbers and dates; LangProvider switches it when the user picks English. */
let currentLocale = "bn-BD";
export const setLocale = (lang: "bn" | "en") => {
  currentLocale = lang === "en" ? "en-GB" : "bn-BD";
};
export const loc = () => currentLocale;

export const bn = (n: number) => n.toLocaleString(currentLocale);
export const when = (iso: string) => new Date(iso).toLocaleString(currentLocale, { dateStyle: "medium", timeStyle: "short" });
export const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString(currentLocale, { hour: "numeric", minute: "2-digit" });

/** "৫ মিনিট আগে" */
export function ago(iso: string, now: number) {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "এইমাত্র";
  if (s < 3600) return `${bn(Math.floor(s / 60))} মিনিট আগে`;
  if (s < 86400) return `${bn(Math.floor(s / 3600))} ঘণ্টা আগে`;
  return `${bn(Math.floor(s / 86400))} দিন আগে`;
}

/** One label for where a post is in its life, for badges and the calendar. */
export type Stage =
  | "draft"
  | "pending_approval"
  | "rejected"
  | "cancelled"
  | "scheduled"
  | "publishing"
  | "published"
  | "partial"
  | "failed";

export function untouched(post: Post) {
  return post.targets.every((t) => t.status === "pending" && !t.attempts);
}

export function stageOf(post: Post): Stage {
  if (post.status !== "approved") return post.status;
  const r = post.targets.map((t) => t.status);
  if (untouched(post) && post.scheduledAt && new Date(post.scheduledAt) > new Date()) return "scheduled";
  if (r.length === 0) return "failed";
  if (r.some((s) => s === "pending")) return "publishing";
  if (r.every((s) => s === "success")) return "published";
  if (r.some((s) => s === "success")) return "partial";
  return "failed";
}

export const STAGE: Record<Stage, { label: string; cls: string; dot: string }> = {
  draft: { label: "ড্রাফট", cls: "bg-slate-100 text-slate-600 border-slate-200", dot: "#64748b" },
  pending_approval: { label: "অনুমোদনের অপেক্ষায়", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "#f59e0b" },
  rejected: { label: "ফেরত পাঠানো", cls: "bg-rose-50 text-rose-700 border-rose-200", dot: "#e11d48" },
  cancelled: { label: "বাতিল", cls: "bg-slate-100 text-slate-500 border-slate-200", dot: "#94a3b8" },
  scheduled: { label: "শিডিউল করা", cls: "bg-indigo-50 text-indigo-700 border-indigo-200", dot: "#6366f1" },
  publishing: { label: "পাঠানো হচ্ছে", cls: "bg-sky-50 text-sky-700 border-sky-200", dot: "#0ea5e9" },
  published: { label: "পোস্ট হয়েছে", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "#10b981" },
  partial: { label: "আংশিক সফল", cls: "bg-orange-50 text-orange-700 border-orange-200", dot: "#f97316" },
  failed: { label: "ব্যর্থ", cls: "bg-rose-50 text-rose-700 border-rose-200", dot: "#e11d48" },
};

/** "2026-12-14T10:30" in the browser's own time zone, for <input type="datetime-local">. */
export function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const mediaUrl = (postId: string, file: string) => `/api/media/${postId}/${encodeURIComponent(file)}`;

export const fileSize = (n: number) =>
  n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
