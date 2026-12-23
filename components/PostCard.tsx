"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Post, PostComment } from "@/lib/types";
import { useCan, useMe } from "./AppShell";
import { STAGE, bn, mediaUrl, stageOf, toLocalInput, untouched, when } from "./meta";
import { PlatformIcon } from "./PlatformBadge";
import { api, cx } from "./ui";
import { Icon } from "./icons";

/** One post: status, per-account results, and the actions this user may take. */
export default function PostCard({
  post,
  onChange,
  defaultComments = false,
}: {
  post: Post;
  onChange: (p?: Post) => void | Promise<void>;
  defaultComments?: boolean;
}) {
  const me = useMe();
  const canApprove = useCan("post.approve");
  const canRetry = useCan("post.retry");
  const canManageAll = useCan("post.manage_all");
  const canCreate = useCan("post.create");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "edit" | "reject">("none");
  const [showComments, setShowComments] = useState(defaultComments);

  const stage = stageOf(post);
  const fresh = untouched(post);
  const mine = post.createdById === me.id || post.assignedTo === me.id;
  const canChange = post.status !== "cancelled" && fresh && (canManageAll || (canCreate && mine));

  async function act(key: string, fn: () => Promise<{ post?: Post } | unknown>) {
    setBusy(key);
    setError(null);
    try {
      const d = (await fn()) as { post?: Post };
      setMode("none");
      await onChange(d?.post);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const retry = (jobId: string) =>
    act(`retry:${jobId}`, () => api(`/api/posts/${post.id}/retry`, { method: "POST", json: { jobId } }));

  return (
    <article id={`post-${post.id}`} className={`${cx.card} p-4 transition hover:border-slate-300 sm:p-5`}>
      <div className="flex gap-4">
        {post.media[0]?.mime.startsWith("image/") && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(post.id, post.media[0].file)} alt="" className="h-16 w-16 flex-none rounded-lg object-cover" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className={`rounded-full border px-2 py-0.5 font-medium ${STAGE[stage].cls}`}>{STAGE[stage].label}</span>
            {post.scheduledAt && (
              <span className="inline-flex items-center gap-1 font-medium text-indigo-600">
                <Icon name="clock" size={13} /> {when(post.scheduledAt)}
              </span>
            )}
            <span>
              {post.createdBy ?? "—"} · {when(post.createdAt)}
              {post.media.length > 0 && ` · ${bn(post.media.length)}টি ফাইল`}
            </span>
            {post.approvedBy && post.status === "approved" && post.approvedBy !== post.createdBy && (
              <span>· অনুমোদন: {post.approvedBy}</span>
            )}
            {post.assignedToName && <span className="text-violet-700">· দায়িত্বে: {post.assignedToName}</span>}
            {post.repeatDays ? (
              <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 text-sky-700">
                ↻ প্রতি {bn(post.repeatDays)} দিনে
                <button
                  onClick={() => {
                    if (confirm("আর বারবার পোস্ট হবে না — ঠিক আছে?")) api(`/api/posts/${post.id}/repeat`, { method: "DELETE" }).then(() => onChange(), () => {});
                  }}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  থামান
                </button>
              </span>
            ) : null}
            {post.tags.map((t) => (
              <Link key={t} href={`/posts?tag=${encodeURIComponent(t)}`} className="rounded bg-slate-100 px-1.5 text-slate-600 hover:underline">
                #{t}
              </Link>
            ))}
          </div>
          {post.title && <div translate="no" className="mt-1.5 font-semibold text-slate-900">{post.title}</div>}
          <p translate="no" className="mt-0.5 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">{post.caption}</p>
          {post.status === "rejected" && post.reviewNote && (
            <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">প্রত্যাখ্যানের কারণ: {post.reviewNote}</div>
          )}
          {post.status === "approved" && post.reviewNote && (
            <div className="mt-2 text-xs text-slate-500">অনুমোদনকারীর নোট: {post.reviewNote}</div>
          )}
        </div>
      </div>

      {post.firstComment && (
        <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
          <Icon name="message" size={13} className="mt-0.5" /> প্রথম মন্তব্য: {post.firstComment}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {post.targets.length === 0 && <span className="text-sm text-slate-400">কোনো অ্যাকাউন্ট বাছা হয়নি</span>}
        {post.targets.map((r) => {
          const waiting = post.status !== "approved" || stage === "scheduled";
          const m = r.metrics;
          return (
            <div key={r.jobId} className="min-w-0 max-w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <PlatformIcon id={r.platform} size={16} />
                <span className="font-medium">{r.accountName}</span>
                {r.status === "pending" && waiting && <span className="text-slate-400">অপেক্ষায়</span>}
                {r?.status === "success" && (
                  <>
                    <span className="inline-flex items-center gap-1 text-emerald-600"><Icon name="checkCircle" size={14} /> সফল</span>
                    {r.url && (
                      <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">
                        দেখুন <Icon name="external" size={13} />
                      </a>
                    )}
                  </>
                )}
                {r?.status === "pending" && !waiting && <span className="text-slate-400">পাঠানো হচ্ছে…</span>}
                {r?.status === "failed" && (
                  <>
                    <span className="inline-flex items-center gap-1 text-rose-600"><Icon name="alert" size={14} /> ব্যর্থ</span>
                    {canRetry && (
                      <button
                        onClick={() => retry(r.jobId)}
                        disabled={busy !== null}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Icon name="refresh" size={12} />
                        {busy === `retry:${r.jobId}` ? "চেষ্টা হচ্ছে…" : "আবার চেষ্টা"}
                      </button>
                    )}
                  </>
                )}
              </div>
              {m && (
                <div className="mt-1.5 flex gap-3 text-xs text-slate-500" aria-label="সাড়া">
                  {m.views !== undefined && (
                    <span className="inline-flex items-center gap-1" title="দেখা">
                      <Icon name="eye" size={13} /> {bn(m.views)}
                    </span>
                  )}
                  {m.likes !== undefined && (
                    <span className="inline-flex items-center gap-1" title="লাইক">
                      <Icon name="heart" size={13} /> {bn(m.likes)}
                    </span>
                  )}
                  {m.comments !== undefined && (
                    <span className="inline-flex items-center gap-1" title="মন্তব্য">
                      <Icon name="message" size={13} /> {bn(m.comments)}
                    </span>
                  )}
                  {m.shares !== undefined && (
                    <span className="inline-flex items-center gap-1" title="শেয়ার">
                      <Icon name="repeat" size={13} /> {bn(m.shares)}
                    </span>
                  )}
                </div>
              )}
              {r?.error && <div className="mt-1 break-words text-xs text-rose-600">{r.error}</div>}
              {r?.status === "failed" && r.nextAttemptAt && (
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <Icon name="clock" size={12} /> নিজে থেকে আবার চেষ্টা: {when(r.nextAttemptAt)}
                </div>
              )}
              {r?.warnings?.map((w) => (
                <div key={w} className="mt-1 flex items-start gap-1 text-xs text-amber-700">
                  <Icon name="alert" size={12} className="mt-0.5" /> {w}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {error && <div className="mt-3 text-sm text-rose-600">{error}</div>}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm">
        {post.status === "pending_approval" && canApprove && mode === "none" && (
          <>
            <button
              onClick={() =>
                act("approve", () => api(`/api/posts/${post.id}/review`, { method: "POST", json: { decision: "approve" } }))
              }
              disabled={busy !== null}
              className={`${cx.btn} !bg-emerald-600 hover:!bg-emerald-700`}
            >
              <Icon name="check" size={15} strokeWidth={2.4} />
              {busy === "approve" ? "অনুমোদন হচ্ছে…" : post.scheduledAt ? "অনুমোদন (শিডিউলে যাবে)" : "অনুমোদন ও পোস্ট"}
            </button>
            <button
              onClick={() => setMode("reject")}
              className={`${cx.btn2} !border-rose-300 !text-rose-700 hover:!bg-rose-50`}
            >
              <Icon name="x" size={15} /> প্রত্যাখ্যান
            </button>
          </>
        )}
        {canChange && mode === "none" && (
          <>
            <Link href={`/compose?id=${post.id}`} className={cx.btn2}>
              <Icon name="pen" size={15} /> {post.status === "draft" ? "ড্রাফট খুলুন" : post.status === "rejected" ? "ঠিক করে আবার পাঠান" : "পুরো এডিট"}
            </Link>
            {post.status !== "draft" && (
              <button onClick={() => setMode("edit")} className={cx.ghost}>
                <Icon name="clock" size={15} /> দ্রুত সময়/লেখা বদল
              </button>
            )}
            <button
              onClick={() => {
                if (confirm("পোস্টটি বাতিল করবেন? কোথাও পোস্ট হবে না।"))
                  act("cancel", () => api(`/api/posts/${post.id}/cancel`, { method: "POST" }));
              }}
              disabled={busy !== null}
              className={`${cx.ghost} hover:!bg-rose-50 hover:!text-rose-700`}
            >
              <Icon name="trash" size={15} /> বাতিল
            </button>
          </>
        )}
        <button
          onClick={() => setShowComments((s) => !s)}
          className={`${cx.ghost} ml-auto`}
          aria-expanded={showComments}
        >
          <Icon name="message" size={15} />
          মন্তব্য {post.commentCount > 0 && `(${bn(post.commentCount)})`}
        </button>
      </div>

      {mode === "reject" && (
        <RejectForm
          busy={busy === "reject"}
          onCancel={() => setMode("none")}
          onSubmit={(note) =>
            act("reject", () => api(`/api/posts/${post.id}/review`, { method: "POST", json: { decision: "reject", note } }))
          }
        />
      )}
      {mode === "edit" && (
        <EditForm
          post={post}
          busy={busy === "edit"}
          onCancel={() => setMode("none")}
          onSubmit={(patch) => act("edit", () => api(`/api/posts/${post.id}`, { method: "PATCH", json: patch }))}
        />
      )}
      {showComments && <Comments postId={post.id} onAdded={() => onChange()} />}
    </article>
  );
}

function RejectForm({ busy, onCancel, onSubmit }: { busy: boolean; onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/50 p-3">
      <label className="mb-1 block text-sm font-medium text-rose-800" htmlFor="reject-note">
        কেন প্রত্যাখ্যান করছেন? (লেখক দেখতে পাবেন)
      </label>
      <textarea
        id="reject-note"
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="w-full rounded-lg border border-rose-200 px-3 py-2 text-sm outline-none focus:border-rose-400"
      />
      <div className="mt-2 flex gap-2">
        <button
          onClick={() => onSubmit(note)}
          disabled={busy || !note.trim()}
          className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
        >
          প্রত্যাখ্যান করুন
        </button>
        <button onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-white">
          থাক
        </button>
      </div>
    </div>
  );
}

function EditForm({
  post,
  busy,
  onCancel,
  onSubmit,
}: {
  post: Post;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (patch: { caption: string; title: string; scheduledAt: string }) => void;
}) {
  const [caption, setCaption] = useState(post.caption);
  const [title, setTitle] = useState(post.title);
  const [later, setLater] = useState(Boolean(post.scheduledAt));
  const [at, setAt] = useState(() =>
    toLocalInput(post.scheduledAt ? new Date(post.scheduledAt) : new Date(Date.now() + 3600_000)),
  );
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="শিরোনাম (ব্লগের জন্য)"
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
        aria-label="শিরোনাম"
      />
      <textarea
        rows={4}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
        aria-label="ক্যাপশন"
      />
      <ScheduleChooser later={later} setLater={setLater} at={at} setAt={setAt} />
      <p className="text-xs text-slate-500">আলাদা প্ল্যাটফর্মের ক্যাপশন আর ফাইল আগের মতোই থাকবে।</p>
      <div className="flex gap-2">
        <button
          onClick={() => onSubmit({ caption, title, scheduledAt: later ? new Date(at).toISOString() : "" })}
          disabled={busy || (later && !at)}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? "সেভ হচ্ছে…" : "সেভ করুন"}
        </button>
        <button onClick={onCancel} className="rounded-lg px-3 py-1.5 text-slate-600 hover:bg-white">
          থাক
        </button>
      </div>
    </div>
  );
}

export function ScheduleChooser({
  later,
  setLater,
  at,
  setAt,
}: {
  later: boolean;
  setLater: (v: boolean) => void;
  at: string;
  setAt: (v: string) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
      <legend className="sr-only">কখন পোস্ট হবে</legend>
      <label className="flex cursor-pointer items-center gap-1.5">
        <input type="radio" checked={!later} onChange={() => setLater(false)} className="accent-indigo-600" />
        এখনই
      </label>
      <label className="flex cursor-pointer items-center gap-1.5">
        <input type="radio" checked={later} onChange={() => setLater(true)} className="accent-indigo-600" />
        নির্দিষ্ট সময়ে
      </label>
      {later && (
        <input
          type="datetime-local"
          value={at}
          min={toLocalInput(new Date())}
          onChange={(e) => setAt(e.target.value)}
          className="rounded-lg border border-slate-300 px-2 py-1"
          aria-label="পোস্টের সময়"
        />
      )}
    </fieldset>
  );
}

function Comments({ postId, onAdded }: { postId: string; onAdded: () => void }) {
  const canComment = useCan("post.comment");
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ comments: PostComment[] }>(`/api/posts/${postId}/comments`).then(
      (d) => setComments(d.comments),
      () => setComments([]),
    );
  }, [postId]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await api<{ comments: PostComment[] }>(`/api/posts/${postId}/comments`, { method: "POST", json: { body: text } });
      setComments(d.comments);
      setText("");
      onAdded();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      {comments === null && <p className="text-sm text-slate-400">লোড হচ্ছে…</p>}
      {comments?.length === 0 && <p className="text-sm text-slate-400">এখনো কোনো মন্তব্য নেই</p>}
      <ul className="space-y-2">
        {comments?.map((c) => (
          <li key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <div className="text-xs text-slate-500">
              <span className="font-medium text-slate-700">{c.userName ?? "—"}</span> · {when(c.createdAt)}
            </div>
            <div translate="no" className="whitespace-pre-line">{c.body}</div>
          </li>
        ))}
      </ul>
      {canComment && (
        <form onSubmit={send} className="mt-2 flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="মন্তব্য লিখুন…"
            maxLength={2000}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
            aria-label="মন্তব্য"
          />
          <button
            disabled={busy || !text.trim()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            পাঠান
          </button>
        </form>
      )}
    </div>
  );
}
