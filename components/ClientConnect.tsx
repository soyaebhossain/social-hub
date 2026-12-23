"use client";

import { useEffect, useState } from "react";
import type { CredField, PlatformId } from "@/lib/types";
import { SHORT, loc } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { api, cx, errText } from "./ui";

interface LinkInfo {
  brand: { name: string; color: string } | null;
  note: string | null;
  expiresAt: string;
  platforms: { id: PlatformId; name: string; connect: "oauth" | "token"; setupOk: boolean; oauthLogin: boolean; fields: CredField[]; guide: string }[];
}

/** Public page a client opens from their link: connect their own accounts, no login. */
export default function ClientConnect({
  token,
  result,
}: {
  token: string;
  result: { platform?: string; connected?: string; name?: string; error?: string };
}) {
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>(() => (result.connected && result.name ? [`${result.name} (${SHORT[result.platform as PlatformId] ?? result.platform})`] : []));
  const [open, setOpen] = useState<PlatformId | null>(null);

  useEffect(() => {
    api<LinkInfo>(`/api/connect/${token}`).then(setInfo, (e) => setError(errText(e)));
    if (result.connected || result.error) window.history.replaceState(null, "", `/connect/${token}`);
  }, [token, result]);

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="mb-6 text-center">
        <div className="text-sm text-slate-500">Social Hub</div>
        <h1 className="mt-1 text-2xl font-bold">আপনার অ্যাকাউন্ট যুক্ত করুন</h1>
        {info?.brand && (
          <div className="mt-2 inline-block rounded-full px-3 py-0.5 text-sm text-white" style={{ background: info.brand.color }}>
            {info.brand.name}
          </div>
        )}
        {info?.note && <p className="mt-3 text-slate-600">{info.note}</p>}
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {result.error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {SHORT[result.platform as PlatformId] ?? ""} যুক্ত করা যায়নি: {result.error}
        </div>
      )}
      {done.length > 0 && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          ✓ যুক্ত হয়েছে: {done.join(", ")}। চাইলে আরও যুক্ত করুন, না হলে এই পাতা বন্ধ করে দিতে পারেন।
        </div>
      )}

      {info && (
        <ul className="space-y-3">
          {info.platforms.map((p) => (
            <li key={p.id} className={cx.card}>
              <div className="flex items-center gap-3">
                <PlatformIcon id={p.id} size={32} />
                <span className="flex-1 font-semibold">{p.name}</span>
                {p.connect === "oauth" || p.oauthLogin ? (
                  p.oauthLogin ? (
                    <a href={`/api/connect/${token}/oauth/${p.id}`} className={cx.btn}>
                      {p.name}-এ লগইন করে অনুমতি দিন
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">এখনো চালু নেই</span>
                  )
                ) : (
                  <button onClick={() => setOpen(open === p.id ? null : p.id)} className={cx.btn}>
                    যুক্ত করুন
                  </button>
                )}
              </div>
              {open === p.id && (
                <TokenForm
                  fields={p.fields}
                  guide={p.guide}
                  onSubmit={async (values) => {
                    const d = await api<{ name: string }>(`/api/connect/${token}`, { method: "POST", json: { platform: p.id, values } });
                    setDone((x) => [...x, `${d.name} (${p.name})`]);
                    setOpen(null);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-center text-xs text-slate-400">
        আপনার পাসওয়ার্ড আমরা কখনো দেখি না। অনুমতি যেকোনো সময় প্ল্যাটফর্মের সেটিংস থেকে তুলে নিতে পারবেন।
        {info && ` লিংকের মেয়াদ: ${new Date(info.expiresAt).toLocaleDateString(loc())}`}
      </p>
    </main>
  );
}

function TokenForm({ fields, guide, onSubmit }: { fields: CredField[]; guide: string; onSubmit: (v: Record<string, string>) => Promise<void> }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await onSubmit(values);
        } catch (err) {
          setError(errText(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="whitespace-pre-line text-xs text-slate-500">{guide}</p>
      {fields.map((f) => (
        <label key={f.key} className="block text-sm">
          {f.label}
          <input
            type={f.secret ? "password" : "text"}
            autoComplete="off"
            required={!f.optional}
            placeholder={f.placeholder}
            value={values[f.key] ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            className={`${cx.input} mt-1`}
          />
        </label>
      ))}
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <button disabled={busy} className={cx.btn}>
        {busy ? "যাচাই হচ্ছে…" : "যুক্ত করুন"}
      </button>
    </form>
  );
}
