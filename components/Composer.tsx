"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AccountInfo, MediaAsset, PlatformId, PlatformInfo, Post } from "@/lib/types";
import { PageHeader, useCan, useMe, usePlatformData, useSettings } from "./AppShell";
import { AiPanel } from "./AiPanel";
import CropImage from "./CropImage";
import TemplatePicker from "./Templates";
import { Icon, type IconName } from "./icons";
import { LibraryPicker } from "./LibraryPicker";
import { COLORS, STAGE, SHORT, bn, mediaUrl, stageOf, toLocalInput, untouched, when, loc } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { Badge, Banner, Spinner, api, cx, errText } from "./ui";

/** A file in the composer: new from the computer, from the library, or already in the post. */
type Item =
  | { kind: "new"; key: string; file: File; url: string; mime: string; name: string }
  | { kind: "lib"; key: string; asset: MediaAsset; url: string; mime: string; name: string }
  | { kind: "kept"; key: string; file: string; url: string; mime: string; name: string };

interface Member {
  id: string;
  name: string;
}

const newKey = () => crypto.randomUUID();
const inAnHour = () => toLocalInput(new Date(Date.now() + 3600_000));
const nowLocal = () => toLocalInput(new Date());

/** Quick schedule choices, worked out when clicked. */
const PRESETS: { label: string; at: () => Date }[] = [
  { label: "১ ঘণ্টা পর", at: () => new Date(Date.now() + 3600_000) },
  {
    label: "আজ সন্ধ্যা ৭টা",
    at: () => {
      const d = new Date();
      d.setHours(19, 0, 0, 0);
      return d;
    },
  },
  {
    label: "কাল সকাল ৯টা",
    at: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
  {
    label: "কাল সন্ধ্যা ৭টা",
    at: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(19, 0, 0, 0);
      return d;
    },
  },
];
interface Suggest {
  queue: string[];
  best: { source: "yours" | "general"; times: { weekday: number; hour: number; next: string }[] };
}

const shortWhen = (iso: string) =>
  new Date(iso).toLocaleString(loc(), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const isPast = (local: string) => new Date(local).getTime() < Date.now() - 60_000;

const NEEDS: Record<NonNullable<PlatformInfo["limits"]["requires"]>, string> = {
  video: "ভিডিও লাগবে",
  image: "ছবি লাগবে",
  media: "ছবি বা ভিডিও লাগবে",
};

const parseTags = (s: string) =>
  s
    .split(/[,\n]/)
    .map((t) => t.trim().replace(/^#/, ""))
    .filter(Boolean);

export default function Composer({ editId }: { editId?: string }) {
  const me = useMe();
  const router = useRouter();
  const canApprove = useCan("post.approve");
  const { approvalRequired } = useSettings();
  const needsApproval = approvalRequired && !canApprove;
  const { data } = usePlatformData();
  const [members, setMembers] = useState<Member[]>([]);

  const [editing, setEditing] = useState<Post | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [clientKey, setClientKey] = useState(newKey);
  const [brandId, setBrandId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");
  const [showTitle, setShowTitle] = useState(false);
  const [caption, setCaption] = useState("");
  const [overrides, setOverrides] = useState<Partial<Record<PlatformId, string>>>({});
  const [tab, setTab] = useState<"all" | PlatformId>("all");
  const [items, setItems] = useState<Item[]>([]);
  const [firstComment, setFirstComment] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [assignedTo, setAssignedTo] = useState("");
  const [later, setLater] = useState(false);
  const [at, setAt] = useState(inAnHour);
  const [repeatDays, setRepeatDays] = useState(0);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [addToLibrary, setAddToLibrary] = useState(true);
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [showAi, setShowAi] = useState(false);
  const [picker, setPicker] = useState<"caption" | "hashtags" | null>(null);
  const [cropKey, setCropKey] = useState<string | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [previewFor, setPreviewFor] = useState<PlatformId | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dirty, setDirty] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api<{ members: Member[] }>("/api/members").then((d) => setMembers(d.members), () => {});
    api<Suggest>("/api/schedule/suggest").then(setSuggest, () => {});
  }, []);

  // Open an existing draft / waiting post for editing.
  useEffect(() => {
    if (!editId) return;
    api<{ post: Post }>(`/api/posts/${editId}`).then(
      ({ post }) => {
        if (post.status === "cancelled" || !untouched(post)) {
          setLoadError("এই পোস্ট পাঠানো শুরু হয়ে গেছে বা বাতিল — আর এডিট করা যাবে না।");
          return;
        }
        setEditing(post);
        setTitle(post.title);
        setShowTitle(Boolean(post.title));
        setCaption(post.caption);
        setOverrides(post.overrides);
        setSelected(new Set(post.targets.map((t) => t.accountId).filter((x): x is string => Boolean(x))));
        setBrandId(post.brandId ?? "");
        setFirstComment(post.firstComment);
        setTags(post.tags);
        setAssignedTo(post.assignedTo ?? "");
        setRepeatDays(post.repeatDays ?? 0);
        if (post.scheduledAt) {
          setLater(true);
          setAt(toLocalInput(new Date(post.scheduledAt)));
        }
        setItems(
          post.media.map((m) => ({ kind: "kept", key: m.file, file: m.file, url: mediaUrl(post.id, m.file), mime: m.mime, name: m.originalName })),
        );
      },
      (e) => setLoadError(errText(e)),
    );
  }, [editId]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const platforms = useMemo(() => data?.platforms ?? [], [data]);
  const info = (id: PlatformId) => platforms.find((p) => p.id === id)!;
  const accounts = useMemo(
    () => (data?.accounts ?? []).filter((a) => !brandId || a.brandId === brandId || !a.brandId),
    [data, brandId],
  );
  const chosen = useMemo(() => (data?.accounts ?? []).filter((a) => selected.has(a.id)), [data, selected]);
  const chosenPlatforms = useMemo(() => [...new Set(chosen.map((a) => a.platform))], [chosen]);
  const brand = data?.brands.find((b) => b.id === brandId);

  const hasVideo = items.some((i) => i.mime.startsWith("video/"));
  const hasImage = items.some((i) => i.mime.startsWith("image/"));
  const meets = (p: PlatformInfo) =>
    !p.limits.requires || (p.limits.requires === "video" ? hasVideo : p.limits.requires === "image" ? hasImage : hasVideo || hasImage);

  const textFor = (id: PlatformId) => (overrides[id]?.trim() ? overrides[id]! : caption);

  const problems = useMemo(() => {
    const out: { text: string; blocking: boolean }[] = [];
    for (const id of chosenPlatforms) {
      const p = platforms.find((x) => x.id === id);
      if (!p) continue;
      const len = (overrides[id]?.trim() ? overrides[id]! : caption).length;
      if (len > p.limits.maxChars) out.push({ text: `${SHORT[id]}: লেখা ${bn(len)} অক্ষর, সীমা ${bn(p.limits.maxChars)}`, blocking: true });
      if (!meets(p) && p.limits.requires) out.push({ text: `${SHORT[id]}: ${NEEDS[p.limits.requires]}`, blocking: true });
      const images = items.filter((i) => i.mime.startsWith("image/")).length;
      if (images > p.limits.maxImages && p.limits.maxImages > 0)
        out.push({ text: `${SHORT[id]}: সর্বোচ্চ ${bn(p.limits.maxImages)}টি ছবি যাবে, বাকিগুলো বাদ পড়বে`, blocking: false });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenPlatforms, platforms, overrides, caption, items]);
  const blocking = problems.filter((p) => p.blocking);

  const touch = () => setDirty(true);
  const toggle = (id: string) => {
    touch();
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const readyAccounts = accounts.filter((a) => a.ready);
  const allOn = readyAccounts.length > 0 && readyAccounts.every((a) => selected.has(a.id));
  const toggleAll = () => {
    touch();
    setSelected(allOn ? new Set() : new Set(readyAccounts.map((a) => a.id)));
  };

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    touch();
    setItems((cur) => [
      ...cur,
      ...[...list].map((file) => ({ kind: "new" as const, key: newKey(), file, url: URL.createObjectURL(file), mime: file.type, name: file.name })),
    ]);
  };
  const removeItem = (key: string) =>
    setItems((cur) => {
      const it = cur.find((i) => i.key === key);
      if (it?.kind === "new") URL.revokeObjectURL(it.url);
      return cur.filter((i) => i.key !== key);
    });

  const insertText = (s: string) => {
    const el = textRef.current;
    const value = tab === "all" ? caption : (overrides[tab] ?? "");
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + s + value.slice(end);
    if (tab === "all") setCaption(next);
    else setOverrides((o) => ({ ...o, [tab]: next }));
    touch();
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + s.length, start + s.length);
    });
  };

  const fcPlatforms = chosenPlatforms.filter((id) => platforms.find((p) => p.id === id)?.firstComment);
  const supportsFirstComment = fcPlatforms.length > 0;
  const badTime = later && (!at || isPast(at));
  const hasContent = Boolean(caption.trim()) || items.length > 0;
  const canSubmit = !busy && chosen.length > 0 && hasContent && blocking.length === 0 && !badTime;

  function reset() {
    setClientKey(newKey());
    setTitle("");
    setShowTitle(false);
    setCaption("");
    setOverrides({});
    items.forEach((i) => i.kind === "new" && URL.revokeObjectURL(i.url));
    setItems([]);
    setFirstComment("");
    setTags([]);
    setAssignedTo("");
    setLater(false);
    setAt(inAnHour());
    setTab("all");
    setDirty(false);
  }

  async function save(action: "draft" | "submit") {
    setBusy(action);
    setBanner(null);
    const fd = new FormData();
    fd.append("action", action);
    fd.append("title", title);
    fd.append("caption", caption);
    fd.append("clientKey", clientKey);
    fd.append("firstComment", supportsFirstComment ? firstComment : "");
    fd.append("tags", tags.join(","));
    fd.append("assignedTo", assignedTo);
    fd.append("brandId", brandId);
    if (addToLibrary) fd.append("addToLibrary", "1");
    if (later && at) fd.append("scheduledAt", new Date(at).toISOString());
    if (later && repeatDays) fd.append("repeatDays", String(repeatDays));
    for (const a of chosen) fd.append("accounts", a.id);
    for (const id of chosenPlatforms) if (overrides[id]?.trim()) fd.append(`override_${id}`, overrides[id]!);
    for (const i of items) {
      if (i.kind === "new") fd.append("files", i.file);
      if (i.kind === "lib") fd.append("libraryIds", i.asset.id);
      if (i.kind === "kept") fd.append("keepMedia", i.file);
    }
    try {
      const url = editing ? `/api/posts/${editing.id}` : "/api/posts";
      const d = await api<{ post: Post; duplicate?: boolean }>(url, { method: editing ? "PUT" : "POST", body: fd });
      const p = d.post;
      const stage = stageOf(p);
      const ok = p.targets.filter((t) => t.status === "success").length;
      const text = d.duplicate
        ? "এই পোস্টটি আগেই পাঠানো হয়েছে — দ্বিতীয়বার পোস্ট করা হয়নি"
        : stage === "draft"
          ? "ড্রাফট সেভ হয়েছে — পরে “সব পোস্ট” থেকে খুলে শেষ করতে পারবেন"
          : stage === "pending_approval"
            ? "অনুমোদনের জন্য পাঠানো হয়েছে — Manager বা Admin অনুমোদন দিলে পোস্ট হবে"
            : stage === "scheduled"
              ? `শিডিউল হয়েছে — ${when(p.scheduledAt!)}-এ নিজে থেকেই পোস্ট হবে`
              : ok === p.targets.length
                ? `সব ${bn(ok)}টি অ্যাকাউন্টে পোস্ট হয়েছে`
                : `${bn(ok)}/${bn(p.targets.length)}টি অ্যাকাউন্টে সফল — “সব পোস্ট”-এ বিস্তারিত দেখুন`;
      const good = stage !== "failed" && stage !== "partial";
      setDirty(false);
      if (editing) {
        router.push(`/posts?open=${p.id}`);
        return;
      }
      setBanner({ kind: good ? "ok" : "err", text });
      reset();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setBanner({ kind: "err", text: `সেভ করা যায়নি: ${errText(e)}` });
    } finally {
      setBusy(null);
    }
  }

  // Ctrl/⌘+Enter sends, Ctrl/⌘+S saves a draft.
  const saveRef = useRef(save);
  const stateRef = useRef({ canSubmit, canDraft: false });
  useEffect(() => {
    saveRef.current = save;
    stateRef.current = { canSubmit, canDraft: !busy && (hasContent || chosen.length > 0) };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "Enter" && stateRef.current.canSubmit) {
        e.preventDefault();
        void saveRef.current("submit");
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (stateRef.current.canDraft) void saveRef.current("draft");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Banner banner={{ kind: "err", text: loadError }} onClose={() => router.push("/posts")} />
        <Link href="/posts" className={cx.btn2}>
          সব পোস্টে ফিরে যান
        </Link>
      </div>
    );
  }

  const previewPlatform = previewFor && chosenPlatforms.includes(previewFor) ? previewFor : chosenPlatforms[0];
  const byPlatform = platforms
    .map((p) => ({ p, list: accounts.filter((a) => a.platform === p.id) }))
    .filter((g) => g.list.length > 0);
  const editStage = editing ? stageOf(editing) : null;
  const currentText = tab === "all" ? caption : (overrides[tab] ?? "");
  const submitLabel = needsApproval ? "অনুমোদনে পাঠান" : later ? "শিডিউল করুন" : "এখনই পোস্ট করুন";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title={editing ? "পোস্ট এডিট" : "নতুন পোস্ট"}
        subtitle="একবার লিখুন — বেছে নেওয়া সব অ্যাকাউন্টে যাবে। ডানে দেখুন কেমন দেখাবে।"
        actions={
          <>
            {editStage && <Badge tone="indigo">{STAGE[editStage].label}</Badge>}
            <button onClick={() => setShowAi((s) => !s)} className={cx.btn2} aria-expanded={showAi}>
              <Icon name="sparkles" size={16} className="text-violet-600" /> AI সহকারী
            </button>
          </>
        }
      />
      <Banner banner={banner} onClose={() => setBanner(null)} />
      {editing?.status === "rejected" && editing.reviewNote && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <Icon name="alert" size={18} className="mt-0.5" />
          <span>
            <b>ফেরত পাঠানোর কারণ:</b> {editing.reviewNote}
          </span>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          {showAi && (
            <AiPanel
              brandId={brandId}
              brandName={brand?.name}
              hasVoice={Boolean(brand?.voice)}
              platforms={chosenPlatforms}
              draft={caption}
              onUse={(text, per) => {
                touch();
                setCaption(text);
                if (per) setOverrides((o) => ({ ...o, ...per }));
              }}
              onImage={(asset) => {
                touch();
                setItems((cur) => [...cur, { kind: "lib", key: newKey(), asset, url: `/api/library/${asset.id}`, mime: asset.mime, name: asset.originalName }]);
              }}
              onClose={() => setShowAi(false)}
            />
          )}

          {/* 1. Channels */}
          <Step
            n={1}
            title="কোথায় যাবে"
            done={chosen.length > 0}
            aside={
              <div className="flex items-center gap-2">
                {(data?.brands.length ?? 0) > 0 && (
                  <select
                    value={brandId}
                    onChange={(e) => {
                      touch();
                      setBrandId(e.target.value);
                    }}
                    className={cx.select}
                    aria-label="ব্র্যান্ড"
                  >
                    <option value="">সব ব্র্যান্ড</option>
                    {data!.brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                {readyAccounts.length > 1 && (
                  <button onClick={toggleAll} className={cx.ghost}>
                    {allOn ? "সব বাদ দিন" : "সব বাছুন"}
                  </button>
                )}
              </div>
            }
          >
            {!data && (
              <div className="flex gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-11 w-40 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            )}
            {data && byPlatform.length === 0 && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <Icon name="info" size={18} className="text-slate-400" />
                <span className="flex-1">কোনো অ্যাকাউন্ট যুক্ত নেই।</span>
                <Link href="/accounts" className={cx.btn}>
                  অ্যাকাউন্ট যুক্ত করুন
                </Link>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {byPlatform.map(({ p, list }) =>
                list.map((a) => <AccountTile key={a.id} a={a} p={p} on={selected.has(a.id)} meets={meets(p)} onToggle={() => toggle(a.id)} />),
              )}
            </div>
            {chosen.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                {bn(chosen.length)}টি অ্যাকাউন্ট · {chosenPlatforms.map((id) => SHORT[id]).join(", ")}
              </p>
            )}
          </Step>

          {/* 2. Content */}
          <Step n={2} title="কী লিখবেন" done={hasContent}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={`relative overflow-hidden rounded-xl border bg-white transition focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-500/15 ${
                dragging ? "border-indigo-400" : "border-slate-300"
              }`}
            >
              {dragging && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-indigo-50 text-sm font-medium text-indigo-700">
                  <Icon name="upload" size={28} />
                  ছেড়ে দিন — ফাইল যোগ হবে
                </div>
              )}

              {/* Per-platform tabs */}
              {chosenPlatforms.length > 0 && (
                <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-slate-200 px-2" role="tablist" aria-label="কোন প্ল্যাটফর্মের লেখা">
                  <TabBtn on={tab === "all"} onClick={() => setTab("all")}>
                    <Icon name="layers" size={14} /> সবার জন্য
                  </TabBtn>
                  {chosenPlatforms.map((id) => (
                    <TabBtn key={id} on={tab === id} onClick={() => setTab(id)}>
                      <PlatformIcon id={id} size={14} /> {SHORT[id]}
                      {overrides[id]?.trim() && <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-label="আলাদা লেখা আছে" />}
                    </TabBtn>
                  ))}
                </div>
              )}
              {tab !== "all" && (
                <div className="flex items-center justify-between gap-2 bg-indigo-50 px-4 py-2 text-xs text-indigo-700">
                  <span>শুধু {SHORT[tab]}-এর জন্য আলাদা লেখা। খালি রাখলে মূল লেখাই যাবে।</span>
                  {overrides[tab]?.trim() ? (
                    <button
                      onClick={() => setOverrides((o) => ({ ...o, [tab]: "" }))}
                      className="font-medium hover:underline"
                    >
                      মূল লেখায় ফিরুন
                    </button>
                  ) : (
                    <button onClick={() => setOverrides((o) => ({ ...o, [tab]: caption }))} className="font-medium hover:underline">
                      মূল লেখা কপি করুন
                    </button>
                  )}
                </div>
              )}

              {showTitle && (
                <input
                  id="title"
                  value={title}
                  onChange={(e) => {
                    touch();
                    setTitle(e.target.value);
                  }}
                  className="w-full border-b border-slate-100 bg-transparent px-4 pt-3 pb-2 text-base font-semibold outline-none placeholder:font-normal placeholder:text-slate-400"
                  placeholder="শিরোনাম (ব্লগ, YouTube, Reddit, Pinterest-এর জন্য)"
                  aria-label="শিরোনাম"
                />
              )}
              <textarea
                ref={textRef}
                value={currentText}
                onChange={(e) => {
                  touch();
                  if (tab === "all") setCaption(e.target.value);
                  else setOverrides((o) => ({ ...o, [tab]: e.target.value }));
                }}
                rows={7}
                placeholder={tab === "all" ? "কী শেয়ার করতে চান? #হ্যাশট্যাগ দিলে ব্লগে লেবেলও হবে" : `${SHORT[tab]}-এর জন্য লেখা…`}
                className="block min-h-40 w-full resize-y bg-transparent px-4 py-3 text-[15px] leading-relaxed outline-none placeholder:text-slate-400"
                aria-label={tab === "all" ? "ক্যাপশন" : `${SHORT[tab]}-এর ক্যাপশন`}
              />

              {items.length > 0 && (
                <ul className="flex flex-wrap gap-2 px-4 pb-3" aria-label="যুক্ত ফাইল">
                  {items.map((f) => (
                    <li key={f.key} className="group relative h-20 w-20 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
                      {f.mime.startsWith("video/") ? (
                        <video src={f.url} className="h-full w-full object-cover" muted />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.url} alt={f.name} className="h-full w-full object-cover" />
                      )}
                      <button
                        onClick={() => removeItem(f.key)}
                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-90 transition hover:bg-black/80 group-hover:opacity-100"
                        aria-label={`${f.name} সরান`}
                      >
                        <Icon name="x" size={13} strokeWidth={2.4} />
                      </button>
                      {f.mime.startsWith("image/") && f.mime !== "image/gif" && (
                        <button
                          onClick={() => setCropKey(f.key)}
                          className="absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white opacity-90 transition hover:bg-black/80 group-hover:opacity-100"
                          aria-label={`${f.name} ক্রপ করুন`}
                          title="ক্রপ"
                        >
                          <Icon name="crop" size={13} strokeWidth={2.2} />
                        </button>
                      )}
                      <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] text-white">
                        {f.mime.startsWith("video/") ? "ভিডিও" : f.kind === "lib" ? "লাইব্রেরি" : "ছবি"}
                      </span>
                    </li>
                  ))}
                  <li>
                    <button
                      onClick={() => fileInput.current?.click()}
                      className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 transition hover:border-indigo-400 hover:text-indigo-600"
                    >
                      <Icon name="plus" size={18} /> আরও
                    </button>
                  </li>
                </ul>
              )}

              {/* Toolbar */}
              <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 bg-slate-50/70 px-2 py-1.5">
                <ToolBtn icon="image" label="ছবি / ভিডিও" onClick={() => fileInput.current?.click()} />
                <ToolBtn icon="grid" label="লাইব্রেরি" onClick={() => setShowLibrary(true)} />
                <ToolBtn icon="sparkles" label="AI" onClick={() => setShowAi(true)} className="text-violet-600" />
                <ToolBtn icon="file" label={showTitle ? "শিরোনাম সরান" : "শিরোনাম"} onClick={() => {
                  if (showTitle) setTitle("");
                  setShowTitle((s) => !s);
                }} />
                <ToolBtn icon="layers" label="টেমপ্লেট" onClick={() => setPicker("caption")} />
                <ToolBtn icon="hash" label="হ্যাশট্যাগ সেট" onClick={() => setPicker("hashtags")} hideLabel title="হ্যাশট্যাগ সেট" />
                <div className="ml-auto flex flex-wrap items-center gap-1.5 pr-1">
                  {(tab === "all" ? chosenPlatforms : [tab]).map((id) => {
                    const p = platforms.find((x) => x.id === id);
                    if (!p || p.limits.maxChars >= 100000) return null;
                    return <CharMeter key={id} id={id} len={textFor(id).length} max={p.limits.maxChars} />;
                  })}
                  {chosenPlatforms.length === 0 && <span className="tabular text-xs text-slate-400">{bn(caption.length)} অক্ষর</span>}
                </div>
              </div>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>ফাইল টেনে এনে লেখার ঘরে ছাড়ুন, বা উপরের বাটন দিন।</span>
              {items.some((i) => i.kind === "new") && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={addToLibrary} onChange={(e) => setAddToLibrary(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
                  নতুন ফাইল লাইব্রেরিতেও রাখুন
                </label>
              )}
            </div>
          </Step>

          {/* 3. When */}
          <Step n={3} title="কখন যাবে" done={!badTime}>
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="radiogroup" aria-label="কখন পোস্ট হবে">
              <Segment on={!later} onClick={() => setLater(false)} icon="send">
                এখনই
              </Segment>
              <Segment
                on={later}
                onClick={() => {
                  touch();
                  setLater(true);
                }}
                icon="calendar"
              >
                শিডিউল
              </Segment>
            </div>
            {later && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((p) => {
                    const v = toLocalInput(p.at());
                    const past = isPast(v);
                    return (
                      <button
                        key={p.label}
                        disabled={past}
                        onClick={() => {
                          touch();
                          setAt(v);
                        }}
                        className={`${cx.chip} ${at === v ? cx.chipOn : cx.chipOff} disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="datetime-local"
                    value={at}
                    min={nowLocal()}
                    onChange={(e) => {
                      touch();
                      setAt(e.target.value);
                    }}
                    className={`${cx.input} w-auto`}
                    aria-label="পোস্টের সময়"
                    aria-invalid={badTime || undefined}
                  />
                  {at && !badTime && (
                    <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                      <Icon name="clock" size={15} className="text-indigo-500" /> {when(new Date(at).toISOString())}
                    </span>
                  )}
                </div>
                {badTime && <p className="text-xs font-medium text-rose-600">{at ? "এই সময় পার হয়ে গেছে — সামনের কোনো সময় দিন" : "সময় বেছে নিন"}</p>}
                {suggest && (suggest.queue.length > 0 || suggest.best.times.length > 0) && (
                  <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                    {suggest.queue.length > 0 && (
                      <div>
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                          <Icon name="list" size={14} /> কিউর পরের খালি সময়
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {suggest.queue.slice(0, 4).map((q) => {
                            const v = toLocalInput(new Date(q));
                            return (
                              <button key={q} type="button" onClick={() => { touch(); setAt(v); }} className={`${cx.chip} ${at === v ? cx.chipOn : cx.chipOff}`}>
                                {shortWhen(q)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {suggest.best.times.length > 0 && (
                      <div>
                        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600" title={suggest.best.source === "yours" ? "আপনার আগের পোস্টের লাইক-কমেন্ট-শেয়ার দেখে" : "এখনো যথেষ্ট ডেটা নেই — সাধারণ ভালো সময়"}>
                          <Icon name="sparkles" size={14} /> {suggest.best.source === "yours" ? "আপনার সেরা সময়" : "সাধারণত ভালো সময়"}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {suggest.best.times.slice(0, 4).map((b) => {
                            const v = toLocalInput(new Date(b.next));
                            return (
                              <button key={b.next} type="button" onClick={() => { touch(); setAt(v); }} className={`${cx.chip} ${at === v ? cx.chipOn : cx.chipOff}`}>
                                {shortWhen(b.next)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Icon name="repeat" size={15} className="text-slate-400" />
                  <label htmlFor="repeat" className="font-medium text-slate-700">বারবার পোস্ট</label>
                  <select
                    id="repeat"
                    value={repeatDays}
                    onChange={(e) => { touch(); setRepeatDays(Number(e.target.value)); }}
                    className={`${cx.input} w-auto py-1.5`}
                  >
                    <option value={0}>একবারই</option>
                    <option value={1}>প্রতিদিন</option>
                    <option value={7}>প্রতি সপ্তাহে</option>
                    <option value={14}>প্রতি ২ সপ্তাহে</option>
                    <option value={30}>প্রতি ৩০ দিনে</option>
                    <option value={90}>প্রতি ৯০ দিনে</option>
                  </select>
                  {repeatDays > 0 && <span className="text-xs text-slate-500">প্রতিবার পোস্ট হওয়ার পর পরেরটা নিজে থেকে শিডিউল হবে (Evergreen)।</span>}
                </div>
              </div>
            )}
          </Step>

          {/* 4. More options */}
          <details className={`${cx.card} group p-0`} open={Boolean(firstComment || tags.length || assignedTo) || undefined}>
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <Icon name="settings" size={15} />
              </span>
              <span className="flex-1">
                <span className={cx.sectionTitle}>আরও অপশন</span>
                <span className="ml-2 text-sm text-slate-500">প্রথম মন্তব্য, ট্যাগ, দায়িত্ব</span>
              </span>
              <Icon name="chevronDown" size={18} className="text-slate-400 transition group-open:rotate-180" />
            </summary>
            <div className="grid gap-5 border-t border-slate-100 px-5 py-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={cx.label} htmlFor="first-comment">
                  প্রথম মন্তব্য
                </label>
                <textarea
                  id="first-comment"
                  rows={2}
                  value={firstComment}
                  onChange={(e) => {
                    touch();
                    setFirstComment(e.target.value);
                  }}
                  disabled={!supportsFirstComment}
                  placeholder={supportsFirstComment ? "যেমন: বিস্তারিত এখানে 👉 https://…" : "Facebook, Instagram, X, LinkedIn, Threads, Bluesky, YouTube বা Reddit বেছে নিলে চালু হবে"}
                  className={`${cx.input} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70`}
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  {supportsFirstComment
                    ? `পোস্টের ঠিক পরে নিজের অ্যাকাউন্ট থেকে যাবে: ${fcPlatforms.map((id) => SHORT[id]).join(", ")}`
                    : "লিংক বা হ্যাশট্যাগ রাখার ভালো জায়গা — মূল লেখা পরিষ্কার থাকে।"}
                </p>
              </div>
              <div>
                <label className={cx.label} htmlFor="tags">
                  ট্যাগ
                </label>
                <TagInput
                  id="tags"
                  value={tags}
                  onChange={(t) => {
                    touch();
                    setTags(t);
                  }}
                />
                <p className="mt-1.5 text-xs text-slate-500">নিজেদের খোঁজা ও ফিল্টারের জন্য — Enter বা কমা দিয়ে যোগ করুন</p>
              </div>
              <div>
                <label className={cx.label} htmlFor="assign">
                  দায়িত্ব দিন
                </label>
                <select
                  id="assign"
                  value={assignedTo}
                  onChange={(e) => {
                    touch();
                    setAssignedTo(e.target.value);
                  }}
                  className={`${cx.select} h-10 w-full`}
                >
                  <option value="">— কাউকে না —</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.id === me.id ? " (আমি)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </details>

          {/* Action bar */}
          <div className="sticky bottom-3 z-20 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg">
            {problems.length > 0 && (
              <ul className="mb-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {problems.map((p) => (
                  <li key={p.text} className="flex items-start gap-1.5">
                    <Icon name="alert" size={13} className="mt-0.5" /> {p.text}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => save("draft")} disabled={busy !== null || (!hasContent && !chosen.length)} className={cx.btn2} title="Ctrl+S">
                {busy === "draft" ? <Spinner /> : <Icon name="file" size={16} />}
                {busy === "draft" ? "সেভ হচ্ছে…" : "ড্রাফট সেভ"}
              </button>
              <span className="hidden min-w-0 flex-1 truncate text-xs text-slate-500 sm:inline">
                {chosen.length === 0
                  ? "প্রথমে অ্যাকাউন্ট বাছুন"
                  : !hasContent
                    ? "লেখা বা ফাইল দিন"
                    : needsApproval
                      ? "অনুমোদন পেলে তবেই পোস্ট হবে"
                      : later && !badTime
                        ? `${when(new Date(at).toISOString())}-এ যাবে`
                        : "এখনই যাবে"}
                {dirty && <span className="ml-2 text-amber-600">· সেভ হয়নি</span>}
              </span>
              <button onClick={() => save("submit")} disabled={!canSubmit} className={`${cx.btn} ml-auto h-10 px-5`} title="Ctrl+Enter">
                {busy === "submit" ? <Spinner /> : <Icon name={later ? "calendar" : "send"} size={16} />}
                {busy === "submit" ? "পাঠানো হচ্ছে…" : submitLabel}
                {chosen.length > 0 && busy !== "submit" && (
                  <span className="tabular rounded-md bg-white/20 px-1.5 text-xs">{bn(chosen.length)}</span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Preview */}
        <aside className="xl:sticky xl:top-20 xl:self-start">
          <div className={`${cx.card} p-4`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className={cx.sectionTitle}>প্রিভিউ</h2>
              <span className="text-[11px] text-slate-400">আনুমানিক</span>
            </div>
            {chosenPlatforms.length > 1 && (
              <div className="scroll-thin mb-3 flex gap-1 overflow-x-auto" role="tablist" aria-label="কোন প্ল্যাটফর্মের প্রিভিউ">
                {chosenPlatforms.map((id) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={previewPlatform === id}
                    onClick={() => setPreviewFor(id)}
                    title={SHORT[id]}
                    className={`flex h-9 flex-none items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
                      previewPlatform === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <PlatformIcon id={id} size={16} /> {SHORT[id]}
                  </button>
                ))}
              </div>
            )}
            {previewPlatform ? (
              <div className="rounded-[1.75rem] border border-slate-200 bg-slate-100 p-2.5">
                <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-slate-300" aria-hidden />
                <Preview
                  platform={previewPlatform}
                  account={chosen.find((a) => a.platform === previewPlatform)!}
                  title={title}
                  text={textFor(previewPlatform)}
                  limit={info(previewPlatform).limits.maxChars}
                  items={items}
                  firstComment={info(previewPlatform).firstComment ? firstComment : ""}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 px-6 py-14 text-center text-sm text-slate-400">
                <Icon name="eye" size={28} className="text-slate-300" />
                অ্যাকাউন্ট বাছলে এখানে দেখাবে পোস্টটা কেমন দেখাবে
              </div>
            )}
          </div>
          <p className="mt-3 hidden text-center text-[11px] text-slate-400 xl:block">
            শর্টকাট: <kbd className="rounded border border-slate-200 bg-white px-1">Ctrl</kbd>+
            <kbd className="rounded border border-slate-200 bg-white px-1">Enter</kbd> পাঠান ·{" "}
            <kbd className="rounded border border-slate-200 bg-white px-1">Ctrl</kbd>+<kbd className="rounded border border-slate-200 bg-white px-1">S</kbd> ড্রাফট
          </p>
        </aside>
      </div>

      {showLibrary && (
        <LibraryPicker
          onClose={() => setShowLibrary(false)}
          onPick={(assets) => {
            touch();
            setItems((cur) => [
              ...cur,
              ...assets.map((asset) => ({ kind: "lib" as const, key: newKey(), asset, url: `/api/library/${asset.id}`, mime: asset.mime, name: asset.originalName })),
            ]);
            setShowLibrary(false);
          }}
        />
      )}
      {picker && (
        <TemplatePicker
          kind={picker}
          current={currentText}
          onClose={() => setPicker(null)}
          onInsert={(text) => {
            if (picker === "hashtags") {
              const cur = tab === "all" ? caption : (overrides[tab] ?? "");
              insertText(`${cur && !/\s$/.test(cur) ? "\n\n" : ""}${text}`);
            } else if (!currentText.trim()) {
              insertText(text);
            } else if (confirm("এখনকার লেখার জায়গায় টেমপ্লেট বসাবেন? (বাতিল চাপলে শেষে যোগ হবে)")) {
              touch();
              if (tab === "all") setCaption(text);
              else setOverrides((o) => ({ ...o, [tab]: text }));
            } else {
              insertText(`\n\n${text}`);
            }
          }}
        />
      )}
      {cropKey &&
        (() => {
          const it = items.find((i) => i.key === cropKey);
          if (!it) return null;
          return (
            <CropImage
              src={it.url}
              name={it.name}
              onClose={() => setCropKey(null)}
              onDone={(file) => {
                touch();
                setItems((cur) =>
                  cur.map((i) => {
                    if (i.key !== cropKey) return i;
                    if (i.kind === "new") URL.revokeObjectURL(i.url);
                    return { kind: "new" as const, key: newKey(), file, url: URL.createObjectURL(file), mime: file.type, name: file.name };
                  }),
                );
                setCropKey(null);
              }}
            />
          );
        })()}
    </div>
  );
}

/** A numbered card for one step of writing a post. */
function Step({ n, title, done, aside, children }: { n: number; title: string; done: boolean; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={cx.card} aria-labelledby={`step-${n}`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span
          className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-bold transition ${
            done ? "bg-emerald-500 text-white" : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
          }`}
          aria-hidden
        >
          {done ? <Icon name="check" size={14} strokeWidth={3} /> : bn(n)}
        </span>
        <h2 id={`step-${n}`} className={`${cx.sectionTitle} flex-1`}>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function TabBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`-mb-px flex flex-none items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm transition ${
        on ? "border-indigo-600 font-semibold text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"
      }`}
    >
      {children}
    </button>
  );
}

function ToolBtn({
  icon,
  label,
  onClick,
  className = "",
  hideLabel,
  title,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
  hideLabel?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      aria-label={title ?? label}
      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 hover:shadow-sm ${className}`}
    >
      {hideLabel ? <span className="w-4 text-center text-sm font-bold">#</span> : <Icon name={icon} size={15} />}
      {!hideLabel && <span className="hidden sm:inline">{label}</span>}
    </button>
  );
}

function Segment({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: IconName; children: ReactNode }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-md px-4 py-1.5 text-sm font-medium transition ${
        on ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
      }`}
    >
      <Icon name={icon} size={15} className={on ? "text-indigo-600" : ""} />
      {children}
    </button>
  );
}

/** Small ring that fills as the text approaches a platform's limit. */
function CharMeter({ id, len, max }: { id: PlatformId; len: number; max: number }) {
  const ratio = Math.min(len / max, 1);
  const over = len > max;
  const near = !over && ratio > 0.9;
  const color = over ? "#e11d48" : near ? "#d97706" : "#6366f1";
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <span
      className={`tabular inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] ${over ? "bg-rose-50 font-semibold text-rose-600" : "text-slate-500"}`}
      title={`${SHORT[id]}: ${bn(len)}/${bn(max)} অক্ষর`}
    >
      <PlatformIcon id={id} size={12} />
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="-rotate-90">
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="2.2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke={color} strokeWidth="2.2" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} strokeLinecap="round" />
      </svg>
      {over || near ? bn(max - len) : bn(len)}
    </span>
  );
}

function TagInput({ id, value, onChange }: { id: string; value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const commit = (raw: string) => {
    const add = parseTags(raw).filter((t) => !value.includes(t));
    if (add.length) onChange([...value, ...add]);
    setDraft("");
  };
  return (
    <div className={`${cx.input} flex min-h-10 flex-wrap items-center gap-1.5 py-1.5`}>
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-md bg-indigo-50 py-0.5 pl-2 pr-1 text-xs font-medium text-indigo-700">
          #{t}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} className="rounded p-0.5 hover:bg-indigo-100" aria-label={`${t} সরান`}>
            <Icon name="x" size={11} strokeWidth={2.6} />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => {
          if (/[,\n]/.test(e.target.value)) commit(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft.trim() && commit(draft)}
        placeholder={value.length ? "" : "offer, eid, launch"}
        className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
      />
    </div>
  );
}

function AccountTile({ a, p, on, meets, onToggle }: { a: AccountInfo; p: PlatformInfo; on: boolean; meets: boolean; onToggle: () => void }) {
  const disabled = !a.ready;
  const warn = a.ready && on && !meets && p.limits.requires;
  return (
    <label
      title={a.note ?? (p.limits.requires && !meets ? NEEDS[p.limits.requires] : undefined)}
      className={`relative flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
        disabled
          ? "cursor-not-allowed border-slate-200 opacity-55"
          : on
            ? "cursor-pointer border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500"
            : "cursor-pointer border-slate-200 hover:border-slate-300 hover:bg-slate-50"
      } has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500`}
    >
      <input type="checkbox" className="sr-only" checked={on} disabled={disabled} onChange={onToggle} />
      <span className="relative flex-none">
        <span className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: COLORS[p.id] }} aria-hidden>
          {a.name.replace(/^@/, "").slice(0, 1).toUpperCase()}
        </span>
        <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-white">
          <PlatformIcon id={p.id} size={16} />
        </span>
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className={`block truncate ${on ? "font-semibold text-slate-900" : "font-medium text-slate-700"}`}>{a.name}</span>
        <span className={`block truncate text-xs ${disabled || warn ? "text-amber-700" : "text-slate-500"}`}>
          {disabled ? "সেটআপ বাকি" : warn ? NEEDS[p.limits.requires!] : SHORT[p.id]}
        </span>
      </span>
      <span
        className={`flex h-5 w-5 flex-none items-center justify-center rounded-md border transition ${
          on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white"
        }`}
        aria-hidden
      >
        {on && <Icon name="check" size={13} strokeWidth={3} />}
      </span>
    </label>
  );
}

/** A platform-flavoured mock of the post: name, text cut where the platform cuts it, media grid. */
function Preview({
  platform,
  account,
  title,
  text,
  limit,
  items,
  firstComment,
}: {
  platform: PlatformId;
  account: AccountInfo;
  title: string;
  text: string;
  limit: number;
  items: { url: string; mime: string; name: string; key: string }[];
  firstComment: string;
}) {
  const [more, setMore] = useState(false);
  const fold = platform === "x" || platform === "bluesky" ? 10_000 : platform === "instagram" ? 125 : 300;
  const over = text.length > limit;
  const shown = more || text.length <= fold ? text : `${text.slice(0, fold)}…`;
  const media = items.slice(0, platform === "x" || platform === "bluesky" ? 4 : 10);
  const showTitle = ["blogger", "youtube", "reddit", "pinterest"].includes(platform);
  const square = platform === "instagram";
  return (
    <div className="overflow-hidden rounded-2xl bg-white text-sm shadow-sm">
      <div className="flex items-center gap-2.5 px-3.5 py-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: COLORS[platform] }}>
          {account.name.replace(/^@/, "").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-semibold text-slate-900">{account.name}</div>
          <div className="text-xs text-slate-400">{SHORT[platform]} · এখন</div>
        </div>
        <span className="text-slate-300" aria-hidden>
          •••
        </span>
      </div>
      {square && media.length > 0 && <MediaGrid media={media} square />}
      <div className="px-3.5 pb-3">
        {showTitle && title && <div translate="no" className="mb-1 font-semibold text-slate-900">{title}</div>}
        <p translate="no" className="whitespace-pre-line break-words leading-relaxed text-slate-800">
          {shown.split(/(\s+)/).map((w, i) =>
            /^#[\p{L}\p{N}_]+$/u.test(w) || /^https?:\/\//.test(w) ? (
              <span key={i} className="text-indigo-600">
                {w}
              </span>
            ) : (
              w
            ),
          )}
          {!more && text.length > fold && (
            <button onClick={() => setMore(true)} className="ml-1 text-slate-500 hover:underline">
              আরও দেখুন
            </button>
          )}
        </p>
        {!text.trim() && <p className="text-slate-400">ক্যাপশন লিখুন…</p>}
        {over && (
          <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600">
            <Icon name="alert" size={13} /> {bn(text.length - limit)} অক্ষর বেশি — পোস্ট হবে না
          </p>
        )}
      </div>
      {!square && media.length > 0 && <MediaGrid media={media} />}
      <div className="flex justify-around border-t border-slate-100 px-3 py-2.5 text-xs text-slate-400" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <Icon name="heart" size={15} /> লাইক
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Icon name="message" size={15} /> মন্তব্য
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Icon name="repeat" size={15} /> শেয়ার
        </span>
      </div>
      {firstComment.trim() && (
        <div className="flex gap-2 border-t border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: COLORS[platform] }}>
            {account.name.replace(/^@/, "").slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
            <span className="font-semibold">{account.name}</span> <span translate="no" className="whitespace-pre-line">{firstComment}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function MediaGrid({ media, square }: { media: { url: string; mime: string; name: string; key: string }[]; square?: boolean }) {
  const first = media[0];
  if (media.length === 1 || square) {
    return (
      <div className={`relative bg-black ${square ? "aspect-square" : ""}`}>
        {first.mime.startsWith("video/") ? (
          <video src={first.url} className={`w-full ${square ? "h-full object-cover" : "max-h-80 object-contain"}`} muted controls />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={first.url} alt={first.name} className={`w-full ${square ? "h-full object-cover" : "max-h-80 object-contain"}`} />
        )}
        {square && media.length > 1 && (
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 text-xs text-white">১/{bn(media.length)}</span>
        )}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-0.5 bg-slate-200">
      {media.slice(0, 4).map((m, i) => (
        <div key={m.key} className="relative aspect-square bg-black">
          {m.mime.startsWith("video/") ? (
            <video src={m.url} className="h-full w-full object-cover" muted />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.url} alt={m.name} className="h-full w-full object-cover" />
          )}
          {i === 3 && media.length > 4 && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-bold text-white">+{bn(media.length - 4)}</span>
          )}
        </div>
      ))}
    </div>
  );
}
