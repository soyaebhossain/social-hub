"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PlatformId } from "@/lib/types";
import { PageHeader, useCan, usePlatformData } from "./AppShell";
import { SHORT, bn, when, loc } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { Banner, api, cx, errText } from "./ui";
import { Icon } from "./icons";

type Metric = "views" | "likes" | "comments" | "shares";
type Row = { posts: number; likes: number; comments: number; shares: number; views: number };
type Day = Row & { day: string };
type ByPlatform = Row & { platform: PlatformId };
type Top = Row & { postId: string; platform: PlatformId; accountName: string; url: string | null; publishedAt: string; label: string; score: number };
interface Data {
  days: number;
  daily: Day[];
  byPlatform: ByPlatform[];
  top: Top[];
  totals: Row & { updatedAt: string | null };
}

const METRICS: { id: Metric; label: string }[] = [
  { id: "views", label: "দেখা" },
  { id: "likes", label: "লাইক" },
  { id: "comments", label: "মন্তব্য" },
  { id: "shares", label: "শেয়ার" },
];

/** Round a max up to a friendly axis value (1, 2, 5 × 10ⁿ). */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
const short = (n: number) => (n >= 1e6 ? `${bn(+(n / 1e6).toFixed(1))}M` : n >= 1e3 ? `${bn(+(n / 1e3).toFixed(1))}K` : bn(n));
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(loc(), { day: "numeric", month: "short" });

export default function AnalyticsPage() {
  const canRefresh = useCan("post.create");
  const { data: pd } = usePlatformData();
  const [days, setDays] = useState(30);
  const [brand, setBrand] = useState("");
  const [metric, setMetric] = useState<Metric>("views");
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [asTable, setAsTable] = useState(false);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ days: String(days) });
    if (brand) q.set("brand", brand);
    setData(await api<Data>(`/api/analytics?${q}`));
  }, [days, brand]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on filter change
    load().catch((e) => setBanner({ kind: "err", text: errText(e) }));
  }, [load]);

  async function refresh() {
    setBusy(true);
    try {
      const d = await api<{ updated: number }>("/api/analytics", { method: "POST" });
      await load();
      setBanner({ kind: "ok", text: `${bn(d.updated)}টি পোস্টের সংখ্যা হালনাগাদ হয়েছে` });
    } catch (e) {
      setBanner({ kind: "err", text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  // Every day of the period, so days without posts show as zero instead of vanishing.
  const series = useMemo(() => {
    if (!data) return [];
    const map = new Map(data.daily.map((d) => [d.day, d]));
    const out: Day[] = [];
    const end = new Date();
    for (let i = data.days - 1; i >= 0; i--) {
      const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push(map.get(key) ?? { day: key, posts: 0, likes: 0, comments: 0, shares: 0, views: 0 });
    }
    return out;
  }, [data]);

  const t = data?.totals;
  const metricLabel = METRICS.find((m) => m.id === metric)!.label;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="অ্যানালিটিক্স"
        subtitle={
          t?.updatedAt ? `সংখ্যাগুলো শেষ আনা হয়েছে ${when(t.updatedAt)}-এ — প্রতি কয়েক ঘণ্টায় নিজে থেকে হালনাগাদ হয়` : "প্ল্যাটফর্ম থেকে লাইক, মন্তব্য, শেয়ার ও দেখার সংখ্যা"
        }
        actions={
          <>
            <Link href={`/reports?days=${days}`} className={cx.btn2}>
              <Icon name="download" size={16} /> রিপোর্ট / PDF
            </Link>
            {canRefresh && (
              <button onClick={refresh} disabled={busy} className={cx.btn2}>
                <Icon name="refresh" size={16} className={busy ? "animate-spin" : ""} />
                {busy ? "আনা হচ্ছে…" : "এখনই হালনাগাদ"}
              </button>
            )}
          </>
        }
      />
      <Banner banner={banner} onClose={() => setBanner(null)} />

      {/* Filters: one row above the charts */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="সময়কাল">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              aria-pressed={days === d}
              className={`px-3 py-1.5 text-sm ${days === d ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              গত {bn(d)} দিন
            </button>
          ))}
        </div>
        {(pd?.brands.length ?? 0) > 0 && (
          <select value={brand} onChange={(e) => setBrand(e.target.value)} className={cx.select} aria-label="ব্র্যান্ড">
            <option value="">সব ব্র্যান্ড</option>
            {pd!.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { label: "পোস্ট হয়েছে", v: t?.posts, sub: "অ্যাকাউন্ট ধরে" },
          { label: "দেখা", v: t?.views },
          { label: "লাইক / রিঅ্যাকশন", v: t?.likes },
          { label: "মন্তব্য", v: t?.comments },
          { label: "শেয়ার / রিপোস্ট", v: t?.shares },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm text-slate-500">{k.label}</div>
            <div className="mt-1 text-3xl font-bold tracking-tight">{k.v === undefined ? "–" : bn(k.v ?? 0)}</div>
            {k.sub && <div className="text-xs text-slate-400">{k.sub}</div>}
          </div>
        ))}
      </div>

      {data && t?.posts === 0 && (
        <p className="mt-6 rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
          এই সময়ে কোনো পোস্ট প্রকাশ হয়নি। পোস্ট হলে কয়েক ঘণ্টার মধ্যে এখানে সংখ্যা আসবে।
        </p>
      )}

      {data && (t?.posts ?? 0) > 0 && (
        <>
          <section className={`${cx.card} mt-6`}>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">দিনভিত্তিক {metricLabel}</h2>
              <span className="text-xs text-slate-400">(যেদিন পোস্ট প্রকাশ হয়েছে, সেই দিনে গোনা)</span>
              <div className="ml-auto flex flex-wrap gap-1">
                {METRICS.map((m) => (
                  <button key={m.id} onClick={() => setMetric(m.id)} className={`${cx.chip} ${metric === m.id ? cx.chipOn : cx.chipOff}`} aria-pressed={metric === m.id}>
                    {m.label}
                  </button>
                ))}
                <button onClick={() => setAsTable((x) => !x)} className={cx.ghost} aria-pressed={asTable}>
                  {asTable ? "চার্ট দেখুন" : "টেবিল দেখুন"}
                </button>
              </div>
            </div>
            {asTable ? <DailyTable series={series} /> : <ColumnChart series={series} metric={metric} label={metricLabel} />}
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-5">
            <section className={`${cx.card} lg:col-span-2`}>
              <h2 className="mb-4 font-semibold">প্ল্যাটফর্ম অনুযায়ী {metricLabel}</h2>
              <PlatformBars rows={data.byPlatform} metric={metric} />
            </section>
            <section className={`${cx.card} lg:col-span-3`}>
              <h2 className="mb-1 font-semibold">সেরা পোস্ট</h2>
              <p className="mb-3 text-xs text-slate-400">স্কোর = লাইক + ২×মন্তব্য + ৩×শেয়ার</p>
              <TopTable rows={data.top} />
            </section>
          </div>
        </>
      )}
      <p className="mt-6 text-xs text-slate-400">
        সব প্ল্যাটফর্ম সব সংখ্যা দেয় না (যেমন ব্লগ ও Telegram-এ লাইক নেই, কিছু প্ল্যাটফর্মে “দেখা” পেতে আলাদা অনুমতি লাগে) — সেগুলো ০ দেখায়।
      </p>
    </div>
  );
}

/** One series, one hue: columns on a shared baseline, crosshair-style hover tooltip. */
function ColumnChart({ series, metric, label }: { series: Day[]; metric: Metric; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...series.map((d) => d[metric])));
  const ticks = [max, max / 2, 0];
  const h = 220;
  const ticksX = [0, Math.floor((series.length - 1) / 2), series.length - 1];
  const hd = hover === null ? null : series[hover];

  return (
    <div className="flex gap-2" role="img" aria-label={`দিনভিত্তিক ${label}, সর্বোচ্চ ${bn(Math.max(...series.map((d) => d[metric])))}`}>
      {/* y axis */}
      <div className="relative w-10 flex-none text-right text-[11px] tabular-nums text-slate-500" style={{ height: h }}>
        {ticks.map((v, i) => (
          <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: (i / 2) * h }}>
            {short(v)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height: h }} onMouseLeave={() => setHover(null)}>
          {/* gridlines + baseline */}
          {ticks.map((_, i) => (
            <div
              key={i}
              className="absolute inset-x-0 border-t"
              style={{ top: (i / 2) * h, borderColor: i === 2 ? "var(--viz-axis)" : "var(--viz-grid)" }}
            />
          ))}
          <div className="absolute inset-0 flex items-end" style={{ gap: series.length > 40 ? 1 : 2 }}>
            {series.map((d, i) => {
              const v = d[metric];
              const pct = (v / max) * 100;
              return (
                <div
                  key={d.day}
                  className="relative flex h-full min-w-0 flex-1 items-end"
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  tabIndex={0}
                  aria-label={`${dayLabel(d.day)}: ${bn(v)} ${label}`}
                >
                  {hover === i && <div className="absolute inset-0 rounded-t bg-slate-500/10" />}
                  <div
                    className="relative w-full"
                    style={{
                      height: v > 0 ? `max(${pct}%, 2px)` : 0,
                      background: "var(--viz-1)",
                      borderRadius: "4px 4px 0 0",
                      opacity: hover === null || hover === i ? 1 : 0.55,
                    }}
                  />
                </div>
              );
            })}
          </div>
          {hd && (
            <div
              className="pointer-events-none absolute top-2 z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
              style={{
                left: `${((hover! + 0.5) / series.length) * 100}%`,
                transform: hover! > series.length / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)",
              }}
            >
              <div className="font-semibold">{dayLabel(hd.day)}</div>
              <div className="mt-1 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm" style={{ background: "var(--viz-1)" }} />
                {label}: <span className="font-semibold tabular-nums">{bn(hd[metric])}</span>
              </div>
              <div className="text-slate-500">{bn(hd.posts)}টি পোস্ট</div>
            </div>
          )}
        </div>
        {/* x axis */}
        <div className="relative mt-1 h-4 text-[11px] text-slate-500">
          {[...new Set(ticksX)].map((i) => (
            <span
              key={i}
              className="absolute whitespace-nowrap"
              style={{
                left: `${((i + 0.5) / series.length) * 100}%`,
                transform: i === 0 ? "translateX(-25%)" : i === series.length - 1 ? "translateX(-75%)" : "translateX(-50%)",
              }}
            >
              {dayLabel(series[i].day)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function DailyTable({ series }: { series: Day[] }) {
  const rows = series.filter((d) => d.posts > 0).reverse();
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm tabular-nums">
        <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
          <tr>
            <th className="py-1.5 font-medium">দিন</th>
            <th className="py-1.5 text-right font-medium">পোস্ট</th>
            {METRICS.map((m) => (
              <th key={m.id} className="py-1.5 text-right font-medium">
                {m.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((d) => (
            <tr key={d.day}>
              <td className="py-1.5">{dayLabel(d.day)}</td>
              <td className="py-1.5 text-right">{bn(d.posts)}</td>
              {METRICS.map((m) => (
                <td key={m.id} className="py-1.5 text-right">
                  {bn(d[m.id])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="py-4 text-center text-sm text-slate-400">কোনো দিন নেই</p>}
    </div>
  );
}

/** Ranked horizontal bars, one hue; the platform icon and name carry identity, the number is printed. */
function PlatformBars({ rows, metric }: { rows: ByPlatform[]; metric: Metric }) {
  const sorted = [...rows].sort((a, b) => b[metric] - a[metric]);
  const max = Math.max(1, ...sorted.map((r) => r[metric]));
  if (!sorted.length) return <p className="text-sm text-slate-400">কিছু নেই</p>;
  return (
    <ul className="space-y-3">
      {sorted.map((r) => (
        <li key={r.platform} title={`${SHORT[r.platform]}: ${bn(r[metric])} (${bn(r.posts)}টি পোস্ট)`}>
          <div className="mb-1 flex items-center gap-2 text-sm">
            <PlatformIcon id={r.platform} size={16} />
            <span>{SHORT[r.platform]}</span>
            <span className="text-xs text-slate-400">{bn(r.posts)}টি পোস্ট</span>
            <span className="ml-auto font-semibold tabular-nums">{bn(r[metric])}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: "var(--viz-grid)" }}>
            <div className="h-full rounded-full" style={{ width: `${(r[metric] / max) * 100}%`, background: "var(--viz-1)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TopTable({ rows }: { rows: Top[] }) {
  if (!rows.length) return <p className="text-sm text-slate-400">কিছু নেই</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1.5 font-medium">পোস্ট</th>
            <th className="py-1.5 text-right font-medium">দেখা</th>
            <th className="py-1.5 text-right font-medium">লাইক</th>
            <th className="py-1.5 text-right font-medium">মন্তব্য</th>
            <th className="py-1.5 text-right font-medium">শেয়ার</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {rows.map((r, i) => (
            <tr key={`${r.postId}-${r.platform}-${i}`}>
              <td className="max-w-xs py-2 pr-3">
                <div className="flex items-center gap-2">
                  <PlatformIcon id={r.platform} size={16} />
                  <a
                    href={r.url ?? `/posts?open=${r.postId}`}
                    target={r.url ? "_blank" : undefined}
                    rel="noreferrer"
                    className="truncate hover:underline"
                    title={r.label}
                  >
                    {r.label || "(ফাইল)"}
                  </a>
                </div>
                <div className="pl-6 text-xs text-slate-400">
                  {r.accountName} · {when(r.publishedAt)}
                </div>
              </td>
              <td className="py-2 text-right">{bn(r.views)}</td>
              <td className="py-2 text-right">{bn(r.likes)}</td>
              <td className="py-2 text-right">{bn(r.comments)}</td>
              <td className="py-2 text-right">{bn(r.shares)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
