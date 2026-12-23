"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ROLE_LABELS, type Permission } from "@/lib/auth/permissions";
import type { Role } from "@/lib/db/schema";
import type { AppSettings } from "@/lib/settings";
import type { Notification } from "@/lib/types";
import { Icon, type IconName } from "./icons";
import { ago, bn } from "./meta";
import { LangToggle, useLang, useT } from "./i18n";
import { api, hardNavigate } from "./ui";

export interface Me {
  id: string;
  name: string;
  email: string;
  role: Role;
  permissions: Permission[];
  settings: AppSettings;
}

const MeContext = createContext<Me | null>(null);

export function useMe() {
  return useContext(MeContext)!;
}

export function useCan(p: Permission) {
  return useMe().permissions.includes(p);
}

export function useSettings() {
  return useMe().settings;
}

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  perm: Permission;
  keywords?: string;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "প্রকাশ",
    items: [
      { href: "/", label: "ড্যাশবোর্ড", icon: "home", perm: "post.view", keywords: "dashboard home" },
      { href: "/posts", label: "সব পোস্ট", icon: "list", perm: "post.view", keywords: "posts queue" },
      { href: "/calendar", label: "ক্যালেন্ডার", icon: "calendar", perm: "post.view", keywords: "calendar schedule" },
    ],
  },
  {
    title: "যোগাযোগ ও ফলাফল",
    items: [
      { href: "/inbox", label: "ইনবক্স", icon: "inbox", perm: "post.view", keywords: "inbox comments" },
      { href: "/analytics", label: "অ্যানালিটিক্স", icon: "chart", perm: "post.view", keywords: "analytics report" },
    ],
  },
  {
    title: "সম্পদ",
    items: [
      { href: "/library", label: "মিডিয়া লাইব্রেরি", icon: "image", perm: "post.view", keywords: "media library images" },
      { href: "/accounts", label: "অ্যাকাউন্ট ও ব্র্যান্ড", icon: "layers", perm: "post.view", keywords: "accounts channels brands" },
    ],
  },
  {
    title: "প্রশাসন",
    items: [
      { href: "/team", label: "টিম ও সেটিংস", icon: "users", perm: "team.manage", keywords: "team settings members" },
      { href: "/integrations", label: "API ও Webhook", icon: "plug", perm: "team.manage", keywords: "api webhook integrations" },
      { href: "/audit", label: "অডিট লগ", icon: "shield", perm: "audit.view", keywords: "audit log" },
    ],
  },
];
const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);
const COMPOSE: NavItem = { href: "/compose", label: "নতুন পোস্ট", icon: "pen", perm: "post.create", keywords: "compose new post write" };

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the theme set before paint
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  };
  return { dark, toggle };
}

const iconBtn =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { dark, toggle } = useTheme();
  const t = useT();
  const label = t(dark ? "লাইট মোড" : "ডার্ক মোড");
  return (
    <button onClick={toggle} className={`${iconBtn} ${className}`} aria-label={label} title={label}>
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}

function initials(name: string) {
  const parts = name.replace(/^(md\.?|mr\.?|mrs\.?)\s+/i, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex flex-none items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
      <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-black text-white shadow-sm">
        SH
      </span>
      <span className="text-[15px] font-bold tracking-tight">Social Hub</span>
    </Link>
  );
}

/** Signed-in layout: loads the current user, shows the sidebar, top bar and quick search. */
export default function AppShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const pathname = usePathname();
  const t = useT();
  const { setLang } = useLang();

  useEffect(() => {
    api<{ user: Omit<Me, "settings"> & { locale?: "bn" | "en" }; settings: AppSettings }>("/api/me").then(
      (d) => {
        setMe({ ...d.user, settings: d.settings });
        // a language chosen on another device follows the account, unless this browser has its own choice
        try {
          if (!localStorage.getItem("lang") && d.user.locale === "en") setLang("en");
        } catch {}
      },
      () => undefined,
    );
  }, [setLang]);

  // Ctrl/⌘+K opens quick search anywhere; Esc closes overlays.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "Escape") {
        setDrawer(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close the mobile drawer whenever the page changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setDrawer(false);
  }

  if (!me) return <ShellSkeleton />;

  const can = (p: Permission) => me.permissions.includes(p);
  const current = [...ALL_NAV, COMPOSE].find((n) => isActive(pathname, n.href));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-3">
        <Logo />
      </div>
      {can("post.create") && (
        <div className="px-3 pb-2 pt-1">
          <Link
            href="/compose"
            className="flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            <Icon name="plus" size={16} strokeWidth={2.2} />
            {t("নতুন পোস্ট")}
          </Link>
        </div>
      )}
      <nav aria-label="প্রধান মেনু" className="scroll-thin flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((g) => {
          const items = g.items.filter((n) => can(n.perm));
          if (!items.length) return null;
          return (
            <div key={g.title} className="mt-4">
              <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t(g.title)}</div>
              <ul className="space-y-0.5">
                {items.map((n) => {
                  const on = isActive(pathname, n.href);
                  return (
                    <li key={n.href}>
                      <Link
                        href={n.href}
                        aria-current={on ? "page" : undefined}
                        className={`group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          on ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        {on && <span aria-hidden className="absolute -left-3 top-1.5 h-6 w-1 rounded-r-full bg-indigo-600" />}
                        <Icon name={n.icon} className={on ? "text-indigo-600" : "text-slate-400 group-hover:text-slate-600"} />
                        {t(n.label)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <UserMenu me={me} />
        <p className="mt-2 px-2 text-[11px] text-slate-400">
          <Link href="/privacy" className="hover:underline">Privacy</Link> · <Link href="/terms" className="hover:underline">Terms</Link> · <Link href="/data-deletion" className="hover:underline">Data deletion</Link>
        </p>
      </div>
    </div>
  );

  return (
    <MeContext.Provider value={me}>
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t("মূল অংশে যান")}
      </a>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 flex-none border-r border-slate-200 bg-white lg:block">{sidebar}</aside>

        {/* Mobile drawer */}
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t("মেনু")}>
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-2xl">
              <button onClick={() => setDrawer(false)} className={`${iconBtn} absolute right-2 top-2.5`} aria-label={t("মেনু বন্ধ করুন")}>
                <Icon name="x" />
              </button>
              {sidebar}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/80 px-3 backdrop-blur-md sm:px-5">
            <button className={`${iconBtn} lg:hidden`} onClick={() => setDrawer(true)} aria-label={t("মেনু খুলুন")} aria-expanded={drawer}>
              <Icon name="menu" />
            </button>
            <div className="min-w-0 truncate text-sm font-semibold text-slate-700 lg:hidden">{current ? t(current.label) : "Social Hub"}</div>
            <button
              onClick={() => setPalette(true)}
              className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400 transition hover:border-slate-300 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:w-72 lg:ml-0"
              aria-label={t("খুঁজুন বা কোথাও যান (Ctrl+K)")}
            >
              <Icon name="search" size={16} />
              <span className="hidden sm:inline">{t("খুঁজুন বা কোথাও যান…")}</span>
              <kbd className="ml-auto hidden rounded border border-slate-200 bg-white px-1.5 font-sans text-[11px] text-slate-400 sm:inline">Ctrl K</kbd>
            </button>
            <div className="flex items-center gap-0.5 lg:ml-auto">
              <LangToggle />
              <ThemeToggle />
              <Bell />
            </div>
          </header>
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
        </div>
      </div>
      {palette && <CommandPalette me={me} onClose={() => setPalette(false)} />}
    </MeContext.Provider>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen" aria-busy="true" aria-label="লোড হচ্ছে">
      <div className="hidden w-64 flex-none border-r border-slate-200 bg-white p-4 lg:block">
        <div className="h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
        <div className="mt-6 h-10 animate-pulse rounded-lg bg-slate-100" />
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="mt-3 h-7 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </div>
      <div className="flex-1">
        <div className="h-14 border-b border-slate-200 bg-white" />
        <div className="mx-auto max-w-7xl p-6">
          <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200/70" />
          <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200/60" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function useDismiss(open: boolean, close: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return box;
}

function UserMenu({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const box = useDismiss(open, close);
  const t = useT();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    hardNavigate("/login");
  }
  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <Avatar name={me.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{me.name}</span>
          <span className="block truncate text-xs text-slate-500">{ROLE_LABELS[me.role]}</span>
        </span>
        <Icon name="chevronDown" size={16} className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <div className="border-b border-slate-100 px-3 py-2.5">
            <div className="truncate text-sm font-medium">{me.name}</div>
            <div className="truncate text-xs text-slate-500">{me.email}</div>
          </div>
          <Link role="menuitem" href="/profile" onClick={close} className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            <Icon name="shield" size={16} className="text-slate-400" /> {t("প্রোফাইল ও নিরাপত্তা")}
          </Link>
          {me.permissions.includes("team.manage") && (
            <Link role="menuitem" href="/team" onClick={close} className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <Icon name="settings" size={16} className="text-slate-400" /> {t("টিম ও সেটিংস")}
            </Link>
          )}
          <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">
            <Icon name="logout" size={16} /> {t("লগআউট")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Ctrl/⌘+K: jump to any page or start a post, fully keyboard driven. */
function CommandPalette({ me, onClose }: { me: Me; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const t = useT();
  const items = useMemo(() => {
    const all = [COMPOSE, ...ALL_NAV].filter((n) => me.permissions.includes(n.perm));
    const s = q.trim().toLowerCase();
    return s ? all.filter((n) => `${n.label} ${t(n.label)} ${n.keywords ?? ""}`.toLowerCase().includes(s)) : all;
  }, [q, me.permissions, t]);
  const postSearch = q.trim() ? { href: `/posts?q=${encodeURIComponent(q.trim())}`, label: t("পোস্টে খুঁজুন: “{q}”", { q: q.trim() }) } : null;
  const options = [...items.map((n) => ({ href: n.href, label: t(n.label), icon: n.icon })), ...(postSearch ? [{ ...postSearch, icon: "search" as IconName }] : [])];

  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && options[sel]) {
      go(options[sel].href);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="খুঁজুন">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4">
          <Icon name="search" className="text-slate-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={onKey}
            placeholder={t("পাতার নাম বা পোস্টের লেখা…")}
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-slate-400"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={options[sel] ? `cmd-${sel}` : undefined}
          />
          <kbd className="rounded border border-slate-200 px-1.5 text-[11px] text-slate-400">Esc</kbd>
        </div>
        <ul id="cmd-list" role="listbox" className="scroll-thin max-h-80 overflow-y-auto p-2">
          {options.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-400">{t("কিছু পাওয়া যায়নি")}</li>}
          {options.map((o, i) => (
            <li
              key={o.href}
              id={`cmd-${i}`}
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onClick={() => go(o.href)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${i === sel ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
            >
              <Icon name={o.icon} size={16} className={i === sel ? "text-indigo-600" : "text-slate-400"} />
              <span className="flex-1 truncate">{o.label}</span>
              {i === sel && <Icon name="chevronRight" size={14} />}
            </li>
          ))}
        </ul>
        <div className="flex gap-4 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
          <span>{t("↑↓ বাছাই")}</span>
          <span>{t("Enter খুলুন")}</span>
          <span>{t("Esc বন্ধ")}</span>
        </div>
      </div>
    </div>
  );
}

/** Notification bell: unread count, list, mark as read. Checks again every minute. */
function Bell() {
  const [data, setData] = useState<{ items: Notification[]; unread: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const close = useCallback(() => setOpen(false), []);
  const box = useDismiss(open, close);
  const router = useRouter();
  const t = useT();

  const load = useCallback(() => api<{ items: Notification[]; unread: number }>("/api/notifications").then(setData, () => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function markAll() {
    setData(await api("/api/notifications", { method: "POST", json: {} }));
  }
  async function openItem(n: Notification) {
    setOpen(false);
    if (!n.readAt) void api("/api/notifications", { method: "POST", json: { ids: [n.id] } }).then(() => load());
    if (n.link) router.push(n.link);
  }

  const unread = data?.unread ?? 0;
  return (
    <div className="relative" ref={box}>
      <button
        onClick={() => {
          setNow(Date.now());
          setOpen((o) => !o);
        }}
        className={`${iconBtn} relative`}
        aria-label={`নোটিফিকেশন${unread ? ` (${bn(unread)}টি নতুন)` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Icon name="bell" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 min-w-4 rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-4 text-white ring-2 ring-white">
            {unread > 99 ? "৯৯+" : bn(unread)}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-96 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl" role="dialog" aria-label="নোটিফিকেশন">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-semibold">{t("নোটিফিকেশন")}</span>
            {unread > 0 && (
              <button onClick={markAll} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">
                {t("সব পড়া হয়েছে")}
              </button>
            )}
          </div>
          <ul className="scroll-thin max-h-[26rem] overflow-y-auto">
            {!data?.items.length && (
              <li className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-slate-400">
                <Icon name="bell" size={28} className="text-slate-300" />
                {t("কোনো নোটিফিকেশন নেই")}
              </li>
            )}
            {data?.items.map((n) => (
              <li key={n.id} className="border-b border-slate-50 last:border-0">
                <button
                  onClick={() => openItem(n)}
                  className={`block w-full px-4 py-3 text-left text-sm transition hover:bg-slate-50 ${n.readAt ? "text-slate-500" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${n.readAt ? "bg-transparent" : "bg-indigo-500"}`} aria-label={n.readAt ? undefined : "নতুন"} />
                    <div className="min-w-0">
                      <div className={n.readAt ? "" : "font-medium text-slate-900"}>{n.title}</div>
                      {n.body && <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.body}</div>}
                      <div className="mt-1 text-[11px] text-slate-400">{ago(n.createdAt, now)}</div>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Platforms, connected accounts and brands — used by the composer, filters and accounts page. */
export function usePlatformData() {
  const [data, setData] = useState<{
    platforms: import("@/lib/types").PlatformInfo[];
    accounts: import("@/lib/types").AccountInfo[];
    brands: import("@/lib/types").Brand[];
  } | null>(null);
  const reload = useCallback(async () => {
    setData(await api("/api/platforms"));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    reload().catch(() => {});
  }, [reload]);
  return { data, reload };
}

/** Page heading used on every screen. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const t = useT();
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-slate-200 pb-5">
      <div className="min-w-0">
        <h1 className="text-[1.65rem] font-bold leading-tight tracking-tight text-slate-900">{t(title)}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{t(subtitle)}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
