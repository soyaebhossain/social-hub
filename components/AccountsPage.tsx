"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountInfo, Brand, CredField, PlatformId, PlatformInfo } from "@/lib/types";
import { PageHeader, useCan, usePlatformData } from "./AppShell";
import { SHORT, bn, when } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { Banner, api, cx, errText } from "./ui";
import { Icon } from "./icons";

type Msg = { kind: "ok" | "err"; text: string } | null;

interface ConnectLinkInfo {
  id: string;
  brandId?: string;
  platforms: PlatformId[];
  note?: string;
  expiresAt: string;
  usedCount: number;
  revoked: boolean;
  createdAt: string;
}

export default function AccountsPage({ callback }: { callback: { platform?: string; connected?: string; name?: string; error?: string } }) {
  const canManage = useCan("accounts.manage");
  const { data, reload } = usePlatformData();
  const [tab, setTab] = useState<"channels" | "brands" | "links">("channels");
  const [banner, setBanner] = useState<Msg>(() =>
    callback.connected
      ? {
          kind: "ok",
          text: `${Number(callback.connected) > 1 ? `${bn(Number(callback.connected))}টি অ্যাকাউন্ট: ` : ""}${callback.name ?? "অ্যাকাউন্ট"} (${SHORT[callback.platform as PlatformId] ?? callback.platform}) যুক্ত হয়েছে`,
        }
      : callback.error
        ? { kind: "err", text: `${SHORT[callback.platform as PlatformId] ?? ""} যুক্ত করা যায়নি: ${callback.error}` }
        : null,
  );

  useEffect(() => {
    // remove ?connected=… from the address bar so a reload does not show it again
    if (callback.connected || callback.error) window.history.replaceState(null, "", "/accounts");
  }, [callback]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="অ্যাকাউন্ট ও ব্র্যান্ড" subtitle="প্রতি প্ল্যাটফর্মে যত খুশি অ্যাকাউন্ট যুক্ত করুন, ব্র্যান্ড অনুযায়ী ভাগ করুন, ক্লায়েন্টকে লিংক পাঠান" />
      <Banner banner={banner} onClose={() => setBanner(null)} />
      <div className="mb-5 flex gap-1 border-b border-slate-200" role="tablist">
        {(
          [
            ["channels", "চ্যানেল"],
            ["brands", "ব্র্যান্ড"],
            ["links", "ক্লায়েন্ট লিংক"],
          ] as const
        )
          .filter(([id]) => id === "channels" || canManage)
          .map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
            >
              {label}
            </button>
          ))}
      </div>
      {!data && <p className="text-sm text-slate-400">লোড হচ্ছে…</p>}
      {data && tab === "channels" && <Channels platforms={data.platforms} accounts={data.accounts} brands={data.brands} canManage={canManage} reload={reload} setBanner={setBanner} />}
      {data && tab === "brands" && <Brands brands={data.brands} accounts={data.accounts} reload={reload} setBanner={setBanner} />}
      {data && tab === "links" && <Links platforms={data.platforms} brands={data.brands} setBanner={setBanner} />}
    </div>
  );
}

/* ───────── Channels ───────── */

function Channels({
  platforms,
  accounts,
  brands,
  canManage,
  reload,
  setBanner,
}: {
  platforms: PlatformInfo[];
  accounts: AccountInfo[];
  brands: Brand[];
  canManage: boolean;
  reload: () => Promise<void>;
  setBanner: (m: Msg) => void;
}) {
  const [brandForNew, setBrandForNew] = useState("");
  return (
    <>
      {canManage && brands.length > 0 && (
        <div className="mb-4 flex items-center gap-2 text-sm">
          <span className="text-slate-500">নতুন অ্যাকাউন্ট যে ব্র্যান্ডে যাবে:</span>
          <select value={brandForNew} onChange={(e) => setBrandForNew(e.target.value)} className={cx.select} aria-label="নতুন অ্যাকাউন্টের ব্র্যান্ড">
            <option value="">কোনোটিতে না</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {platforms.map((p) => (
          <PlatformCard
            key={p.id}
            p={p}
            accounts={accounts.filter((a) => a.platform === p.id)}
            brands={brands}
            brandForNew={brandForNew}
            canManage={canManage}
            reload={reload}
            setBanner={setBanner}
          />
        ))}
      </div>
    </>
  );
}

function PlatformCard({
  p,
  accounts,
  brands,
  brandForNew,
  canManage,
  reload,
  setBanner,
}: {
  p: PlatformInfo;
  accounts: AccountInfo[];
  brands: Brand[];
  brandForNew: string;
  canManage: boolean;
  reload: () => Promise<void>;
  setBanner: (m: Msg) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  return (
    <section className={cx.card}>
      <div className="flex items-center gap-3">
        <PlatformIcon id={p.id} size={32} />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{p.name}</h2>
          <p className="text-xs text-slate-500">
            {accounts.length ? `${bn(accounts.length)}টি অ্যাকাউন্ট` : "যুক্ত নেই"}
            {p.firstComment && " · প্রথম মন্তব্য"}
            {p.metrics && " · অ্যানালিটিক্স"}
            {p.inbox && " · ইনবক্স"}
          </p>
        </div>
        {canManage &&
          (p.connect === "oauth" ? (
            p.setupOk ? (
              <a href={`/api/auth/${p.id}${brandForNew ? `?brand=${brandForNew}` : ""}`} className={cx.btn}>
                <Icon name="plus" size={15} strokeWidth={2.2} /> কানেক্ট
              </a>
            ) : (
              <button onClick={() => setShowGuide((s) => !s)} className={cx.btn2}>
                সেটআপ বাকি
              </button>
            )
          ) : p.oauthLogin ? (
            <a href={`/api/auth/${p.id}${brandForNew ? `?brand=${brandForNew}` : ""}`} className={cx.btn}>
              <Icon name="key" size={15} /> {p.id === "threads" ? "Threads" : "Facebook"} দিয়ে লগইন
            </a>
          ) : (
            <button onClick={() => setAdding((s) => !s)} className={adding ? cx.ghost : cx.btn}>
              {adding ? "থাক" : <><Icon name="plus" size={15} strokeWidth={2.2} /> যুক্ত করুন</>}
            </button>
          ))}
      </div>
      {canManage && p.connect === "token" && p.oauthLogin && (
        <button onClick={() => setAdding((s) => !s)} className="mt-2 text-xs text-slate-500 hover:text-indigo-600 hover:underline">
          {adding ? "থাক" : "অথবা টোকেন হাতে বসান"}
        </button>
      )}

      {(showGuide || (!p.setupOk && p.setupNote)) && canManage && (
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {p.setupNote && <p className="mb-1 font-medium">{p.setupNote}</p>}
          <p className="whitespace-pre-line">{p.guide}</p>
        </div>
      )}

      {adding && (
        <TokenForm
          p={p}
          onSubmit={async (values) => {
            const d = await api<{ id: string }>("/api/accounts", { method: "POST", json: { platform: p.id, brandId: brandForNew, values } });
            await reload();
            setAdding(false);
            setBanner({ kind: "ok", text: `${p.name} অ্যাকাউন্ট যুক্ত হয়েছে ✓` });
            return d;
          }}
        />
      )}

      {accounts.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-100">
          {accounts.map((a) => (
            <AccountRow key={a.id} a={a} p={p} brands={brands} canManage={canManage} reload={reload} setBanner={setBanner} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TokenForm({ p, onSubmit }: { p: PlatformInfo; onSubmit: (values: Record<string, string>) => Promise<unknown> }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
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
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer text-indigo-600">কোথায় পাবেন?</summary>
        <p className="mt-1 whitespace-pre-line">{p.guide}</p>
      </details>
      {p.fields.map((f) => (
        <FieldInput key={f.key} f={f} value={values[f.key] ?? ""} onChange={(v) => setValues((x) => ({ ...x, [f.key]: v }))} />
      ))}
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <button disabled={busy} className={cx.btn}>
        {busy ? "যাচাই হচ্ছে…" : "যাচাই করে যুক্ত করুন"}
      </button>
      <p className="text-[11px] text-slate-500">টোকেন এনক্রিপ্ট করে রাখা হয় — পরে কেউ দেখতে পাবে না।</p>
    </form>
  );
}

function FieldInput({ f, value, onChange }: { f: CredField; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="text-slate-700">
        {f.label}
        {f.optional && <span className="text-slate-400"> (ঐচ্ছিক)</span>}
      </span>
      <input
        type={f.secret ? "password" : "text"}
        autoComplete="off"
        value={value}
        required={!f.optional}
        placeholder={f.placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`${cx.input} mt-1`}
      />
      {f.help && <span className="mt-0.5 block text-xs text-slate-400">{f.help}</span>}
    </label>
  );
}

function AccountRow({
  a,
  p,
  brands,
  canManage,
  reload,
  setBanner,
}: {
  a: AccountInfo;
  p: PlatformInfo;
  brands: Brand[];
  canManage: boolean;
  reload: () => Promise<void>;
  setBanner: (m: Msg) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [settings, setSettings] = useState<Record<string, string>>(a.settings);
  const brand = brands.find((b) => b.id === a.brandId);

  async function patch(body: object) {
    try {
      await api(`/api/accounts/${a.id}`, { method: "PATCH", json: body });
      await reload();
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    }
  }

  async function remove() {
    if (!confirm(`${a.name} (${p.name}) সরিয়ে দেবেন? এর টোকেন মুছে যাবে; আগের পোস্টগুলো থাকবে।`)) return;
    try {
      await api(`/api/accounts/${a.id}`, { method: "DELETE" });
      await reload();
      setBanner({ kind: "ok", text: `${a.name} সরানো হয়েছে` });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    }
  }

  const expSoon = a.expiresAt && new Date(a.expiresAt).getTime() - Date.parse(new Date().toISOString()) < 7 * 86400_000;

  return (
    <li className="py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${a.ready ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
        <span className="font-medium">{a.name}</span>
        {!a.ready && <span className="text-xs text-amber-700">⚠ {a.note ?? "সেটআপ বাকি"}</span>}
        {a.source === "env" && <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">.env</span>}
        {brand && (
          <span className="rounded-full px-2 text-xs text-white" style={{ background: brand.color }}>
            {brand.name}
          </span>
        )}
        {a.expiresAt && (
          <span className={`text-xs ${expSoon ? "text-rose-600" : "text-slate-400"}`}>
            মেয়াদ {when(a.expiresAt)}
            {expSoon && " — আবার কানেক্ট করুন"}
          </span>
        )}
        {canManage && (
          <span className="ml-auto flex gap-1">
            {(p.settings.length > 0 || brands.length > 0) && (
              <button onClick={() => setEditing((x) => !x)} className={cx.ghost}>
                {editing ? "বন্ধ" : "সেটিংস"}
              </button>
            )}
            {a.source !== "env" && (
              <button onClick={remove} className="rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50">
                সরান
              </button>
            )}
          </span>
        )}
      </div>
      {editing && (
        <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3">
          {brands.length > 0 && (
            <label className="flex items-center gap-2">
              <span className="text-slate-600">ব্র্যান্ড</span>
              <select value={a.brandId ?? ""} onChange={(e) => void patch({ brandId: e.target.value || null })} className={cx.select}>
                <option value="">কোনোটিতে না</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {p.settings.map((f) => (
            <FieldInput key={f.key} f={f} value={settings[f.key] ?? ""} onChange={(v) => setSettings((s) => ({ ...s, [f.key]: v }))} />
          ))}
          {p.settings.length > 0 && (
            <button
              onClick={async () => {
                await patch({ settings });
                setEditing(false);
              }}
              className={cx.btn}
            >
              সেভ
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/* ───────── Brands ───────── */

function Brands({ brands, accounts, reload, setBanner }: { brands: Brand[]; accounts: AccountInfo[]; reload: () => Promise<void>; setBanner: (m: Msg) => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#6366f1");
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/brands", { method: "POST", json: { name, color, voice: "" } });
      setName("");
      await reload();
    } catch (err) {
      setBanner({ kind: "err", text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        ব্র্যান্ড বা ক্লায়েন্ট অনুযায়ী অ্যাকাউন্ট ভাগ করুন। প্রতিটি ব্র্যান্ডের নিজস্ব “ভয়েস” থাকে — AI সেই সুরে লেখে।
      </p>
      <form onSubmit={create} className={`${cx.card} flex flex-wrap items-end gap-2`}>
        <label className="text-sm">
          <span className="text-slate-600">নতুন ব্র্যান্ডের নাম</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} className={`${cx.input} mt-1 w-64`} placeholder="যেমন: রহিম টেক্সটাইল" />
        </label>
        <label className="text-sm">
          <span className="text-slate-600">রং</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 block h-9 w-14 rounded border border-slate-300" />
        </label>
        <button disabled={busy || !name.trim()} className={cx.btn}>
          + ব্র্যান্ড যোগ
        </button>
      </form>
      {brands.map((b) => (
        <BrandCard key={b.id} b={b} count={accounts.filter((a) => a.brandId === b.id).length} reload={reload} setBanner={setBanner} />
      ))}
    </div>
  );
}

function BrandCard({ b, count, reload, setBanner }: { b: Brand; count: number; reload: () => Promise<void>; setBanner: (m: Msg) => void }) {
  const [voice, setVoice] = useState(b.voice);
  const [samples, setSamples] = useState("");
  const [learning, setLearning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiText, setAiText] = useState(false);

  useEffect(() => {
    api<{ text: boolean }>("/api/ai/caption").then((s) => setAiText(s.text), () => {});
  }, []);

  const save = useCallback(async () => {
    setBusy(true);
    try {
      await api(`/api/brands/${b.id}`, { method: "PATCH", json: { voice } });
      await reload();
      setBanner({ kind: "ok", text: `${b.name}-এর ভয়েস সেভ হয়েছে` });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }, [b, voice, reload, setBanner]);

  async function learn() {
    setBusy(true);
    try {
      const d = await api<{ voice: string }>("/api/ai/voice", { method: "POST", json: { brandId: b.id, samples } });
      setVoice(d.voice);
      setSamples("");
      setLearning(false);
      await reload();
      setBanner({ kind: "ok", text: "AI উদাহরণ পড়ে ব্র্যান্ড ভয়েস লিখে দিয়েছে — দেখে নিন, দরকার হলে বদলান" });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`“${b.name}” ব্র্যান্ড মুছবেন? অ্যাকাউন্ট ও পোস্টগুলো থাকবে, শুধু ব্র্যান্ড থেকে আলাদা হবে।`)) return;
    try {
      await api(`/api/brands/${b.id}`, { method: "DELETE" });
      await reload();
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    }
  }

  return (
    <section className={cx.card} style={{ borderLeft: `4px solid ${b.color}` }}>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="font-semibold">{b.name}</h3>
        <span className="text-xs text-slate-400">{bn(count)}টি অ্যাকাউন্ট</span>
        <button onClick={remove} className="ml-auto rounded-lg px-2 py-1 text-sm text-rose-600 hover:bg-rose-50">
          মুছুন
        </button>
      </div>
      <label className={cx.label} htmlFor={`voice-${b.id}`}>
        ব্র্যান্ড ভয়েস <span className="font-normal text-slate-400">(কীভাবে কথা বলে, কী এড়িয়ে চলে, প্রিয় শব্দ/ইমোজি)</span>
      </label>
      <textarea
        id={`voice-${b.id}`}
        rows={4}
        value={voice}
        onChange={(e) => setVoice(e.target.value)}
        className={cx.input}
        placeholder="যেমন: বন্ধুসুলভ কিন্তু ভদ্র, ছোট বাক্য, বাংলা-ইংরেজি মিশিয়ে নয়, প্রতিটি পোস্টে একটি প্রশ্ন, 🌿 ইমোজি…"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={save} disabled={busy || voice === b.voice} className={cx.btn}>
          সেভ
        </button>
        {aiText && (
          <button onClick={() => setLearning((x) => !x)} className={cx.btn2}>
            <Icon name="sparkles" size={15} /> পুরোনো পোস্ট থেকে AI শিখুক
          </button>
        )}
      </div>
      {learning && (
        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3">
          <p className="mb-2 text-sm text-slate-600">এই ব্র্যান্ডের ৩-১০টি ভালো পোস্ট নিচে পেস্ট করুন (একটির পর একটি, ফাঁকা লাইন দিয়ে)।</p>
          <textarea rows={6} value={samples} onChange={(e) => setSamples(e.target.value)} className={cx.input} aria-label="উদাহরণ পোস্ট" />
          <button onClick={learn} disabled={busy || samples.trim().length < 80} className={`${cx.btn} mt-2`}>
            {busy ? "পড়ছে…" : "ভয়েস লিখে দাও"}
          </button>
        </div>
      )}
    </section>
  );
}

/* ───────── Client links ───────── */

function Links({ platforms, brands, setBanner }: { platforms: PlatformInfo[]; brands: Brand[]; setBanner: (m: Msg) => void }) {
  const [links, setLinks] = useState<ConnectLinkInfo[] | null>(null);
  const [brandId, setBrandId] = useState("");
  const [chosen, setChosen] = useState<PlatformId[]>([]);
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const d = await api<{ links: ConnectLinkInfo[] }>("/api/connect-links");
    setLinks(d.links);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    load().catch(() => setLinks([]));
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await api<{ link: string }>("/api/connect-links", { method: "POST", json: { brandId, platforms: chosen, note } });
      setCreated(d.link);
      setChosen([]);
      setNote("");
      await load();
    } catch (err) {
      setBanner({ kind: "err", text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm("লিংকটি বন্ধ করবেন? এটি দিয়ে আর কেউ অ্যাকাউন্ট যুক্ত করতে পারবে না (আগে যুক্ত হওয়াগুলো থাকবে)।")) return;
    await api(`/api/connect-links/${id}`, { method: "DELETE" }).catch((e) => setBanner({ kind: "err", text: errText(e) }));
    await load();
  }

  const usable = platforms.filter((p) => p.connect === "token" || p.setupOk);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        ক্লায়েন্টকে একটি লিংক পাঠান — তিনি নিজের Facebook/Instagram ইত্যাদিতে লগইন করে অনুমতি দেবেন, আপনাকে তাঁর পাসওয়ার্ড জানতে হবে না। লিংক ৭ দিন চালু থাকে।
      </p>
      <form onSubmit={create} className={`${cx.card} space-y-3`}>
        <div className="flex flex-wrap gap-3">
          {brands.length > 0 && (
            <label className="text-sm">
              <span className="text-slate-600">ব্র্যান্ড</span>
              <select value={brandId} onChange={(e) => setBrandId(e.target.value)} className={`${cx.select} mt-1 block`}>
                <option value="">কোনোটিতে না</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="min-w-64 flex-1 text-sm">
            <span className="text-slate-600">নোট (ক্লায়েন্ট দেখবেন)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={`${cx.input} mt-1`} placeholder="যেমন: রহিম ভাই, আপনার পেজ আর ইনস্টাগ্রাম যুক্ত করুন" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {usable.map((p) => {
            const on = chosen.includes(p.id);
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => setChosen((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]))}
                aria-pressed={on}
                className={`${cx.chip} inline-flex items-center gap-1.5 ${on ? cx.chipOn : cx.chipOff}`}
              >
                <PlatformIcon id={p.id} size={14} /> {SHORT[p.id]}
              </button>
            );
          })}
        </div>
        <button disabled={busy || !chosen.length} className={cx.btn}>
          লিংক বানান
        </button>
      </form>

      {created && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <p className="mb-2 font-medium text-emerald-800">লিংক তৈরি হয়েছে — এখনই কপি করুন, এটি আর দেখানো হবে না:</p>
          <div className="flex gap-2">
            <input readOnly value={created} className={`${cx.input} font-mono text-xs`} onFocus={(e) => e.target.select()} aria-label="লিংক" />
            <button onClick={() => void navigator.clipboard.writeText(created)} className={cx.btn2}>
              কপি
            </button>
          </div>
        </div>
      )}

      <section className={cx.card}>
        <h3 className="mb-2 font-semibold">আগের লিংক</h3>
        {links === null && <p className="text-sm text-slate-400">লোড হচ্ছে…</p>}
        {links?.length === 0 && <p className="text-sm text-slate-400">কোনো লিংক নেই</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {links?.map((l) => {
            const expired = Date.parse(l.expiresAt) < Date.parse(new Date().toISOString());
            const b = brands.find((x) => x.id === l.brandId);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex gap-0.5">
                  {l.platforms.map((id) => (
                    <PlatformIcon key={id} id={id} size={16} />
                  ))}
                </span>
                {b && <span className="text-xs">{b.name}</span>}
                <span className="text-slate-500">{l.note}</span>
                <span className="text-xs text-slate-400">
                  {bn(l.usedCount)} বার ব্যবহার · {l.revoked ? "বন্ধ" : expired ? "মেয়াদ শেষ" : `মেয়াদ ${when(l.expiresAt)}`}
                </span>
                {!l.revoked && !expired && (
                  <button onClick={() => revoke(l.id)} className="ml-auto rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50">
                    বন্ধ করুন
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
