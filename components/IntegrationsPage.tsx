"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "./AppShell";
import { when } from "./meta";
import { Banner, api, cx, errText } from "./ui";

type Msg = { kind: "ok" | "err"; text: string } | null;

interface KeyInfo {
  id: string;
  name: string;
  prefix: string;
  role: string;
  createdBy?: string;
  createdAt: string;
  lastUsedAt?: string;
  revoked: boolean;
}
interface HookInfo {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  lastStatus?: number;
  lastError?: string;
  lastAt?: string;
}

const EVENT_TEXT: Record<string, string> = {
  "post.submitted": "পোস্ট অনুমোদনের জন্য পাঠানো হলো",
  "post.approved": "পোস্ট অনুমোদিত",
  "post.rejected": "পোস্ট ফেরত",
  "post.published": "পোস্ট প্রকাশ হলো",
  "post.failed": "পোস্ট ব্যর্থ",
  "inbox.new": "নতুন মন্তব্য এলো",
};
const ROLES: Record<string, string> = { editor: "Editor — পোস্ট বানাতে পারে", manager: "Manager — অনুমোদনও দিতে পারে", viewer: "Viewer — শুধু দেখতে পারে" };

export default function IntegrationsPage() {
  const [banner, setBanner] = useState<Msg>(null);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="ইন্টিগ্রেশন" subtitle="অন্য সফটওয়্যার (ওয়েবসাইট, Zapier, n8n, নিজের স্ক্রিপ্ট) Social Hub-এর সাথে যুক্ত করুন" />
      <Banner banner={banner} onClose={() => setBanner(null)} />
      <div className="space-y-6">
        <ApiKeys setBanner={setBanner} />
        <Webhooks setBanner={setBanner} />
      </div>
    </div>
  );
}

function Secret({ label, value, onClose }: { label: string; value: string; onClose: () => void }) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
      <p className="mb-2 font-medium text-emerald-800">{label}</p>
      <div className="flex gap-2">
        <input readOnly value={value} className={`${cx.input} font-mono text-xs`} onFocus={(e) => e.target.select()} aria-label={label} />
        <button onClick={() => void navigator.clipboard.writeText(value)} className={cx.btn2}>
          কপি
        </button>
        <button onClick={onClose} className={cx.ghost}>
          লুকান
        </button>
      </div>
      <p className="mt-2 text-xs text-emerald-700">এটি পাসওয়ার্ডের মতো গোপন — শুধু যে সার্ভারে লাগবে সেখানে রাখুন, চ্যাটে বা ইমেইলে পাঠাবেন না।</p>
    </div>
  );
}

function ApiKeys({ setBanner }: { setBanner: (m: Msg) => void }) {
  const [keys, setKeys] = useState<KeyInfo[] | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("editor");
  const [shown, setShown] = useState<string | null>(null);

  const load = useCallback(async () => setKeys((await api<{ keys: KeyInfo[] }>("/api/api-keys")).keys), []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    load().catch((e) => setBanner({ kind: "err", text: errText(e) }));
  }, [load, setBanner]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      const d = await api<{ key: string }>("/api/api-keys", { method: "POST", json: { name, role } });
      setShown(d.key);
      setName("");
      await load();
    } catch (err) {
      setBanner({ kind: "err", text: errText(err) });
    }
  }

  async function revoke(k: KeyInfo) {
    if (!confirm(`“${k.name}” key বন্ধ করবেন? যে সফটওয়্যার এটি ব্যবহার করছে, সেটি আর কাজ করবে না।`)) return;
    await api(`/api/api-keys/${k.id}`, { method: "DELETE" }).catch((e) => setBanner({ kind: "err", text: errText(e) }));
    await load();
  }

  return (
    <section className={cx.card}>
      <h2 className="font-semibold">API key</h2>
      <p className="mb-3 text-sm text-slate-500">
        অন্য সফটওয়্যার থেকে পোস্ট বানাতে/দেখতে: <code className="rounded bg-slate-100 px-1">Authorization: Bearer shk_…</code> হেডার দিয়ে{" "}
        <code className="rounded bg-slate-100 px-1">/api/posts</code>-এ অনুরোধ পাঠান। README-তে উদাহরণ আছে।
      </p>
      <form onSubmit={create} className="mb-3 flex flex-wrap items-end gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="নাম, যেমন: Website" className={`${cx.input} w-56`} aria-label="key-এর নাম" />
        <select value={role} onChange={(e) => setRole(e.target.value)} className={cx.select} aria-label="অনুমতি">
          {Object.entries(ROLES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <button className={cx.btn} disabled={!name.trim()}>
          + key বানান
        </button>
      </form>
      {shown && <Secret label="নতুন API key — এখনই কপি করুন, এটি আর দেখানো হবে না:" value={shown} onClose={() => setShown(null)} />}
      <ul className="mt-3 divide-y divide-slate-100 text-sm">
        {keys?.length === 0 && <li className="py-2 text-slate-400">কোনো key নেই</li>}
        {keys?.map((k) => (
          <li key={k.id} className={`flex flex-wrap items-center gap-2 py-2 ${k.revoked ? "opacity-50" : ""}`}>
            <span className="font-medium">{k.name}</span>
            <code className="rounded bg-slate-100 px-1.5 text-xs">{k.prefix}…</code>
            <span className="text-xs text-slate-500">{k.role}</span>
            <span className="text-xs text-slate-400">
              {k.createdBy} · {when(k.createdAt)}
              {k.lastUsedAt ? ` · শেষ ব্যবহার ${when(k.lastUsedAt)}` : " · এখনো ব্যবহার হয়নি"}
            </span>
            {k.revoked ? (
              <span className="ml-auto text-xs">বন্ধ</span>
            ) : (
              <button onClick={() => revoke(k)} className="ml-auto rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50">
                বন্ধ করুন
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Webhooks({ setBanner }: { setBanner: (m: Msg) => void }) {
  const [hooks, setHooks] = useState<HookInfo[] | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [url, setUrl] = useState("");
  const [chosen, setChosen] = useState<string[]>(["post.published", "post.failed"]);
  const [shown, setShown] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await api<{ webhooks: HookInfo[]; events: Record<string, string> }>("/api/webhooks");
    setHooks(d.webhooks);
    setEvents(Object.keys(d.events));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    load().catch((e) => setBanner({ kind: "err", text: errText(e) }));
  }, [load, setBanner]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      const d = await api<{ secret: string }>("/api/webhooks", { method: "POST", json: { url, events: chosen } });
      setShown(d.secret);
      setUrl("");
      await load();
    } catch (err) {
      setBanner({ kind: "err", text: errText(err) });
    }
  }

  async function patch(h: HookInfo, body: object, ok?: string) {
    try {
      await api(`/api/webhooks/${h.id}`, { method: "PATCH", json: body });
      await load();
      if (ok) setBanner({ kind: "ok", text: ok });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
      await load();
    }
  }

  async function remove(h: HookInfo) {
    if (!confirm(`${h.url} webhook মুছবেন?`)) return;
    await api(`/api/webhooks/${h.id}`, { method: "DELETE" }).catch((e) => setBanner({ kind: "err", text: errText(e) }));
    await load();
  }

  const toggle = (ev: string) => setChosen((c) => (c.includes(ev) ? c.filter((x) => x !== ev) : [...c, ev]));

  return (
    <section className={cx.card}>
      <h2 className="font-semibold">Webhook</h2>
      <p className="mb-3 text-sm text-slate-500">
        কিছু ঘটলে আপনার ঠিকানায় JSON পাঠানো হবে (POST)। আসল কিনা যাচাই করতে <code className="rounded bg-slate-100 px-1">X-SocialHub-Signature</code> হেডার
        (HMAC-SHA256) মিলিয়ে নিন।
      </p>
      <form onSubmit={create} className="mb-3 space-y-2">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
          placeholder="https://example.com/hooks/social"
          className={cx.input}
          aria-label="Webhook ঠিকানা"
        />
        <div className="flex flex-wrap gap-2">
          {events.map((ev) => (
            <button type="button" key={ev} onClick={() => toggle(ev)} aria-pressed={chosen.includes(ev)} className={`${cx.chip} ${chosen.includes(ev) ? cx.chipOn : cx.chipOff}`}>
              {EVENT_TEXT[ev] ?? ev}
            </button>
          ))}
        </div>
        <button className={cx.btn} disabled={!url || !chosen.length}>
          + Webhook যোগ
        </button>
      </form>
      {shown && <Secret label="সাইনিং secret — এখনই কপি করুন, এটি আর দেখানো হবে না:" value={shown} onClose={() => setShown(null)} />}
      <ul className="mt-3 divide-y divide-slate-100 text-sm">
        {hooks?.length === 0 && <li className="py-2 text-slate-400">কোনো webhook নেই</li>}
        {hooks?.map((h) => (
          <li key={h.id} className="py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${!h.active ? "bg-slate-300" : h.lastError ? "bg-rose-500" : "bg-emerald-500"}`} aria-hidden />
              <code className="break-all text-xs">{h.url}</code>
              <span className="ml-auto flex gap-1">
                <button onClick={() => patch(h, { test: true }, "পরীক্ষামূলক বার্তা পাঠানো হয়েছে")} className={cx.ghost}>
                  পরীক্ষা
                </button>
                <button onClick={() => patch(h, { active: !h.active })} className={cx.ghost}>
                  {h.active ? "বিরতি" : "চালু"}
                </button>
                <button onClick={() => remove(h)} className="rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50">
                  মুছুন
                </button>
              </span>
            </div>
            <div className="mt-1 pl-4 text-xs text-slate-500">
              {h.events.map((e) => EVENT_TEXT[e] ?? e).join(" · ")}
              {h.lastAt && (
                <span className={h.lastError ? "text-rose-600" : ""}>
                  {" "}
                  — শেষবার {when(h.lastAt)}: {h.lastError ? `ব্যর্থ (${h.lastError})` : `ঠিক আছে (${h.lastStatus})`}
                </span>
              )}
              {!h.active && " — বিরতিতে"}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
