"use client";

import { useCallback, useEffect, useState } from "react";
import { PERMISSIONS, ROLE_LABELS, permissionsOf } from "@/lib/auth/permissions";
import { ROLES, type Role } from "@/lib/db/schema";
import type { AppSettings } from "@/lib/settings";
import { useCan, useSettings } from "./AppShell";
import { api, ErrorBox } from "./ui";
import { loc } from "./meta";

interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
}
interface Invite {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString(loc()) : "—");

export default function TeamPage() {
  const allowed = useCan("team.manage");
  const [users, setUsers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [me, setMe] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const d = await api<{ users: Member[]; invites: Invite[]; me: string }>("/api/team");
    setUsers(d.users);
    setInvites(d.invites);
    setMe(d.me);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    if (allowed) load().catch((e: Error) => setError(e.message));
  }, [allowed, load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      const d = await api<{ link: string }>("/api/team/invites", { method: "POST", json: { email, role } });
      setLink(d.link);
      setCopied(false);
      setEmail("");
    });
  }

  if (!allowed) return <Page><ErrorBox text="এই পেজ শুধু Admin দেখতে পারেন" /></Page>;

  return (
    <Page>
      <ErrorBox text={error} />

      <WorkflowSettings onError={setError} />

      <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-1 text-lg font-semibold">নতুন সদস্য আমন্ত্রণ</h2>
        <p className="mb-4 text-sm text-slate-500">
          লিংক তৈরি হবে — সেটা সদস্যকে পাঠান (WhatsApp/ইমেইলে)। লিংক ৭ দিন কাজ করবে, একবারই ব্যবহার করা যাবে।
        </p>
        <form onSubmit={invite} className="flex flex-wrap gap-2">
          <input
            type="email"
            required
            placeholder="ইমেইল"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-w-56 flex-1 rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="rounded-lg border border-slate-300 px-3 py-2"
            aria-label="Role"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700">
            লিংক তৈরি করুন
          </button>
        </form>
        {link && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <div className="mb-2 text-emerald-800">আমন্ত্রণ লিংক তৈরি হয়েছে। এটা শুধু এই সদস্যকেই পাঠান:</div>
            <div className="flex gap-2">
              <input readOnly value={link} className="flex-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-xs" />
              <button
                onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}
                className="rounded border border-emerald-300 px-3 text-emerald-800 hover:bg-emerald-100"
              >
                {copied ? "কপি হয়েছে ✓" : "কপি"}
              </button>
            </div>
          </div>
        )}
        <details className="mt-4 text-sm text-slate-500">
          <summary className="cursor-pointer">কোন Role কী করতে পারে?</summary>
          <table className="mt-2 w-full text-left text-xs">
            <thead>
              <tr>
                <th className="py-1 pr-2 font-medium">কাজ</th>
                {ROLES.map((r) => (
                  <th key={r} className="px-2 py-1 text-center font-medium">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(PERMISSIONS).map(([p, label]) => (
                <tr key={p} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{label}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-2 py-1 text-center">
                      {permissionsOf(r).includes(p as keyof typeof PERMISSIONS) ? "✓" : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>

      {invites.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold">অপেক্ষমাণ আমন্ত্রণ</h2>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {invites.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="font-medium">{i.email}</span>
                <span className="rounded-full bg-slate-100 px-2 text-xs">{ROLE_LABELS[i.role]}</span>
                <span className="text-xs text-slate-400">মেয়াদ: {fmt(i.expiresAt)}</span>
                <button
                  onClick={() => run(() => api(`/api/team/invites/${i.id}`, { method: "DELETE" }))}
                  className="ml-auto rounded px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                >
                  বাতিল
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold">টিম সদস্য</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">নাম</th>
                <th className="px-4 py-2 font-medium">Role</th>
                <th className="px-4 py-2 font-medium">শেষ লগইন</th>
                <th className="px-4 py-2 font-medium">অবস্থা</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className={u.isActive ? "" : "opacity-50"}>
                  <td className="px-4 py-3">
                    <div className="font-medium">
                      {u.name} {u.id === me && <span className="text-xs text-slate-400">(আপনি)</span>}
                    </div>
                    <div className="text-xs text-slate-400">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={u.id === me}
                      onChange={(e) =>
                        run(() => api(`/api/team/users/${u.id}`, { method: "PATCH", json: { role: e.target.value } }))
                      }
                      className="rounded border border-slate-300 px-2 py-1 disabled:bg-slate-50"
                      aria-label={`${u.name}-এর Role`}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{fmt(u.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    {u.id !== me && (
                      <button
                        onClick={() => {
                          if (u.isActive && !confirm(`${u.name}-কে নিষ্ক্রিয় করবেন? সাথে সাথে লগআউট হয়ে যাবেন।`)) return;
                          run(() => api(`/api/team/users/${u.id}`, { method: "PATCH", json: { isActive: !u.isActive } }));
                        }}
                        className={`rounded px-2 py-1 text-xs ${
                          u.isActive ? "text-rose-600 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {u.isActive ? "নিষ্ক্রিয় করুন" : "আবার সক্রিয় করুন"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Page>
  );
}

function WorkflowSettings({ onError }: { onError: (e: string | null) => void }) {
  const [settings, setSettings] = useState<AppSettings>(useSettings());
  const [channels, setChannels] = useState<{ email: boolean; slack: boolean; telegram: boolean } | null>(null);
  const [saving, setSaving] = useState<keyof AppSettings | null>(null);
  const [newSlot, setNewSlot] = useState("10:00");
  const [campaign, setCampaign] = useState(settings.utmCampaign);
  const [testResult, setTestResult] = useState<Record<string, string> | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    api<{ settings: AppSettings; channels: { email: boolean; slack: boolean; telegram: boolean } }>("/api/settings")
      .then((d) => {
        setSettings(d.settings);
        setChannels(d.channels);
      })
      .catch(() => {});
  }, []);

  async function change<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSaving(key);
    onError(null);
    try {
      const d = await api<{ settings: AppSettings }>("/api/settings", { method: "PATCH", json: { [key]: value } });
      setSettings(d.settings);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(null);
    }
  }

  async function test() {
    setTesting(true);
    setTestResult(null);
    try {
      const d = await api<{ results: Record<string, string> }>("/api/settings/test-alerts", { method: "POST" });
      setTestResult(d.results);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setTesting(false);
    }
  }

  const row = (key: "approvalRequired" | "autoRetry" | "utmEnabled" | "alertEmail" | "alertSlack" | "alertTelegram", title: string, desc: React.ReactNode, disabled = false) => (
    <label className={`flex items-start gap-3 py-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={settings[key]}
        disabled={saving !== null || disabled}
        onChange={(e) => change(key, e.target.checked)}
        className="mt-1 h-4 w-4 accent-indigo-600"
      />
      <span>
        <span className="block font-medium">
          {title} {saving === key && <span className="text-xs font-normal text-slate-400">সেভ হচ্ছে…</span>}
        </span>
        <span className="block text-sm text-slate-500">{desc}</span>
      </span>
    </label>
  );

  const card = "mb-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  const notSet = (env: string) => (
    <span className="text-amber-700">
      {" "}
      — সার্ভারে সেটআপ করা নেই (<code className="text-xs">{env}</code>)
    </span>
  );

  return (
    <>
      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">ওয়ার্কফ্লো সেটিংস</h2>
        <div className="divide-y divide-slate-100">
          {row(
            "approvalRequired",
            "পোস্টের আগে অনুমোদন লাগবে",
            "চালু থাকলে Editor-এর পোস্ট Manager বা Admin অনুমোদন দিলে তবেই যাবে। বন্ধ থাকলে Editor সরাসরি পোস্ট করতে পারবেন।",
          )}
          {row(
            "autoRetry",
            "ব্যর্থ হলে নিজে থেকে আবার চেষ্টা",
            "নেটওয়ার্ক বা প্ল্যাটফর্মের সাময়িক সমস্যায় ২, ১০ ও ৩০ মিনিট পর আবার চেষ্টা করবে। ভুল টোকেন বা লম্বা ক্যাপশনের মতো সমস্যায় করবে না।",
          )}
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">পোস্টের কিউ (Queue)</h2>
        <p className="mb-3 text-sm text-slate-500">
          টিমের পোস্ট দেওয়ার নির্দিষ্ট সময়। কম্পোজারে &ldquo;শিডিউল&rdquo; বাছলে &ldquo;কিউর পরের খালি সময়&rdquo; থেকে এক ক্লিকে সময় বসানো যায় — যে সময়ে আগেই পোস্ট আছে সেটা বাদ যায়।
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {settings.queueSlots.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 py-1 pl-3 pr-1 text-sm font-medium text-indigo-700">
              {s}
              <button
                type="button"
                aria-label={`${s} সরান`}
                disabled={saving !== null}
                onClick={() => change("queueSlots", settings.queueSlots.filter((x) => x !== s))}
                className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-indigo-100"
              >
                ×
              </button>
            </span>
          ))}
          {settings.queueSlots.length === 0 && <span className="text-sm text-slate-400">কোনো সময় নেই</span>}
          <span className="inline-flex items-center gap-1">
            <input
              type="time"
              value={newSlot}
              onChange={(e) => setNewSlot(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
              aria-label="নতুন সময়"
            />
            <button
              type="button"
              disabled={saving !== null || !newSlot}
              onClick={() => change("queueSlots", [...settings.queueSlots, newSlot])}
              className="rounded-lg border border-slate-300 px-3 py-1 text-sm font-medium hover:bg-slate-50"
            >
              + যোগ
            </button>
          </span>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">লিংক ট্র্যাকিং (UTM)</h2>
        <div className="divide-y divide-slate-100">
          {row(
            "utmEnabled",
            "ক্যাপশনের লিংকে UTM ট্যাগ যোগ করুন",
            <>
              পোস্ট যাওয়ার সময় লিংকে <code className="text-xs">utm_source=প্ল্যাটফর্ম&amp;utm_medium=social&amp;utm_campaign=…</code> বসবে — Google Analytics-এ বোঝা যাবে কোন প্ল্যাটফর্ম থেকে কত ভিজিটর এল।
            </>,
          )}
          <div className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <label htmlFor="utm-campaign" className="font-medium">
              Campaign নাম
            </label>
            <input
              id="utm-campaign"
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="খালি = পোস্টের প্রথম ট্যাগ"
              className="min-w-48 flex-1 rounded-lg border border-slate-300 px-3 py-1.5"
            />
            <button
              type="button"
              disabled={saving !== null || campaign === settings.utmCampaign}
              onClick={() => change("utmCampaign", campaign)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              সেভ
            </button>
          </div>
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">অ্যালার্ট</h2>
        <p className="mb-1 text-sm text-slate-500">পোস্ট ব্যর্থ হলে, অনুমোদন চাইলে বা অ্যাকাউন্টের মেয়াদ ফুরোলে অ্যাপের বাইরেও জানাবে।</p>
        <div className="divide-y divide-slate-100">
          {row("alertEmail", "ই-মেইল", <>প্রত্যেক সদস্য নিজের প্রোফাইল থেকে বন্ধ করতে পারবেন।{channels && !channels.email && notSet("SMTP_URL, MAIL_FROM")}</>, channels ? !channels.email : false)}
          {row("alertSlack", "Slack চ্যানেল", <>টিমের Slack চ্যানেলে।{channels && !channels.slack && notSet("SLACK_WEBHOOK_URL")}</>, channels ? !channels.slack : false)}
          {row("alertTelegram", "Telegram গ্রুপ", <>টিমের Telegram গ্রুপে।{channels && !channels.telegram && notSet("ALERT_TELEGRAM_CHAT_ID")}</>, channels ? !channels.telegram : false)}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={test} disabled={testing} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
            {testing ? "পাঠানো হচ্ছে…" : "পরীক্ষামূলক বার্তা পাঠান"}
          </button>
          {testResult && (
            <span className="text-sm text-slate-600">
              ই-মেইল: {testResult.email} · Slack: {testResult.slack} · Telegram: {testResult.telegram}
            </span>
          )}
        </div>
      </section>
    </>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="mb-6 text-2xl font-bold">টিম ও সেটিংস</h1>
      {children}
    </div>
  );
}
