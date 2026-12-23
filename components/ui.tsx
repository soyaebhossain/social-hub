"use client";

import { useId, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { useT } from "./i18n";

/**
 * Full page load (not client routing) — used right after the session cookie
 * changes, so every part of the app starts fresh with the new user.
 */
export function hardNavigate(path: string) {
  window.location.assign(new URL(path, window.location.origin).href);
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    ...(json !== undefined
      ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json", ...rest.headers } }
      : {}),
  });
  if (res.status === 401 && !location.pathname.startsWith("/login")) {
    hardNavigate("/login");
    throw new Error("লগইন করুন");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black ${light ? "bg-white/15 text-white ring-1 ring-white/30" : "bg-indigo-600 text-white"}`}
      >
        SH
      </span>
      <span className={`text-lg font-bold tracking-tight ${light ? "text-white" : ""}`}>Social Hub</span>
    </div>
  );
}

const AUTH_POINTS = [
  "একবার লিখুন — Facebook, Instagram, LinkedIn, YouTube সহ ১৩টি প্ল্যাটফর্মে যাবে",
  "শিডিউল, অনুমোদন আর টিমের দায়িত্ব ভাগ এক জায়গায়",
  "সব মন্তব্য এক ইনবক্সে, সব সংখ্যা এক রিপোর্টে",
];
const AUTH_BADGES = ["f", "IG", "X", "in", "▶", "@", "bs", "P", "TT"];

/** Sign-in / sign-up frame: brand panel on wide screens, the form on the right. */
export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 p-10 text-white lg:flex lg:flex-col">
        <div aria-hidden className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10" />
        <div aria-hidden className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/5" />
        <Logo light />
        <div className="relative my-auto max-w-md">
          <h2 className="text-3xl font-bold leading-snug">এক জায়গা থেকে আপনার সব সোশ্যাল মিডিয়া</h2>
          <ul className="mt-8 space-y-4">
            {AUTH_POINTS.map((p) => (
              <li key={p} className="flex gap-3 text-indigo-50">
                <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 flex-none" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.7-9.3a1 1 0 0 0-1.4-1.4L9 10.6 7.7 9.3a1 1 0 0 0-1.4 1.4l2 2a1 1 0 0 0 1.4 0l4-4Z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>{p}</span>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-wrap gap-2" aria-hidden>
            {AUTH_BADGES.map((b) => (
              <span key={b} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-xs font-bold ring-1 ring-white/25">
                {b}
              </span>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-indigo-200">আপনার ডেটা আপনার সার্ভারেই থাকে · টোকেন এনক্রিপ্ট করা</p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{t(title)}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-slate-500">{t(subtitle)}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 border-t border-slate-200 pt-5 text-sm text-slate-500">{footer}</div>}
          <p className="mt-6 text-xs text-slate-400">
            <a href="/privacy" className="hover:underline">Privacy</a> · <a href="/terms" className="hover:underline">Terms</a> · <a href="/data-deletion" className="hover:underline">Data deletion</a>
          </p>
        </div>
      </main>
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 aria-[invalid=true]:border-rose-400";

export function Field({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  return (
    <label className="mb-5 block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{t(label)}</span>
      <input {...props} className={inputCls} />
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/** Password input with show/hide and a Caps Lock warning. */
export function PasswordField({
  label,
  hint,
  aside,
  children,
  ...props
}: { label: string; hint?: string; aside?: ReactNode; children?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const t = useT();
  const id = useId();
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);
  return (
    <div className="mb-5">
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {t(label)}
        </label>
        {aside}
      </div>
      <div className="relative">
        <input {...props} id={id} type={show ? "text" : "password"} onKeyUp={onKey} onKeyDown={onKey} className={`${inputCls} pr-12`} />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "পাসওয়ার্ড লুকান" : "পাসওয়ার্ড দেখান"}
          aria-pressed={show}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-400 hover:text-slate-700"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {show && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </div>
      {caps && (
        <p className="mt-1.5 text-xs font-medium text-amber-700" role="status">
          ⚠ Caps Lock চালু আছে
        </p>
      )}
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
      {children}
    </div>
  );
}

/** 0-4: length plus mix of letter cases, digits and symbols. */
export function passwordScore(pw: string) {
  if (!pw) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  let s = pw.length >= 10 ? 1 : 0;
  if (pw.length >= 12) s++;
  if (kinds >= 3) s++;
  if (pw.length >= 16 || (kinds === 4 && pw.length >= 12)) s++;
  return Math.min(s, 4);
}

export function PasswordStrength({ value }: { value: string }) {
  if (!value) return null;
  const s = passwordScore(value);
  const label = ["খুব দুর্বল", "দুর্বল", "মোটামুটি", "ভালো", "শক্তিশালী"][s];
  const color = s <= 1 ? "bg-rose-500" : s === 2 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= s ? color : "bg-slate-200"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        পাসওয়ার্ড: <span className="font-medium text-slate-700">{label}</span>
        {s < 3 && " — বড় ও ছোট হাতের অক্ষর, সংখ্যা আর চিহ্ন মিশিয়ে ১২+ অক্ষর দিন"}
      </p>
    </div>
  );
}

export function PrimaryButton({ children, busy, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button
      {...props}
      aria-busy={busy || undefined}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-[15px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {children}
    </button>
  );
}

/** Shared class names, so every page looks the same. */
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white";
const btnBase = `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition ${focusRing} disabled:cursor-not-allowed disabled:opacity-50`;

export const cx = {
  card: "rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.05)]",
  input:
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.04)] outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15 disabled:bg-slate-50 disabled:text-slate-500",
  select:
    "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] outline-none transition hover:border-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15",
  btn: `${btnBase} bg-indigo-600 px-4 py-2 text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-800`,
  btn2: `${btnBase} border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:bg-slate-50 hover:text-slate-900`,
  danger: `${btnBase} bg-rose-600 px-4 py-2 text-white shadow-sm hover:bg-rose-700`,
  ghost: `${btnBase} px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900`,
  label: "mb-1.5 block text-sm font-medium text-slate-700",
  chip: `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${focusRing}`,
  chipOn: "border-indigo-300 bg-indigo-50 font-medium text-indigo-700",
  chipOff: "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
  sectionTitle: "text-base font-semibold text-slate-900",
  muted: "text-sm text-slate-500",
};

export function Banner({ banner, onClose }: { banner: { kind: "ok" | "err"; text: string } | null; onClose: () => void }) {
  if (!banner) return null;
  const ok = banner.kind === "ok";
  return (
    <div
      role={ok ? "status" : "alert"}
      className={`mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
        ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
    >
      <Icon name={ok ? "checkCircle" : "alert"} size={18} className="mt-0.5" />
      <span className="flex-1 whitespace-pre-line">{banner.text}</span>
      <button onClick={onClose} className="-m-1 rounded p-1 opacity-60 hover:opacity-100" aria-label="বন্ধ করুন">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

/** Empty state: icon, short message, optional action. */
export function Empty({ children, icon = "inbox", action }: { children: ReactNode; icon?: IconName; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon name={icon} size={22} />
      </span>
      <div className="max-w-sm text-sm text-slate-500">{children}</div>
      {action}
    </div>
  );
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
      <Icon name="alert" size={18} className="mt-0.5" />
      <span>{text}</span>
    </div>
  );
}

/** Small coloured status pill. */
export function Badge({ tone = "slate", children }: { tone?: "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky"; children: ReactNode }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 ring-slate-200",
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    rose: "bg-rose-50 text-rose-700 ring-rose-200",
    sky: "bg-sky-50 text-sky-700 ring-sky-200",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}>{children}</span>;
}

/** Card with a header row (title, optional description and action). */
export function Section({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${cx.card} ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className={cx.sectionTitle}>{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70 ${className}`} />;
}
