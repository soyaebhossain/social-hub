import { apiFetch } from "../http";
import { isVideo } from "../media";
import { bearer, googleOAuth, googleSetup, googleToken, hashtags } from "./google";
import { num, PermanentError, type PlatformAdapter } from "./types";

const API = "https://www.googleapis.com/youtube/v3";
const SCOPE = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
].join(" ");
const PRIVACY = ["public", "unlisted", "private"];

/** YouTube rejects "<" and ">" in titles and descriptions. */
const clean = (s: string) => s.replace(/[<>]/g, "");

export const youtube: PlatformAdapter = {
  id: "youtube",
  name: "YouTube",
  limits: { maxChars: 5000, maxImages: 0, video: true, requires: "video" },
  connect: "oauth",
  guide: "Google Cloud-এ YouTube Data API v3 চালু করে OAuth client বানান (Blogger-এর একই client চলবে)। অডিট না হওয়া পর্যন্ত API-র ভিডিও প্রাইভেট থাকে।",
  setup: googleSetup,
  settings: [{ key: "privacy", label: "Privacy", optional: true, placeholder: "public / unlisted / private" }],

  oauth: googleOAuth("youtube", SCOPE, async (token) => {
    const { data } = await apiFetch<{ items?: { id: string; snippet: { title: string } }[] }>(`${API}/channels?part=snippet&mine=true`, {
      headers: bearer(token),
    });
    const ch = data.items?.[0];
    if (!ch) throw new Error("এই Google অ্যাকাউন্টে কোনো YouTube চ্যানেল নেই");
    return { name: ch.snippet.title, remoteId: ch.id };
  }),

  async publish({ title, text, media }, ctx) {
    const videos = media.filter(isVideo);
    if (videos.length === 0) throw new PermanentError("YouTube-এ পোস্ট করতে একটা ভিডিও লাগবে");
    const video = videos[0];
    const warnings: string[] = [];
    if (videos.length > 1 || media.length > videos.length) warnings.push("YouTube-এ শুধু প্রথম ভিডিওটা আপলোড হয়েছে");

    const token = await googleToken(ctx, "YouTube");
    const want = ctx.creds.extra.privacy || process.env.YOUTUBE_PRIVACY || "public";
    const privacy = PRIVACY.includes(want) ? want : "public";
    const videoTitle = clean(title || text.split("\n")[0] || video.originalName).slice(0, 100).trim() || "নতুন ভিডিও";

    // 1) start a resumable upload session with the video's details
    const { res } = await apiFetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: {
        ...bearer(token),
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": video.mime,
        "X-Upload-Content-Length": String(video.data.length),
      },
      body: JSON.stringify({
        snippet: { title: videoTitle, description: clean(text), tags: hashtags(text, 15), categoryId: "22" },
        status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
      }),
    });
    const uploadUrl = res.headers.get("location");
    if (!uploadUrl) throw new Error("YouTube আপলোড শুরু করা যায়নি");

    // 2) send the video bytes
    const { data } = await apiFetch<{ id: string; status?: { privacyStatus?: string } }>(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": video.mime },
      body: new Uint8Array(video.data),
    });
    if (data.status?.privacyStatus && data.status.privacyStatus !== privacy) {
      warnings.push(
        `ভিডিওটা "${data.status.privacyStatus}" হিসেবে আছে — Google Cloud প্রজেক্ট অডিট না হওয়া পর্যন্ত API-র ভিডিও প্রাইভেট থাকে, YouTube Studio থেকে পাবলিক করুন`,
      );
    }
    return { url: `https://www.youtube.com/watch?v=${data.id}`, warnings, remoteId: data.id };
  },

  async comment(videoId, text, ctx) {
    await apiFetch(`${API}/commentThreads?part=snippet`, {
      method: "POST",
      headers: { ...bearer(await googleToken(ctx, "YouTube")), "Content-Type": "application/json" },
      body: JSON.stringify({ snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } }),
    });
  },

  async metrics(videoId, ctx) {
    const { data } = await apiFetch<{ items: { statistics: { viewCount?: string; likeCount?: string; commentCount?: string } }[] }>(
      `${API}/videos?part=statistics&id=${videoId}`,
      { headers: bearer(await googleToken(ctx, "YouTube")) },
    );
    const s = data.items[0]?.statistics ?? {};
    return { views: num(s.viewCount), likes: num(s.likeCount), comments: num(s.commentCount) };
  },

  async fetchComments(videoId, ctx) {
    const { data } = await apiFetch<{
      items: { id: string; snippet: { topLevelComment: { snippet: { authorDisplayName: string; textOriginal: string; publishedAt: string } } } }[];
    }>(`${API}/commentThreads?part=snippet&maxResults=50&order=time&videoId=${videoId}`, { headers: bearer(await googleToken(ctx, "YouTube")) });
    return data.items.map((t) => {
      const s = t.snippet.topLevelComment.snippet;
      return {
        remoteId: t.id,
        author: s.authorDisplayName,
        body: s.textOriginal,
        createdAt: new Date(s.publishedAt),
        url: `https://www.youtube.com/watch?v=${videoId}&lc=${t.id}`,
      };
    });
  },

  async reply(item, text, ctx) {
    await apiFetch(`${API}/comments?part=snippet`, {
      method: "POST",
      headers: { ...bearer(await googleToken(ctx, "YouTube")), "Content-Type": "application/json" },
      body: JSON.stringify({ snippet: { parentId: item.remoteId, textOriginal: text } }),
    });
  },
};
