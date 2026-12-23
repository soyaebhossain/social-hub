"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { PlatformId, Post } from "@/lib/types";
import { PageHeader, useCan, useMe, usePlatformData } from "./AppShell";
import { STAGE, ago, bn, mediaUrl, stageOf, timeOnly, when, loc } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { Banner, api, cx } from "./ui";
import { Icon, type IconName } from "./icons";
import { useLang, useT } from "./i18n";

interface Stats {
  total: number;
  drafts: number;
  pending: number;
  scheduled: number;
  published: number;
  published7: number;
  failed: number;
  mine: number;
  unread_inbox: number;
  accounts: number;
}

interface Activity {
  id: string;
  action: string;
  postId: string | null;
  who: string;
  platform: PlatformId | null;
  account: string | null;
  createdAt: string;
}

const ACTION_TEXT: Record<string, string> = {
  "post.created": "নতুন পোস্ট দিয়েছেন",
  "post.draft": "ড্রাফট সেভ করেছেন",
  "post.submitted": "অনুমোদনের জন্য পাঠিয়েছেন",
  "post.approved": "পোস্ট অনুমোদন করেছেন",
  "post.rejected": "পোস্ট ফেরত পাঠিয়েছেন",
  "post.edited": "পোস্ট এডিট করেছেন",
  "post.cancelled": "পোস্ট বাতিল করেছেন",
  "post.comment": "মন্তব্য করেছেন",
  "post.published": "পোস্ট হয়েছে",
  "post.failed": "পোস্ট যায়নি",
  "post.retry": "আবার চেষ্টা করেছেন",
  "inbox.reply": "ইনবক্সে উত্তর দিয়েছেন",
  "account.connected": "অ্যাকাউন্ট যুক্ত করেছেন",
};

export default function Dashboard() {
  const me = useMe();
  const t = useT();
  const tr = t; // the KPI loop below names its item `t`
  const { lang } = useLang();
  const num = (n: number) => (lang === "en" ? n.toLocaleString("en") : bn(n));
  const canCreate = useCan("post.create");
  const canApprove = useCan("post.approve");
  const { data: platformData } = usePlatformData();
  const [stats, setStats] = useState<Stats | null>(null);
  const [upcoming, setUpcoming] = useState<Post[] | null>(null);
  const [attention, setAttention] = useState<Post[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [now, setNow] = useState(0);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [s, up, pend, mine, act] = await Promise.all([
      api<{ stats: Stats }>("/api/stats"),
      api<{ posts: Post[] }>("/api/posts?view=scheduled&limit=50"),
      canApprove ? api<{ posts: Post[] }>("/api/posts?status=pending_approval&limit=10") : Promise.resolve({ posts: [] as Post[] }),
      api<{ posts: Post[] }>("/api/posts?assignee=me&limit=20"),
      api<{ items: Activity[] }>("/api/activity"),
    ]);
    setStats(s.stats);
    setUpcoming(up.posts.sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "")).slice(0, 6));
    const mineOpen = mine.posts.filter((p) => ["draft", "rejected"].includes(p.status));
    const seen = new Set<string>();
    setAttention([...pend.posts, ...mineOpen].filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 6));
    setActivity(act.items);
    setNow(Date.now());
  }, [canApprove]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    load().catch((e) => setBanner({ kind: "err", text: String(e) }));
    const t = setInterval(() => void load().catch(() => {}), 60_000);
    return () => clearInterval(t);
  }, [load]);

  const troubled = (platformData?.accounts ?? []).filter((a) => a.expiringSoon || (!a.ready && a.note?.includes("মেয়াদ")));

  const tiles: { label: string; value?: number; sub?: string; href: string; icon: IconName; tone: string; alert?: boolean }[] = [
    { label: "মোট পোস্ট", value: stats?.total, sub: stats ? t("{n}টি ড্রাফট", { n: num(stats.drafts) }) : undefined, href: "/posts", icon: "file", tone: "bg-slate-100 text-slate-600" },
    { label: "শিডিউল করা", value: stats?.scheduled, sub: "সামনে যাবে", href: "/posts?view=scheduled", icon: "calendar", tone: "bg-indigo-50 text-indigo-600" },
    { label: "পোস্ট হয়েছে", value: stats?.published, sub: stats ? t("গত ৭ দিনে {n}টি অ্যাকাউন্টে", { n: num(stats.published7) }) : undefined, href: "/posts?view=published", icon: "send", tone: "bg-emerald-50 text-emerald-600" },
    { label: "অনুমোদন বাকি", value: stats?.pending, sub: "রিভিউর অপেক্ষায়", href: "/posts?status=pending_approval", icon: "clock", tone: "bg-amber-50 text-amber-700" },
    { label: "ব্যর্থ", value: stats?.failed, sub: "নজর দরকার", href: "/posts?view=problems", icon: "alert", tone: "bg-rose-50 text-rose-600", alert: !!stats?.failed },
    { label: "ইনবক্স", value: stats?.unread_inbox, sub: "না-পড়া মন্তব্য", href: "/inbox", icon: "inbox", tone: "bg-sky-50 text-sky-700" },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title={t("স্বাগতম, {name}", { name: me.name.split(" ")[0] })}
        subtitle="একবার লিখুন — সব প্ল্যাটফর্মে যাক। আজকের অবস্থা এক নজরে।"
        actions={
          canCreate && (
            <Link href="/compose" className={cx.btn}>
              <Icon name="plus" size={16} strokeWidth={2.2} /> {t("নতুন পোস্ট")}
            </Link>
          )
        }
      />
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {troubled.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
          <Icon name="alert" size={18} />
          <span className="min-w-0 flex-1">
            <b>{t("{n}টি অ্যাকাউন্টে নজর দরকার:", { n: num(troubled.length) })}</b>{" "}
            {troubled.map((a) => `${a.name} (${a.expiringSoon && a.expiresAt ? tr("{0}-এ মেয়াদ শেষ", { 0: new Date(a.expiresAt).toLocaleDateString(loc(), { day: "numeric", month: "short" }) }) : tr(a.note ?? "সেটআপ বাকি")})`).join(" · ")}
          </span>
          <Link href="/accounts" className={cx.btn2}>
            {t("আবার Connect করুন")}
          </Link>
        </div>
      )}
      {stats?.accounts === 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
          <Icon name="info" size={18} />
          <span className="flex-1">{t("এখনো কোনো সোশ্যাল অ্যাকাউন্ট যুক্ত হয়নি। প্রথমে অ্যাকাউন্ট যুক্ত করুন, তারপর পোস্ট করুন।")}</span>
          <Link href="/accounts" className={cx.btn}>
            {t("অ্যাকাউন্ট যুক্ত করুন")}
          </Link>
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className={`${cx.card} group p-4 transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md ${t.alert ? "!border-rose-200" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-500">{tr(t.label)}</span>
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${t.tone}`}>
                <Icon name={t.icon} size={16} />
              </span>
            </div>
            <div className="tabular mt-2 text-3xl font-bold tracking-tight text-slate-900">{t.value === undefined ? "–" : num(t.value)}</div>
            {t.sub && <div className="mt-0.5 truncate text-xs text-slate-400">{tr(t.sub)}</div>}
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Upcoming */}
        <section className={`${cx.card} lg:col-span-2`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className={cx.sectionTitle}>{t("সামনে যা যাবে")}</h2>
            <Link href="/calendar" className="inline-flex items-center gap-0.5 text-sm font-medium text-indigo-600 hover:text-indigo-800">
              {t("ক্যালেন্ডার")} <Icon name="chevronRight" size={14} />
            </Link>
          </div>
          {upcoming === null && <p className="text-sm text-slate-400">{t("লোড হচ্ছে…")}</p>}
          {upcoming?.length === 0 && <p className="py-6 text-center text-sm text-slate-400">{t("কিছু শিডিউল করা নেই")}</p>}
          <ul className="divide-y divide-slate-100">
            {upcoming?.map((p) => (
              <li key={p.id}>
                <Link href={`/posts?open=${p.id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-slate-50">
                  <div className="w-24 flex-none text-sm">
                    <div className="font-medium">{new Date(p.scheduledAt!).toLocaleDateString(loc(), { day: "numeric", month: "short" })}</div>
                    <div className="text-xs text-slate-500">{timeOnly(p.scheduledAt!)}</div>
                  </div>
                  {p.media[0]?.mime.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl(p.id, p.media[0].file)} alt="" className="h-10 w-10 flex-none rounded-lg object-cover" />
                  ) : (
                    <div className="h-10 w-10 flex-none rounded-lg bg-slate-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div translate="no" className="truncate text-sm">{p.title || p.caption || "ফাইল-পোস্ট"}</div>
                    <div className="mt-0.5 flex gap-1">
                      {[...new Set(p.targets.map((t) => t.platform))].map((id) => (
                        <PlatformIcon key={id} id={id} size={16} />
                      ))}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Needs attention */}
        <section className={cx.card}>
          <h2 className={`mb-3 ${cx.sectionTitle}`}>{t("আপনার নজর দরকার")}</h2>
          {attention.length === 0 && <p className="flex flex-col items-center gap-2 py-6 text-center text-sm text-slate-400"><Icon name="checkCircle" size={24} className="text-emerald-500" />{t("সব ঠিক আছে")}</p>}
          <ul className="space-y-2">
            {attention.map((p) => {
              const s = stageOf(p);
              return (
                <li key={p.id}>
                  <Link
                    href={s === "pending_approval" ? `/posts?open=${p.id}` : `/compose?id=${p.id}`}
                    className="block rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"
                  >
                    <span className={`rounded-full border px-2 py-0.5 text-xs ${STAGE[s].cls}`}>{STAGE[s].label}</span>
                    <div translate="no" className="mt-1 truncate">{p.title || p.caption || "ফাইল-পোস্ট"}</div>
                    <div className="text-xs text-slate-400">{p.createdBy}</div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Activity */}
      <section className={`${cx.card} mt-6`}>
        <h2 className={`mb-3 ${cx.sectionTitle}`}>{t("সাম্প্রতিক কার্যকলাপ")}</h2>
        {activity.length === 0 && <p className="py-4 text-center text-sm text-slate-400">{t("এখনো কিছু হয়নি")}</p>}
        <ul className="divide-y divide-slate-100">
          {activity.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
              {a.platform ? <PlatformIcon id={a.platform} size={18} /> : <span className="h-[18px] w-[18px] rounded-full bg-slate-200" />}
              <span className="min-w-0 flex-1">
                <span className="font-medium">{a.who}</span> {ACTION_TEXT[a.action] ?? a.action}
                {a.account && <span className="text-slate-500"> — {a.account}</span>}
                {a.postId && (
                  <Link href={`/posts?open=${a.postId}`} className="ml-1 text-indigo-600 hover:underline">
                    দেখুন
                  </Link>
                )}
              </span>
              <time dateTime={a.createdAt} title={when(a.createdAt)} className="flex-none text-xs text-slate-400">
                {now ? ago(a.createdAt, now) : ""}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
