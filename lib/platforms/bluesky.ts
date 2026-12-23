import { apiFetch } from "../http";
import { isImage, isVideo } from "../media";
import { num, PermanentError, type AccountCtx, type Creds, type PlatformAdapter } from "./types";

const PUBLIC_API = "https://public.api.bsky.app/xrpc";
/** Bluesky's image size limit */
const MAX_IMAGE = 1_000_000;

const service = (c: Creds) => (c.extra.service || "https://bsky.social").replace(/\/+$/, "");

interface Session {
  accessJwt: string;
  did: string;
  handle: string;
  at: number;
}

// Logging in is rate limited, so a session is reused for a while.
const g = globalThis as unknown as { __bskySessions?: Map<string, Session> };
const sessions = (g.__bskySessions ??= new Map());

async function login(c: Creds): Promise<Session> {
  const key = `${service(c)}|${c.extra.identifier}`;
  const cached = sessions.get(key);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached;
  try {
    const { data } = await apiFetch<{ accessJwt: string; did: string; handle: string }>(`${service(c)}/xrpc/com.atproto.server.createSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: c.extra.identifier, password: c.accessToken }),
    });
    const s = { ...data, at: Date.now() };
    sessions.set(key, s);
    return s;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/HTTP 401/.test(m)) throw new PermanentError("Bluesky লগইন হয়নি — handle বা App Password ভুল");
    throw e;
  }
}

async function xrpc<T>(c: Creds, s: Session, method: string, body: unknown): Promise<T> {
  return (
    await apiFetch<T>(`${service(c)}/xrpc/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${s.accessJwt}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  ).data;
}

/** Links and #hashtags must be marked with UTF-8 byte offsets to become clickable. */
export function facets(text: string) {
  const enc = new TextEncoder();
  const byteAt = (i: number) => enc.encode(text.slice(0, i)).length;
  const out: unknown[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s)]+/g)) {
    out.push({
      index: { byteStart: byteAt(m.index!), byteEnd: byteAt(m.index! + m[0].length) },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }],
    });
  }
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_]+)/gu)) {
    const start = m.index! + m[1].length;
    out.push({
      index: { byteStart: byteAt(start), byteEnd: byteAt(start + m[2].length + 1) },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag: m[2] }],
    });
  }
  return out;
}

/** remoteId of a post is "uri|cid" — a reply needs both. */
const split = (id: string) => {
  const [uri, cid] = id.split("|");
  return { uri, cid };
};

async function replyTo(ctx: AccountCtx, text: string, root: { uri: string; cid: string }, parent: { uri: string; cid: string }) {
  const s = await login(ctx.creds);
  await xrpc(ctx.creds, s, "com.atproto.repo.createRecord", {
    repo: s.did,
    collection: "app.bsky.feed.post",
    record: { $type: "app.bsky.feed.post", text, facets: facets(text), createdAt: new Date().toISOString(), reply: { root, parent } },
  });
}

export const bluesky: PlatformAdapter = {
  id: "bluesky",
  name: "Bluesky",
  limits: { maxChars: 300, maxImages: 4, video: false },
  connect: "token",
  guide: "বিনামূল্যে। Bluesky অ্যাপে Settings → Privacy and security → App Passwords থেকে একটা App Password বানিয়ে এখানে দিন (আসল পাসওয়ার্ড নয়)।",
  setup: () => ({ ok: true }),
  fields: [
    { key: "identifier", label: "Handle", placeholder: "yourname.bsky.social" },
    { key: "accessToken", label: "App Password", secret: true, placeholder: "xxxx-xxxx-xxxx-xxxx" },
    { key: "service", label: "সার্ভার (ঐচ্ছিক)", optional: true, placeholder: "https://bsky.social" },
  ],

  async verify(creds) {
    const s = await login(creds);
    return { name: `@${s.handle}`, remoteId: s.did, extra: { handle: s.handle } };
  },

  envAccount() {
    const id = process.env.BLUESKY_HANDLE;
    const pw = process.env.BLUESKY_APP_PASSWORD;
    return id && pw ? { name: `@${id}`, creds: { accessToken: pw, extra: { identifier: id } } } : null;
  },

  async publish({ text, media }, ctx) {
    const c = ctx.creds;
    const s = await login(c);
    const warnings: string[] = [];
    if (media.some(isVideo)) warnings.push("Bluesky-তে ভিডিও আপলোড এখনো যোগ হয়নি — ভিডিও বাদ গেছে");
    const images = media.filter(isImage);
    const fit = images.filter((m) => m.data.length <= MAX_IMAGE).slice(0, 4);
    if (fit.length < images.length) warnings.push("Bluesky-তে সর্বোচ্চ ৪টা ছবি, প্রতিটি ১ MB-এর কম — বাকিগুলো বাদ গেছে");

    const blobs = [];
    for (const img of fit) {
      const up = await apiFetch<{ blob: unknown }>(`${service(c)}/xrpc/com.atproto.repo.uploadBlob`, {
        method: "POST",
        headers: { Authorization: `Bearer ${s.accessJwt}`, "Content-Type": img.mime },
        body: new Uint8Array(img.data),
      });
      blobs.push({ alt: img.originalName, image: up.data.blob });
    }

    const record = {
      $type: "app.bsky.feed.post",
      text,
      facets: facets(text),
      createdAt: new Date().toISOString(),
      ...(blobs.length ? { embed: { $type: "app.bsky.embed.images", images: blobs } } : {}),
    };
    const res = await xrpc<{ uri: string; cid: string }>(c, s, "com.atproto.repo.createRecord", {
      repo: s.did,
      collection: "app.bsky.feed.post",
      record,
    });
    const rkey = res.uri.split("/").pop();
    return { url: `https://bsky.app/profile/${s.handle}/post/${rkey}`, warnings, remoteId: `${res.uri}|${res.cid}` };
  },

  async comment(postId, text, ctx) {
    const p = split(postId);
    await replyTo(ctx, text, p, p);
  },

  async metrics(postId) {
    const { data } = await apiFetch<{ posts: { likeCount?: number; replyCount?: number; repostCount?: number; quoteCount?: number }[] }>(
      `${PUBLIC_API}/app.bsky.feed.getPosts?uris=${encodeURIComponent(split(postId).uri)}`,
    );
    const p = data.posts[0] ?? {};
    return { likes: num(p.likeCount), comments: num(p.replyCount), shares: (p.repostCount ?? 0) + (p.quoteCount ?? 0) };
  },

  async fetchComments(postId) {
    const { data } = await apiFetch<{
      thread: { replies?: { post?: { uri: string; cid: string; author: { handle: string }; record: { text?: string; createdAt: string } } }[] };
    }>(`${PUBLIC_API}/app.bsky.feed.getPostThread?depth=1&uri=${encodeURIComponent(split(postId).uri)}`);
    return (data.thread.replies ?? [])
      .map((r) => r.post)
      .filter((p): p is NonNullable<typeof p> => Boolean(p?.record.text))
      .map((p) => ({
        remoteId: p.uri,
        author: `@${p.author.handle}`,
        body: p.record.text!,
        createdAt: new Date(p.record.createdAt),
        url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split("/").pop()}`,
        meta: { cid: p.cid },
      }));
  },

  async reply(item, text, ctx) {
    await replyTo(ctx, text, split(item.postRemoteId), { uri: item.remoteId, cid: item.meta.cid });
  },
};
