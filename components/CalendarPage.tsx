"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Post } from "@/lib/types";
import { PageHeader, useCan, useMe, usePlatformData } from "./AppShell";
import { SHORT, STAGE, bn, mediaUrl, stageOf, timeOnly, untouched, loc } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import PostCard from "./PostCard";
import { ErrorBox, api, cx, errText } from "./ui";
import { Icon } from "./icons";

// Week starts on Saturday, as is usual in Bangladesh.
const WEEKDAYS = ["শনি", "রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র"];
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const postDate = (p: Post) => new Date(p.scheduledAt ?? p.createdAt);
const startOfWeek = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 1) % 7));
const nowMs = () => Date.now();
const platformsOf = (p: Post) => [...new Set(p.targets.map((t) => t.platform))];

export default function CalendarPage() {
  const me = useMe();
  const canManageAll = useCan("post.manage_all");
  const canCreate = useCan("post.create");
  const { data } = usePlatformData();
  const [view, setView] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [platform, setPlatform] = useState("");
  const [brand, setBrand] = useState("");
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);

  const days = useMemo(() => {
    if (view === "week") {
      const s = startOfWeek(anchor);
      return Array.from({ length: 7 }, (_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i));
    }
    // 6 weeks, starting on the Saturday on or before the 1st
    const s = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    return Array.from({ length: 42 }, (_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i));
  }, [view, anchor]);

  const load = useCallback(async () => {
    const from = days[0];
    const last = days[days.length - 1];
    const to = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
    const q = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    if (platform) q.set("platform", platform);
    if (brand) q.set("brand", brand);
    try {
      const d = await api<{ posts: Post[] }>(`/api/posts?${q}`);
      setPosts(d.posts);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, [days, platform, brand]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the visible range
    void load();
  }, [load]);

  const byDay = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of posts ?? []) {
      const k = dayKey(postDate(p));
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const list of m.values()) list.sort((a, b) => postDate(a).getTime() - postDate(b).getTime());
    return m;
  }, [posts]);

  /** Drag a not-yet-sent scheduled post to another day: same time, new date. */
  const movable = (p: Post) =>
    Boolean(p.scheduledAt) && p.status !== "cancelled" && untouched(p) && (canManageAll || (canCreate && (p.createdById === me.id || p.assignedTo === me.id)));

  async function move(id: string, day: Date) {
    const p = posts?.find((x) => x.id === id);
    if (!p?.scheduledAt) return;
    const old = new Date(p.scheduledAt);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), old.getHours(), old.getMinutes());
    if (dayKey(at) === dayKey(old)) return;
    if (at.getTime() < nowMs()) {
      setError("অতীতের দিনে সরানো যায় না");
      return;
    }
    try {
      await api(`/api/posts/${id}`, { method: "PATCH", json: { scheduledAt: at.toISOString() } });
      await load();
    } catch (e) {
      setError(errText(e));
    }
  }

  const open = posts?.find((p) => p.id === openId);
  const today = dayKey(new Date());
  const shift = (n: number) => {
    setOpenId(null);
    setAnchor((a) => (view === "week" ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * n) : new Date(a.getFullYear(), a.getMonth() + n, 1)));
  };
  const heading =
    view === "month"
      ? anchor.toLocaleDateString(loc(), { month: "long", year: "numeric" })
      : `${days[0].toLocaleDateString(loc(), { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString(loc(), { day: "numeric", month: "short", year: "numeric" })}`;

  const chip = (p: Post, big: boolean) => {
    const st = stageOf(p);
    const canMove = movable(p);
    return (
      <button
        key={p.id}
        draggable={canMove}
        onDragStart={(e) => e.dataTransfer.setData("text/post", p.id)}
        onClick={() => setOpenId(p.id === openId ? null : p.id)}
        title={`${p.title || p.caption}${canMove ? "\n(টেনে অন্য দিনে সরানো যায়)" : ""}`}
        className={`w-full rounded-md text-left leading-tight hover:ring-1 hover:ring-indigo-300 ${p.id === openId ? "ring-2 ring-indigo-400" : ""} ${
          st === "cancelled" ? "line-through opacity-60" : ""
        } ${canMove ? "cursor-grab" : ""} ${big ? "border border-slate-200 bg-white p-1.5" : "px-1.5 py-0.5"}`}
        style={big ? { borderLeft: `3px solid ${STAGE[st].dot}` } : { background: `${STAGE[st].dot}1f` }}
      >
        {big ? (
          <>
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              {timeOnly(postDate(p).toISOString())}
              <span className="ml-auto flex gap-0.5">
                {platformsOf(p).slice(0, 5).map((id) => (
                  <PlatformIcon key={id} id={id} size={13} />
                ))}
              </span>
            </div>
            {p.media[0]?.mime.startsWith("image/") && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(p.id, p.media[0].file)} alt="" className="my-1 h-16 w-full rounded object-cover" loading="lazy" />
            )}
            <div translate="no" className="line-clamp-3 text-xs text-slate-700">{p.title || p.caption || "(ফাইল)"}</div>
            <div className="mt-0.5 text-[10px] text-slate-500">{STAGE[st].label}</div>
          </>
        ) : (
          <span className="flex items-center gap-1 text-[11px]">
            <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: STAGE[st].dot }} />
            <span className="flex-none text-slate-500">{timeOnly(postDate(p).toISOString())}</span>
            <span translate="no" className="truncate text-slate-700">{p.title || p.caption || "(ফাইল)"}</span>
            <span className="ml-auto flex flex-none gap-0.5">
              {platformsOf(p).slice(0, 3).map((id) => (
                <PlatformIcon key={id} id={id} size={11} />
              ))}
            </span>
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="ক্যালেন্ডার"
        subtitle="শিডিউল করা পোস্ট টেনে অন্য দিনে সরাতে পারবেন"
        actions={
          canCreate && (
            <Link href="/compose" className={cx.btn}>
              <Icon name="plus" size={16} strokeWidth={2.2} /> নতুন পোস্ট
            </Link>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="দেখার ধরন">
          {(["month", "week"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`px-3 py-1.5 text-sm ${view === v ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              {v === "month" ? "মাস" : "সপ্তাহ"}
            </button>
          ))}
        </div>
        <button onClick={() => shift(-1)} className={cx.btn2} aria-label="আগে">
          ‹
        </button>
        <span className="min-w-40 text-center font-semibold">{heading}</span>
        <button onClick={() => shift(1)} className={cx.btn2} aria-label="পরে">
          ›
        </button>
        <button
          onClick={() => {
            setOpenId(null);
            setAnchor(new Date());
          }}
          className="rounded-lg px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50"
        >
          আজ
        </button>
        <div className="ml-auto flex flex-wrap gap-2">
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={cx.select} aria-label="প্ল্যাটফর্ম">
            <option value="">সব প্ল্যাটফর্ম</option>
            {(data?.platforms ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {SHORT[p.id]}
              </option>
            ))}
          </select>
          {(data?.brands.length ?? 0) > 0 && (
            <select value={brand} onChange={(e) => setBrand(e.target.value)} className={cx.select} aria-label="ব্র্যান্ড">
              <option value="">সব ব্র্যান্ড</option>
              {data!.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-3 text-xs text-slate-500">
        {(["draft", "scheduled", "pending_approval", "published", "partial", "failed", "rejected"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: STAGE[s].dot }} />
            {STAGE[s].label}
          </span>
        ))}
      </div>

      <ErrorBox text={error} />

      <div className="overflow-x-auto">
        <div className="grid min-w-[700px] grid-cols-7 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
          {days.slice(0, 7).map((d, i) => (
            <div key={i} className="bg-slate-50 px-2 py-1.5 text-center text-xs font-medium text-slate-500">
              {WEEKDAYS[i]}
            </div>
          ))}
          {days.map((d) => {
            const k = dayKey(d);
            const list = byDay.get(k) ?? [];
            const dim = view === "month" && d.getMonth() !== anchor.getMonth();
            const max = view === "week" ? 50 : 4;
            return (
              <div
                key={d.toISOString()}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes("text/post")) {
                    e.preventDefault();
                    setDropDay(k);
                  }
                }}
                onDragLeave={() => setDropDay((x) => (x === k ? null : x))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropDay(null);
                  const id = e.dataTransfer.getData("text/post");
                  if (id) void move(id, d);
                }}
                className={`p-1.5 ${view === "week" ? "min-h-96" : "min-h-28"} ${dim ? "bg-slate-50 text-slate-400" : "bg-white"} ${
                  dropDay === k ? "outline-2 -outline-offset-2 outline-indigo-400" : ""
                }`}
              >
                <div
                  className={`mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${
                    k === today ? "bg-indigo-600 font-semibold text-white" : ""
                  }`}
                >
                  {bn(d.getDate())}
                </div>
                <div className={view === "week" ? "space-y-1.5" : "space-y-1"}>
                  {list.slice(0, max).map((p) => chip(p, view === "week"))}
                  {list.length > max && (
                    <button
                      onClick={() => {
                        setView("week");
                        setAnchor(d);
                      }}
                      className="px-1 text-[11px] text-indigo-600 hover:underline"
                    >
                      +{bn(list.length - max)}টি আরো
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {posts === null && !error && <p className="mt-4 text-slate-400">লোড হচ্ছে…</p>}

      {open && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">পোস্টের বিস্তারিত</h2>
            <button onClick={() => setOpenId(null)} className={cx.ghost} aria-label="বন্ধ করুন">
              <Icon name="x" size={16} /> বন্ধ
            </button>
          </div>
          <PostCard post={open} onChange={load} />
        </div>
      )}
    </div>
  );
}
