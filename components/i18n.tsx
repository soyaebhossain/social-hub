"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { latinDigits, translate, translateText, type Lang } from "@/lib/i18n";
import { setLocale } from "@/components/meta";

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "bn", setLang: () => {} });

/** Holds the chosen language (saved in this browser, and on the account when signed in). */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("bn");
  // dates and numbers follow the language; set before any child renders
  setLocale(lang);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("lang");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved choice after hydration
      if (saved === "en" || saved === "bn") setLangState(saved);
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (lang === "en") return translatePage();
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("lang", l);
    } catch {}
    // remember it on the account too (ignored when signed out)
    void fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locale: l }) }).catch(() => {});
  }, []);

  // A new key re-renders the app from scratch in the chosen language, so switching
  // back to Bengali restores every text the page translator had changed.
  return (
    <LangContext.Provider value={{ lang, setLang }}>
      <Fragment key={lang}>{children}</Fragment>
    </LangContext.Provider>
  );
}

export function useLang() {
  return useContext(LangContext);
}

/** t("বাংলা লেখা", { name }) → English when the user chose English, else the Bengali. */
export function useT() {
  const { lang } = useContext(LangContext);
  return useCallback((text: string, vars?: Record<string, string | number>) => translate(text, lang, vars), [lang]);
}

/** Small বাংলা / EN switch. */
export function LangToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <button
      onClick={() => setLang(lang === "bn" ? "en" : "bn")}
      className={`inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${className}`}
      aria-label={lang === "bn" ? "Switch to English" : "বাংলায় দেখুন"}
      title={lang === "bn" ? "Switch to English" : "বাংলায় দেখুন"}
      translate="no"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
      </svg>
      {lang === "bn" ? "EN" : "বাং"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Page translator: while English is on, every Bengali text the app    */
/* shows — text, placeholders, tooltips, pop-up dialogs — is swapped   */
/* for its English from the dictionary, including text React adds or   */
/* changes later. Elements marked translate="no" (users' own posts and */
/* comments) are left as written.                                      */
/* ------------------------------------------------------------------ */

const BANGLA = /[ঀ-৿]/;
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);
const userContent = (el: Element) => !!el.closest("[translate='no'], [contenteditable='true']");

/** English for a whole string, keeping its surrounding spaces; null when there is none. */
function english(value: string): string | null {
  if (!BANGLA.test(value)) return null;
  const core = value.trim();
  const t = translateText(core);
  if (t !== null) return value.match(/^\s*/)![0] + latinDigits(t) + value.match(/\s*$/)![0];
  // no letters to translate, only Bengali digits (a count, a date)
  return /[ঀ-৥ৰ-৿]/.test(core) ? null : latinDigits(value);
}

function translatePage(): () => void {
  const original = new WeakMap<Text, string>(); // the Bengali React rendered
  const written = new WeakMap<Text, string>(); // what we put there instead

  // text inside a textarea is what the user typed; its placeholder is still UI
  const skip = (el: Element | null) => !el || SKIP_TAGS.has(el.tagName) || userContent(el);

  const sourceOf = (node: Text) => {
    const v = node.nodeValue ?? "";
    if (written.get(node) === v) return original.get(node) ?? v;
    original.set(node, v);
    return v;
  };
  const write = (node: Text, v: string) => {
    if (node.nodeValue !== v) node.nodeValue = v;
    written.set(node, v);
  };

  const single = (node: Text) => {
    const t = english(sourceOf(node));
    if (t !== null) write(node, t);
  };

  const text = (node: Text) => {
    const parent = node.parentElement;
    if (skip(parent)) return;
    // "{n}টি অ্যাকাউন্ট · {name}" renders as several text nodes: translate the
    // sentence as a whole when every child is text, so word order comes out right
    const kids = [...parent!.childNodes];
    const texts = kids.filter((k): k is Text => k.nodeType === Node.TEXT_NODE);
    if (texts.length > 1 && kids.every((k) => k.nodeType === Node.TEXT_NODE || k.nodeType === Node.COMMENT_NODE)) {
      const whole = texts.map(sourceOf).join("");
      const t = BANGLA.test(whole) ? translateText(whole.trim()) : null;
      if (t !== null) {
        texts.forEach((n, i) => write(n, i === 0 ? latinDigits(t) : ""));
        return;
      }
      texts.forEach(single);
      return;
    }
    single(node);
  };

  const attrs = (el: Element) => {
    if (userContent(el)) return;
    for (const name of ATTRS) {
      const v = el.getAttribute(name);
      if (!v) continue;
      const t = english(v);
      if (t !== null && t !== v) el.setAttribute(name, t);
    }
  };

  const scan = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) return text(root as Text);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    attrs(root as Element);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) text(n as Text);
      else attrs(n as Element);
    }
  };

  const title = () => {
    const t = english(document.title);
    if (t !== null) document.title = t;
  };

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") text(r.target as Text);
      else if (r.type === "attributes") attrs(r.target as Element);
      else r.addedNodes.forEach(scan);
    }
    title();
  });

  // after the first paint, so it never races React's hydration
  const frame = requestAnimationFrame(() => {
    scan(document.body);
    title();
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  });

  // confirm()/alert()/prompt() messages
  const { confirm, alert, prompt } = window;
  const say = (m?: unknown) => (typeof m === "string" ? (english(m) ?? m) : m);
  window.confirm = (m?: string) => confirm.call(window, say(m) as string);
  window.alert = (m?: unknown) => alert.call(window, say(m));
  window.prompt = (m?: string, d?: string) => prompt.call(window, say(m) as string, d);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    Object.assign(window, { confirm, alert, prompt });
  };
}
