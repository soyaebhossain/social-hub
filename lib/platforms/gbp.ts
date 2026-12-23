import { apiFetch } from "../http";
import { isImage, isVideo, publicMediaUrl } from "../media";
import { bearer, googleOAuth, googleSetup, googleToken } from "./google";
import { PermanentError, type PlatformAdapter } from "./types";

const SCOPE = "https://www.googleapis.com/auth/business.manage";

export const gbp: PlatformAdapter = {
  id: "gbp",
  name: "Google Business Profile",
  limits: { maxChars: 1500, maxImages: 1, video: false },
  connect: "oauth",
  guide:
    "Google Cloud-এ Business Profile API-গুলো চালু করে Google-এর কাছে API access-এর আবেদন করতে হয় (অনুমোদন ছাড়া কোটা শূন্য থাকে)। একই GOOGLE_CLIENT_ID ব্যবহার হয়।",
  setup: googleSetup,
  settings: [{ key: "location", label: "Location", placeholder: "accounts/…/locations/…", help: "Connect করার সময় প্রথম লোকেশন নিজে থেকে বসে" }],

  oauth: googleOAuth("gbp", SCOPE, async (token) => {
    const { data: acc } = await apiFetch<{ accounts?: { name: string; accountName?: string }[] }>(
      "https://mybusinessaccountmanagement.googleapis.com/v1/accounts",
      { headers: bearer(token) },
    );
    const account = acc.accounts?.[0];
    if (!account) throw new Error("এই Google অ্যাকাউন্টে কোনো Business Profile নেই");
    const { data: loc } = await apiFetch<{ locations?: { name: string; title?: string }[] }>(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title&pageSize=100`,
      { headers: bearer(token) },
    );
    const first = loc.locations?.[0];
    if (!first) throw new Error("Business Profile-এ কোনো লোকেশন নেই");
    const location = `${account.name}/${first.name}`;
    return { name: first.title ?? account.accountName ?? "Business Profile", remoteId: location, extra: { location } };
  }),

  async publish({ text, media, postId }, ctx) {
    const location = ctx.creds.extra.location;
    if (!location) throw new PermanentError("Location বেছে দেওয়া নেই — আবার Connect করুন");
    const warnings: string[] = [];
    const image = media.find(isImage);
    const imageUrl = image ? publicMediaUrl(postId, image.file) : null;
    if (image && !imageUrl) warnings.push("PUBLIC_BASE_URL সেট করা নেই — ছবি ছাড়া পোস্ট হয়েছে");
    if (media.some(isVideo) || media.filter(isImage).length > 1) warnings.push("Google Business-এ একটা ছবি যায় — বাকি ফাইল বাদ গেছে");
    const link = text.match(/https?:\/\/[^\s]+/)?.[0];

    const { data } = await apiFetch<{ name: string; searchUrl?: string }>(`https://mybusiness.googleapis.com/v4/${location}/localPosts`, {
      method: "POST",
      headers: { ...bearer(await googleToken(ctx, "Google Business")), "Content-Type": "application/json" },
      body: JSON.stringify({
        languageCode: "bn",
        summary: text.slice(0, 1500),
        topicType: "STANDARD",
        ...(imageUrl ? { media: [{ mediaFormat: "PHOTO", sourceUrl: imageUrl }] } : {}),
        ...(link ? { callToAction: { actionType: "LEARN_MORE", url: link } } : {}),
      }),
    });
    return { url: data.searchUrl, warnings, remoteId: data.name };
  },
};
