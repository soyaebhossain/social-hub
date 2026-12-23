import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { accountCtx } from "./accounts";
import { audit } from "./audit";
import type { SessionUser } from "./auth/session";
import { getDb, schema } from "./db";
import { loadMedia } from "./media";
import { notify, postLabel } from "./notify";
import { adapters } from "./platforms";
import { PermanentError, type PublishOutput } from "./platforms/types";
import { getPost } from "./posts";
import { getSettings, type AppSettings } from "./settings";
import type { PlatformId, Post, Target } from "./types";
import { addUtm } from "./utm";
import { emit } from "./webhooks";

/** A job stuck in "publishing" this long (e.g. the server restarted mid-way) may be taken again. */
export const STALE_MINUTES = 15;
/** Automatic retries after the first failure: wait 2 min, then 10, then 30. */
const RETRY_DELAYS_MIN = [2, 10, 30];

/** Who triggered a publish. null = the background worker (schedule / auto-retry). */
export type Actor = Pick<SessionUser, "id" | "email"> | null;

function isTransient(e: unknown) {
  if (e instanceof PermanentError) return false;
  const m = e instanceof Error ? e.message : String(e);
  const status = /^HTTP (\d{3})/.exec(m)?.[1];
  if (!status) return true; // network trouble, timeouts …
  const code = Number(status);
  return code === 408 || code === 429 || code >= 500;
}

export function textFor(post: Pick<Post, "overrides" | "caption">, id: PlatformId) {
  const o = post.overrides[id];
  return o && o.trim() ? o : post.caption;
}

/**
 * Atomically take a job: only one request or worker can move it to "publishing".
 * A job that already succeeded is never taken again, and only approved posts whose
 * time has come are published — this is what stops duplicate or early posts.
 */
async function claimJob(jobId: string): Promise<boolean> {
  const db = await getDb();
  const claimed = await db
    .update(schema.publishJobs)
    .set({ status: "publishing", attempts: sql`${schema.publishJobs.attempts} + 1`, nextAttemptAt: null, updatedAt: sql`now()` })
    .where(
      and(
        eq(schema.publishJobs.id, jobId),
        or(
          inArray(schema.publishJobs.status, ["pending", "failed"]),
          and(eq(schema.publishJobs.status, "publishing"), lt(schema.publishJobs.updatedAt, sql`now() - make_interval(mins => ${STALE_MINUTES})`)),
        ),
        sql`EXISTS (SELECT 1 FROM posts p WHERE p.id = ${schema.publishJobs.postId}
              AND p.status = 'approved' AND (p.scheduled_at IS NULL OR p.scheduled_at <= now()))`,
      ),
    )
    .returning({ id: schema.publishJobs.id });
  return claimed.length > 0;
}

async function finishJob(jobId: string, result: { ok: true; out: PublishOutput } | { ok: false; error: string; retryAt: Date | null }) {
  const db = await getDb();
  await db
    .update(schema.publishJobs)
    .set(
      result.ok
        ? {
            status: "success",
            url: result.out.url ?? null,
            error: null,
            warnings: result.out.warnings?.length ? result.out.warnings : null,
            remoteId: result.out.remoteId ?? null,
            publishedAt: sql`now()`,
            nextAttemptAt: null,
            updatedAt: sql`now()`,
          }
        : { status: "failed", error: result.error, nextAttemptAt: result.retryAt, updatedAt: sql`now()` },
    )
    .where(eq(schema.publishJobs.id, jobId));
}

type PublishSettings = Pick<AppSettings, "autoRetry" | "utmEnabled" | "utmCampaign">;

/** The caption for one platform, with UTM tags on its links when the team turned that on. */
export function finalText(post: Pick<Post, "overrides" | "caption" | "tags">, id: PlatformId, s: Pick<AppSettings, "utmEnabled" | "utmCampaign">) {
  const text = textFor(post, id);
  if (!s.utmEnabled) return text;
  return addUtm(text, { source: id, campaign: s.utmCampaign || post.tags[0] || "social-hub" });
}

async function publishOne(post: Post, target: Target, actor: Actor, settings: PublishSettings) {
  const { autoRetry } = settings;
  if (!(await claimJob(target.jobId))) return; // already done, being done, or not allowed yet
  const adapter = adapters[target.platform];
  const attempt = target.attempts + 1;
  const who = { user: actor, email: actor ? undefined : "system", target: post.id };
  try {
    const ctx = target.accountId ? await accountCtx(target.accountId) : undefined;
    if (!ctx) throw new PermanentError("অ্যাকাউন্টটি সরিয়ে ফেলা হয়েছে — নতুন পোস্টে অন্য অ্যাকাউন্ট বেছে নিন");
    if (!ctx.info.ready) throw new PermanentError(ctx.info.note || `${ctx.name} প্রস্তুত নয়`);
    const text = finalText(post, target.platform, settings);
    if (text.length > adapter.limits.maxChars) {
      throw new PermanentError(`ক্যাপশন ${text.length} অক্ষর — ${adapter.name}-এর সীমা ${adapter.limits.maxChars}`);
    }
    const media = await loadMedia(post.id, post.media);
    const out = await adapter.publish({ title: post.title, text, media, postId: post.id }, ctx);

    // First comment: a failure here must not turn a published post into a failed one.
    if (post.firstComment.trim() && adapter.comment && out.remoteId) {
      try {
        await adapter.comment(out.remoteId, post.firstComment, ctx);
      } catch (e) {
        out.warnings = [...(out.warnings ?? []), `প্রথম মন্তব্য যায়নি: ${e instanceof Error ? e.message : e}`];
      }
    }
    await finishJob(target.jobId, { ok: true, out });
    await audit("post.published", { ...who, details: { platform: target.platform, account: target.accountName, url: out.url } });
    emit("post.published", { postId: post.id, platform: target.platform, account: target.accountName, url: out.url ?? null });
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const delay = RETRY_DELAYS_MIN[attempt - 1];
    const retryAt = autoRetry && delay && isTransient(e) ? new Date(Date.now() + delay * 60_000) : null;
    await finishJob(target.jobId, { ok: false, error, retryAt });
    await audit("post.failed", { ...who, details: { platform: target.platform, account: target.accountName, error, attempt, autoRetryAt: retryAt?.toISOString() } });
    emit("post.failed", { postId: post.id, platform: target.platform, account: target.accountName, error, willRetryAt: retryAt?.toISOString() ?? null });
    // Tell people only when nothing more will happen by itself.
    if (!retryAt) {
      await notify(
        [post.createdById, post.assignedTo],
        { kind: "post.failed", title: `${target.accountName}-এ পোস্ট যায়নি`, body: `${postLabel(post)} — ${error}`, link: `/posts?open=${post.id}` },
        actor?.id,
      );
    }
  }
}

/**
 * Publish the given jobs (all of the post's jobs when none are named) in parallel;
 * one account failing never blocks the others.
 */
export async function publishPost(postId: string, jobIds: string[] | undefined, actor: Actor): Promise<Post> {
  const post = await getPost(postId);
  if (!post) throw new Error("Post not found");
  const settings = await getSettings();
  const targets = jobIds ? post.targets.filter((t) => jobIds.includes(t.jobId)) : post.targets;
  await Promise.all(targets.map((t) => publishOne(post, t, actor, settings)));
  return (await getPost(postId))!;
}
