"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Post } from "@/lib/types";
import { PageHeader, useCan, usePlatformData } from "./AppShell";
import { SHORT, bn, stageOf } from "./meta";
import ImportCsv from "./ImportCsv";
import PostCard from "./PostCard";
import { Empty, api, cx } from "./ui";
import { Icon } from "./icons";

import { FILTER_KEYS, type Filters } from "./postFilters";

const QUICK: { label: string; set: Partial<Filters> }[] = [
  { label: "সব", set: {} },
  { label: "ড্রাফট", set: { status: "draft" } },
  { label: "অনুমোদন বাকি", set: { status: "pending_approval" } },
  { label: "শিডিউল করা", set: { view: "scheduled" } },
  { label: "পোস্ট হয়েছে", set: { view: "published" } },
  { label: "সমস্যা / ফেরত", set: { view: "problems" } },
  { label: "আমার দায়িত্বে", set: { assignee: "me" } },
];

const blank: Filters = { q: "", status: "", view: "", platform: "", account: "", brand: "", tag: "", assignee: "", open: "" };

export default function PostsPage({ initial }: { initial: Partial<Filters> }) {
  const canCreate = useCan("post.create");
  const { data } = usePlatformData();
  const [f, setF] = useState<Filters>({ ...blank, ...initial });
  const [q, setQ] = useState(initial.q ?? "");
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const scrolled = useRef(false);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<number | null>(null);

  useEffect(() => {
    api<{ members: { id: string; name: string }[] }>("/api/members").then((d) => setMembers(d.members), () => {});
    api<{ tags: string[] }>("/api/tags").then((d) => setTags(d.tags), () => {});
  }, []);

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.q === q ? x : { ...x, q })), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    for (const k of FILTER_KEYS) if (k !== "open" && f[k]) params.set(k, f[k]);
    params.set("limit", "100");
    const d = await api<{ posts: Post[] }>(`/api/posts?${params}`);
    setPosts(d.posts);
  }, [f]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on filter change
    load().catch(() => setPosts([]));
    // keep the address bar in step, so a filtered view can be shared
    const params = new URLSearchParams();
    for (const k of FILTER_KEYS) if (f[k]) params.set(k, f[k]);
    window.history.replaceState(null, "", `/posts${params.size ? `?${params}` : ""}`);
  }, [f, load]);

  // Refresh while something is on its way, so worker results show up by themselves.
  const waiting = posts?.some((p) => ["scheduled", "publishing"].includes(stageOf(p)) || p.targets.some((t) => t.nextAttemptAt));
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load().catch(() => {}), 30_000);
    return () => clearInterval(t);
  }, [waiting, load]);

  // ?open=<id>: show that post (fetch it if the filters hide it) and scroll to it
  const [opened, setOpened] = useState<Post | null>(null);
  useEffect(() => {
    if (!f.open) return;
    api<{ post: Post }>(`/api/posts/${f.open}`).then((d) => setOpened(d.post), () => {});
  }, [f.open]);
  useEffect(() => {
    if (!opened || scrolled.current) return;
    scrolled.current = true;
    setTimeout(() => document.getElementById(`post-${opened.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
  }, [opened]);

  const set = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch, open: "" }));
  const quickOn = (s: Partial<Filters>) =>
    (["status", "view", "assignee"] as const).every((k) => (s[k] ?? "") === f[k]);
  const accounts = (data?.accounts ?? []).filter((a) => !f.platform || a.platform === f.platform);
  const shown = posts ?? [];
  const list = opened && !shown.some((p) => p.id === opened.id) ? [opened, ...shown] : shown;
  const anyFilter = FILTER_KEYS.some((k) => k !== "open" && f[k]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="সব পোস্ট"
        subtitle="খুঁজুন, ফিল্টার করুন, অনুমোদন দিন, আবার চেষ্টা করুন"
        actions={
          canCreate && (
            <>
              <button onClick={() => setImporting(true)} className={cx.btn2}>
                <Icon name="upload" size={16} /> CSV ইমপোর্ট
              </button>
              <Link href="/compose" className={cx.btn}>
                <Icon name="plus" size={16} strokeWidth={2.2} /> নতুন পোস্ট
              </Link>
            </>
          )
        }
      />
      {importing && (
        <ImportCsv
          onClose={() => setImporting(false)}
          onDone={(n) => {
            setImporting(false);
            setImported(n);
            void load();
          }}
        />
      )}
      {imported !== null && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <Icon name="checkCircle" size={18} /> <span className="flex-1">{bn(imported)}টি পোস্ট তৈরি হয়েছে।</span>
          <button onClick={() => setImported(null)} aria-label="বন্ধ"><Icon name="x" size={16} /></button>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2">
        {QUICK.map((x) => (
          <button
            key={x.label}
            onClick={() => set({ status: "", view: "", assignee: "", ...x.set })}
            className={`${cx.chip} ${quickOn(x.set) ? cx.chipOn : cx.chipOff}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className={`${cx.card} mb-5 flex flex-wrap items-center gap-2 p-3`}>
        <div className="relative w-full">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ক্যাপশন, শিরোনাম বা ট্যাগে খুঁজুন…"
            className={`${cx.input} h-9 py-0 pl-9`}
            aria-label="খুঁজুন"
          />
        </div>
        <select value={f.platform} onChange={(e) => set({ platform: e.target.value, account: "" })} className={cx.select} aria-label="প্ল্যাটফর্ম">
          <option value="">সব প্ল্যাটফর্ম</option>
          {(data?.platforms ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {SHORT[p.id]}
            </option>
          ))}
        </select>
        <select value={f.account} onChange={(e) => set({ account: e.target.value })} className={cx.select} aria-label="অ্যাকাউন্ট">
          <option value="">সব অ্যাকাউন্ট</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {SHORT[a.platform]} · {a.name}
            </option>
          ))}
        </select>
        {(data?.brands.length ?? 0) > 0 && (
          <select value={f.brand} onChange={(e) => set({ brand: e.target.value })} className={cx.select} aria-label="ব্র্যান্ড">
            <option value="">সব ব্র্যান্ড</option>
            {data!.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <select value={f.tag} onChange={(e) => set({ tag: e.target.value })} className={cx.select} aria-label="ট্যাগ">
          <option value="">সব ট্যাগ</option>
          {[...new Set([...tags, ...(f.tag ? [f.tag] : [])])].map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
        <select
          value={f.assignee === "me" ? "" : f.assignee}
          onChange={(e) => set({ assignee: e.target.value })}
          className={cx.select}
          aria-label="দায়িত্বে"
        >
          <option value="">যে কারও দায়িত্বে</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        {anyFilter && (
          <button
            onClick={() => {
              setQ("");
              setF(blank);
            }}
            className={cx.ghost}
          >
            <Icon name="x" size={15} /> ফিল্টার মুছুন
          </button>
        )}
      </div>

      {posts === null ? (
        <div className="space-y-3" aria-busy="true" aria-label="লোড হচ্ছে">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Empty
          icon={anyFilter ? "filter" : "file"}
          action={
            !anyFilter && canCreate ? (
              <Link href="/compose" className={cx.btn}>
                <Icon name="plus" size={16} strokeWidth={2.2} /> প্রথম পোস্ট লিখুন
              </Link>
            ) : undefined
          }
        >
          {anyFilter ? "এই ফিল্টারে কোনো পোস্ট নেই" : "এখনো কোনো পোস্ট নেই"}
        </Empty>
      ) : (
        <>
          <p className="mb-2 text-xs font-medium text-slate-500">{bn(shown.length)}টি পোস্ট</p>
          <div className="space-y-3">
            {list.map((post) => (
              <div key={post.id} className={opened?.id === post.id ? "rounded-xl ring-2 ring-indigo-400" : ""}>
                <PostCard post={post} onChange={load} defaultComments={opened?.id === post.id && post.commentCount > 0} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
