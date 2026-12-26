import Link from "next/link";
import type { ReactNode } from "react";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/data-deletion", label: "Data Deletion" },
];

/** Shared frame for the public legal pages (no sign-in needed). */
export default function LegalLayout({
  current,
  title,
  intro,
  updated,
  sections,
}: {
  current: string;
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
}) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
            <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-xs font-black text-white shadow-sm">
              SH
            </span>
            <span className="text-[15px] font-bold tracking-tight">Social Hub</span>
          </Link>
          <Link href="/" className="rounded-lg px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50">
            Open app →
          </Link>
        </div>
      </header>

      <div className="border-b border-slate-200 bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 text-white">
        <div className="mx-auto w-full max-w-5xl px-5 py-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-white/70">Legal</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-7 text-white/90">{intro}</p>
          <p className="mt-4 text-xs text-white/70">Last updated: {updated}</p>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-5xl gap-8 px-5 py-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="On this page" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">On this page</p>
            <ol className="space-y-1.5">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="flex gap-2 rounded-md py-0.5 text-slate-600 hover:text-indigo-600">
                    <span className="tabular w-4 flex-none text-slate-400">{i + 1}.</span>
                    <span>{s.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <nav aria-label="Legal pages" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Legal</p>
            <ul className="space-y-1">
              {LEGAL_LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={l.href === current ? "page" : undefined}
                    className={`block rounded-md px-2 py-1 ${l.href === current ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:text-indigo-600"}`}
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className={`scroll-mt-24 ${i > 0 ? "mt-9 border-t border-slate-100 pt-9" : ""}`}>
              <h2 className="flex items-center gap-3 text-lg font-semibold tracking-tight">
                <span className="tabular flex h-7 w-7 flex-none items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-600">{i + 1}</span>
                {s.title}
              </h2>
              <div className="mt-3 space-y-3 text-[15px] leading-7 text-slate-600 [&_a]:text-indigo-600 [&_a]:underline [&_strong]:font-semibold [&_strong]:text-slate-800 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
                {s.body}
              </div>
            </section>
          ))}
        </article>
      </div>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-slate-500">
          <span>© Social Hub</span>
          <span className="flex flex-wrap gap-x-5 gap-y-1">
            {LEGAL_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="hover:text-indigo-600 hover:underline">
                {l.label}
              </Link>
            ))}
          </span>
        </div>
      </footer>
    </div>
  );
}
