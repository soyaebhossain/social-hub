"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { InboxItem } from "@/lib/types";
import { PageHeader, useCan, usePlatformData } from "./AppShell";
import { SHORT, ago, bn, when } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { Banner, Empty, api, cx, errText } from "./ui";
import { Icon } from "./icons";

const FILTERS = [
  { id: "", label: "সব" },
  { id: "unread", label: "না-পড়া" },
  { id: "unreplied", label: "উত্তর বাকি" },
  { id: "replied", label: "উত্তর দেওয়া" },
];

export default function InboxPage() {
  const canReply = useCan("inbox.reply");
  const { data: pd } = usePlatformData();
  const [filter, setFilter] = useState("unreplied");
  const [platform, setPlatform] = useState("");
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [now, setNow] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (filter) q.set("filter", filter);
    if (platform) q.set("platform", platform);
    const d = await api<{ items: InboxItem[]; unread: number }>(`/api/inbox?${q}`);
    setItems(d.items);
    setUnread(d.unread);
    setNow(Date.now());
  }, [filter, platform]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on filter change
    load().catch((e) => setBanner({ kind: "err", text: errText(e) }));
    const t = setInterval(() => void load().catch(() => {}), 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function sync() {
    setSyncing(true);
    try {
      const d = await api<{ added: number }>("/api/inbox", { method: "POST", json: { action: "sync" } });
      await load();
      setBanner({ kind: "ok", text: d.added ? `${bn(d.added)}টি নতুন মন্তব্য এসেছে` : "নতুন কোনো মন্তব্য নেই" });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setSyncing(false);
    }
  }

  async function markAllRead() {
    await api("/api/inbox", { method: "POST", json: { action: "read" } }).catch(() => {});
    await load();
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="ইনবক্স"
        subtitle="আমাদের পোস্টে আসা মন্তব্য, সব প্ল্যাটফর্ম থেকে এক জায়গায় — এখান থেকেই উত্তর দিন"
        actions={
          <>
            {unread > 0 && (
              <button onClick={markAllRead} className={cx.ghost}>
                সব পড়া হয়েছে ({bn(unread)})
              </button>
            )}
            <button onClick={sync} disabled={syncing} className={cx.btn2}>
              <Icon name="refresh" size={16} className={syncing ? "animate-spin" : ""} />
              {syncing ? "আনা হচ্ছে…" : "নতুন মন্তব্য আনুন"}
            </button>
          </>
        }
      />
      <Banner banner={banner} onClose={() => setBanner(null)} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={`${cx.chip} ${filter === f.id ? cx.chipOn : cx.chipOff}`} aria-pressed={filter === f.id}>
            {f.label}
          </button>
        ))}
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={`${cx.select} ml-auto`} aria-label="প্ল্যাটফর্ম">
          <option value="">সব প্ল্যাটফর্ম</option>
          {(pd?.platforms ?? [])
            .filter((p) => p.inbox)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {SHORT[p.id]}
              </option>
            ))}
        </select>
      </div>

      {items === null ? (
        <p className="text-sm text-slate-400">লোড হচ্ছে…</p>
      ) : items.length === 0 ? (
        <Empty>
          {filter ? "এই ফিল্টারে কিছু নেই।" : "এখনো কোনো মন্তব্য আসেনি।"} প্রতি ১৫ মিনিটে গত ৩০ দিনের পোস্টের মন্তব্য নিজে থেকে আনা হয়।
        </Empty>
      ) : (
        <ul className="space-y-3">
          {items.map((it) => (
            <InboxRow key={it.id} item={it} now={now} canReply={canReply} onChange={load} />
          ))}
        </ul>
      )}
    </div>
  );
}

function InboxRow({ item, now, canReply, onChange }: { item: InboxItem; now: number; canReply: boolean; onChange: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reply() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/inbox/${item.id}/reply`, { method: "POST", json: { text } });
      setText("");
      setOpen(false);
      await onChange();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const markRead = () => {
    if (!item.readAt) void api("/api/inbox", { method: "POST", json: { action: "read", ids: [item.id] } }).then(onChange, () => {});
  };

  return (
    <li className={`rounded-xl border bg-white p-4 shadow-sm ${item.readAt ? "border-slate-200" : "border-indigo-300"}`} onMouseEnter={markRead}>
      <div className="flex items-start gap-3">
        <PlatformIcon id={item.platform} size={28} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="font-semibold">{item.author || "কেউ একজন"}</span>
            <span className="text-xs text-slate-400">
              {item.accountName ? `${item.accountName}-এ` : SHORT[item.platform]} ·{" "}
              <time dateTime={item.createdAt} title={when(item.createdAt)}>
                {now ? ago(item.createdAt, now) : ""}
              </time>
            </span>
            {!item.readAt && <span className="rounded-full bg-indigo-600 px-1.5 text-[10px] text-white">নতুন</span>}
          </div>
          <p translate="no" className="mt-1 whitespace-pre-line break-words text-sm">{item.body}</p>
          {item.postCaption && (
            <Link href={`/posts?open=${item.postId}`} className="mt-1 block truncate text-xs text-slate-400 hover:underline">
              পোস্ট: {item.postCaption}
            </Link>
          )}
          {item.repliedAt && (
            <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="text-xs text-emerald-700">✓ উত্তর দিয়েছেন {item.repliedByName ?? ""}</span>
              {item.replyText && <p className="mt-0.5 whitespace-pre-line">{item.replyText}</p>}
            </div>
          )}
          {open && (
            <div className="mt-3">
              <textarea
                autoFocus
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className={cx.input}
                placeholder={`${item.author ?? ""}-কে উত্তর লিখুন — এটি ${SHORT[item.platform]}-এ আপনার অ্যাকাউন্ট থেকে যাবে`}
                aria-label="উত্তর"
              />
              {error && <p className="mt-1 text-sm text-rose-700">{error}</p>}
              <div className="mt-2 flex gap-2">
                <button onClick={reply} disabled={busy || !text.trim()} className={cx.btn}>
                  {busy ? "পাঠানো হচ্ছে…" : "উত্তর পাঠান"}
                </button>
                <button onClick={() => setOpen(false)} className={cx.ghost}>
                  থাক
                </button>
              </div>
            </div>
          )}
          {!open && (
            <div className="mt-2 flex gap-3 text-sm">
              {canReply && item.canReply && (
                <button onClick={() => setOpen(true)} className="font-medium text-indigo-600 hover:underline">
                  {item.repliedAt ? "আবার উত্তর দিন" : "উত্তর দিন"}
                </button>
              )}
              {!item.canReply && <span className="text-xs text-slate-400">এই প্ল্যাটফর্মে এখান থেকে উত্তর দেওয়া যায় না</span>}
              {item.url && (
                <a href={item.url} target="_blank" rel="noreferrer" className="text-slate-500 hover:underline">
                  মূল জায়গায় দেখুন <Icon name="external" size={13} />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
