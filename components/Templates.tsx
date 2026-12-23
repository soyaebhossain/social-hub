"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { api, cx, errText } from "./ui";

export interface Template {
  id: string;
  kind: "caption" | "hashtags";
  name: string;
  body: string;
}

/**
 * Pop-over list of saved captions or hashtag sets: click one to insert it,
 * or save the current text as a new one.
 */
export default function TemplatePicker({
  kind,
  current,
  onInsert,
  onClose,
}: {
  kind: "caption" | "hashtags";
  current: string;
  onInsert: (text: string) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<Template[] | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState(kind === "hashtags" ? (current.match(/#[\p{L}\p{N}_]+/gu) ?? []).join(" ") : current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    api<{ templates: Template[] }>("/api/templates").then(
      (d) => setList(d.templates),
      (e) => setError(errText(e)),
    );
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const d = await api<{ template: Template }>("/api/templates", { method: "POST", json: { kind, name, body } });
      setList((l) => [d.template, ...(l ?? [])]);
      setName("");
    } catch (err) {
      setError(errText(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(t: Template) {
    if (!confirm(`"${t.name}" মুছে ফেলবেন?`)) return;
    try {
      await api(`/api/templates/${t.id}`, { method: "DELETE" });
      setList((l) => l?.filter((x) => x.id !== t.id) ?? null);
    } catch (err) {
      setError(errText(err));
    }
  }

  const shown = (list ?? []).filter((t) => t.kind === kind && (!q || `${t.name} ${t.body}`.toLowerCase().includes(q.toLowerCase())));
  const title = kind === "caption" ? "ক্যাপশন টেমপ্লেট" : "হ্যাশট্যাগ সেট";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-modal aria-label={title} onClick={onClose}>
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="flex items-center gap-2 font-semibold">
            <Icon name={kind === "caption" ? "layers" : "hash"} size={18} className="text-indigo-600" /> {title}
          </h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="বন্ধ">
            <Icon name="x" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-3">
          {(list?.filter((t) => t.kind === kind).length ?? 0) > 5 && (
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="খুঁজুন…" className={`${cx.input} mb-3`} aria-label="খুঁজুন" />
          )}
          {list === null && !error && <p className="py-6 text-center text-sm text-slate-400">লোড হচ্ছে…</p>}
          {list && shown.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-400">
              {kind === "caption" ? "এখনো কোনো টেমপ্লেট নেই — নিচে বর্তমান লেখাটা সেভ করুন।" : "এখনো কোনো সেট নেই — নিচে বানান।"}
            </p>
          )}
          <ul className="space-y-2">
            {shown.map((t) => (
              <li key={t.id} className="group flex items-start gap-2 rounded-xl border border-slate-200 p-3 hover:border-indigo-300 hover:bg-indigo-50/40">
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    onInsert(t.body);
                    onClose();
                  }}
                >
                  <div className="text-sm font-medium">{t.name}</div>
                  <div translate="no" className={`mt-0.5 line-clamp-2 text-xs ${kind === "hashtags" ? "text-indigo-600" : "text-slate-500"}`}>{t.body}</div>
                </button>
                <button onClick={() => remove(t)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`${t.name} মুছুন`}>
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <form onSubmit={save} className="space-y-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="text-xs font-semibold text-slate-600">{kind === "caption" ? "বর্তমান লেখা টেমপ্লেট হিসেবে রাখুন" : "নতুন হ্যাশট্যাগ সেট"}</div>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="নাম (যেমন: অফার পোস্ট)" className={cx.input} required aria-label="নাম" />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={kind === "caption" ? 3 : 2}
            placeholder={kind === "caption" ? "লেখা" : "#offer #sale #dhaka"}
            className={cx.input}
            required
            aria-label="লেখা"
          />
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button disabled={saving || !name.trim() || !body.trim()} className={`${cx.btn} w-full justify-center disabled:opacity-50`}>
            {saving ? "সেভ হচ্ছে…" : "সেভ করুন"}
          </button>
        </form>
      </div>
    </div>
  );
}
