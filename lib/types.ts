/** Shared by server and browser — keep it free of server-only imports. */
export const PLATFORM_IDS = [
  "facebook",
  "instagram",
  "x",
  "linkedin",
  "threads",
  "bluesky",
  "tiktok",
  "youtube",
  "pinterest",
  "reddit",
  "gbp",
  "blogger",
  "telegram",
] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export function isPlatformId(v: unknown): v is PlatformId {
  return typeof v === "string" && (PLATFORM_IDS as readonly string[]).includes(v);
}

export interface MediaFile {
  /** file name inside data/uploads/<postId>/ */
  file: string;
  originalName: string;
  mime: string;
  size: number;
}

export interface LoadedMedia extends MediaFile {
  data: Buffer;
}

export type ResultStatus = "pending" | "success" | "failed";

export interface Metrics {
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
}

/** One account a post goes to, and what happened there. */
export interface Target {
  jobId: string;
  platform: PlatformId;
  accountId?: string;
  accountName: string;
  status: ResultStatus;
  url?: string;
  error?: string;
  warnings?: string[];
  at?: string;
  attempts: number;
  /** when the worker will retry by itself */
  nextAttemptAt?: string;
  publishedAt?: string;
  metrics?: Metrics;
}

export type PostStatus = "draft" | "pending_approval" | "approved" | "rejected" | "cancelled";

export interface Post {
  id: string;
  title: string;
  caption: string;
  overrides: Partial<Record<PlatformId, string>>;
  media: MediaFile[];
  targets: Target[];
  createdAt: string;
  /** name of the team member who wrote it */
  createdBy?: string;
  createdById?: string;
  status: PostStatus;
  /** ISO time; absent = publish as soon as approved */
  scheduledAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  reviewNote?: string;
  commentCount: number;
  brandId?: string;
  assignedTo?: string;
  assignedToName?: string;
  tags: string[];
  firstComment: string;
  /** goes out again every N days */
  repeatDays?: number;
  /** the earlier post this one repeats */
  repeatOf?: string;
}

export interface PostComment {
  id: string;
  body: string;
  createdAt: string;
  userName?: string;
  userId?: string;
}

export interface PlatformLimits {
  maxChars: number;
  maxImages: number;
  video: boolean;
  /** the post must contain this kind of file (YouTube: a video; Instagram: an image or video) */
  requires?: "video" | "image" | "media";
}

/** A field in the "add account" form, or an account setting. */
export interface CredField {
  /** "accessToken" is stored encrypted; anything else goes to the account's settings */
  key: string;
  label: string;
  secret?: boolean;
  optional?: boolean;
  placeholder?: string;
  help?: string;
}

/** What the browser learns about a platform (never secrets). */
export interface PlatformInfo {
  id: PlatformId;
  name: string;
  limits: PlatformLimits;
  connect: "oauth" | "token";
  /** app keys present in .env (OAuth platforms) */
  setupOk: boolean;
  setupNote?: string;
  /** a "log in with …" button works (OAuth keys present) — token platforms can offer it too */
  oauthLogin: boolean;
  fields: CredField[];
  settings: CredField[];
  firstComment: boolean;
  metrics: boolean;
  inbox: boolean;
  /** short how-to for getting access */
  guide: string;
}

/** A connected account, as the browser sees it. */
export interface AccountInfo {
  id: string;
  platform: PlatformId;
  name: string;
  brandId?: string;
  source: "oauth" | "token" | "env";
  ready: boolean;
  note?: string;
  expiresAt?: string;
  /** the token runs out within a week and can't renew itself */
  expiringSoon?: boolean;
  settings: Record<string, string>;
  connectedAt: string;
}

export interface Brand {
  id: string;
  name: string;
  color: string;
  voice: string;
}

export interface MediaAsset {
  id: string;
  file: string;
  originalName: string;
  mime: string;
  size: number;
  brandId?: string;
  source: "upload" | "ai";
  prompt?: string;
  uploadedBy?: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  kind: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string;
  createdAt: string;
}

export interface InboxItem {
  id: string;
  platform: PlatformId;
  accountName?: string;
  postId?: string;
  postCaption?: string;
  author?: string;
  body: string;
  url?: string;
  createdAt: string;
  readAt?: string;
  repliedAt?: string;
  repliedByName?: string;
  replyText?: string;
  canReply: boolean;
}
