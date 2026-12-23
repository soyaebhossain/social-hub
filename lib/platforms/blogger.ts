import { apiFetch } from "../http";
import { isImage, isVideo, publicMediaUrl } from "../media";
import { bearer, googleOAuth, googleSetup, googleToken, hashtags } from "./google";
import { PermanentError, type PlatformAdapter } from "./types";

const SCOPE = "https://www.googleapis.com/auth/blogger";
const API = "https://www.googleapis.com/blogger/v3";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function captionToHtml(text: string) {
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

const sameUrl = (a: string, b: string) => a.replace(/\/+$/, "").toLowerCase() === b.replace(/\/+$/, "").toLowerCase();

export const blogger: PlatformAdapter = {
  id: "blogger",
  name: "Blogger (ওয়েবসাইট)",
  limits: { maxChars: 1_000_000, maxImages: 20, video: false },
  connect: "oauth",
  guide: "Google Cloud-এ Blogger API চালু করে OAuth client (Web application) বানান; redirect URI <APP_URL>/api/auth/blogger/callback।",
  setup: googleSetup,
  settings: [{ key: "blogUrl", label: "ব্লগের ঠিকানা", optional: true, placeholder: "https://yourblog.blogspot.com/", help: "একাধিক ব্লগ থাকলে কোনটায় যাবে" }],

  oauth: googleOAuth("blogger", SCOPE, async (token) => {
    const { data } = await apiFetch<{ items?: { id: string; name: string; url: string }[] }>(`${API}/users/self/blogs`, { headers: bearer(token) });
    const blogs = data.items ?? [];
    if (!blogs.length) throw new Error("এই Google অ্যাকাউন্টে কোনো Blogger ব্লগ নেই");
    const want = process.env.BLOGGER_BLOG_URL;
    const blog = (want && blogs.find((b) => sameUrl(b.url, want))) || blogs[0];
    return { name: blog.name, remoteId: blog.id, extra: { blogId: blog.id, blogUrl: blog.url, resolvedUrl: blog.url } };
  }),

  async publish({ title, text, media, postId }, ctx) {
    const token = await googleToken(ctx, "Blogger");
    let { blogId } = ctx.creds.extra;
    const { blogUrl, resolvedUrl } = ctx.creds.extra;
    // The team changed the blog address in the settings: look up that blog once.
    if (blogUrl && resolvedUrl !== blogUrl) {
      const { data } = await apiFetch<{ id: string }>(`${API}/blogs/byurl?url=${encodeURIComponent(blogUrl)}`, { headers: bearer(token) });
      blogId = data.id;
      const next = { ...ctx.creds, extra: { ...ctx.creds.extra, blogId, resolvedUrl: blogUrl } };
      await ctx.save(next);
      ctx.creds = next;
    }
    if (!blogId) throw new PermanentError("কোন ব্লগে যাবে জানা নেই — আবার Connect করুন");
    const warnings: string[] = [];

    // Blogger API can't upload images: use a public URL when the app is hosted,
    // otherwise embed the image directly in the post.
    const imgs = media.filter(isImage).map((m) => {
      const src = publicMediaUrl(postId, m.file) ?? `data:${m.mime};base64,${m.data.toString("base64")}`;
      return `<p><img src="${src}" alt="${escapeHtml(m.originalName)}" style="max-width:100%"></p>`;
    });
    if (!process.env.PUBLIC_BASE_URL && imgs.length) warnings.push("ছবিগুলো পোস্টের ভেতরেই embed করা হয়েছে (PUBLIC_BASE_URL সেট করা নেই)");
    if (media.some(isVideo)) warnings.push("Blogger API ভিডিও আপলোড সাপোর্ট করে না — ভিডিও বাদ গেছে");

    const labels = hashtags(text);
    const { data } = await apiFetch<{ id: string; url: string }>(`${API}/blogs/${blogId}/posts`, {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "blogger#post",
        title: title || text.split("\n")[0].slice(0, 100) || "নতুন পোস্ট",
        content: [...imgs, captionToHtml(text)].join("\n"),
        ...(labels.length ? { labels } : {}),
      }),
    });
    return { url: data.url, warnings, remoteId: `${blogId}/${data.id}` };
  },
};
