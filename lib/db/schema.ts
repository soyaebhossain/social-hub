import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const ROLES = ["admin", "manager", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<Role>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastLoginAt: ts("last_login_at"),
  /** authenticator-app secret, AES-256-GCM encrypted; used only when totpEnabled */
  totpSecretEnc: text("totp_secret_enc"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  emailAlerts: boolean("email_alerts").notNull().default(true),
  locale: text("locale").$type<"bn" | "en">().notNull().default("bn"),
});

export const passwordResets = pgTable("password_resets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 of the cookie token — the raw token is never stored */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  email: text("email").notNull(),
  role: text("role").$type<Role>().notNull(),
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const brands = pgTable("brands", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  color: text("color").notNull().default("#6366f1"),
  /** how this brand talks — used by the AI writer */
  voice: text("voice").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const ACCOUNT_SOURCES = ["oauth", "token", "env"] as const;
export type AccountSource = (typeof ACCOUNT_SOURCES)[number];

export const socialAccounts = pgTable("social_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: text("platform").notNull(),
  accountName: text("account_name"),
  /** AES-256-GCM encrypted */
  accessTokenEnc: text("access_token_enc").notNull(),
  refreshTokenEnc: text("refresh_token_enc"),
  expiresAt: ts("expires_at"),
  /** non-secret settings (page id, board, subreddit…) */
  extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
  connectedBy: uuid("connected_by").references(() => users.id, { onDelete: "set null" }),
  connectedAt: ts("connected_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
  source: text("source").$type<AccountSource>().notNull().default("oauth"),
  /** for accounts from .env: fingerprint of the values, to notice when they change */
  envFingerprint: text("env_fingerprint"),
  /** the platform's own id for the account — connecting it again updates the same row */
  remoteId: text("remote_id"),
});

export const POST_STATUSES = ["draft", "pending_approval", "approved", "rejected", "cancelled"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull().default(""),
    caption: text("caption").notNull().default(""),
    overrides: jsonb("overrides").$type<Record<string, string>>().notNull().default({}),
    /** idempotency key from the composer: the same submit never creates two posts */
    clientKey: text("client_key").unique(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    /** workflow state; what happened on each account lives in publish_jobs */
    status: text("status").$type<PostStatus>().notNull().default("approved"),
    /** null = publish as soon as approved */
    scheduledAt: ts("scheduled_at"),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: ts("approved_at"),
    /** reason given when a post is rejected */
    reviewNote: text("review_note"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    tags: text("tags").array().notNull().default([]),
    /** posted as the first comment right after the post, where the platform allows it */
    firstComment: text("first_comment").notNull().default(""),
    /** go out again every N days (a fresh copy is scheduled after each run) */
    repeatDays: integer("repeat_days"),
    /** when the next copy of a repeating post was made */
    repeatedAt: ts("repeated_at"),
    repeatOf: uuid("repeat_of"),
  },
  (t) => [index("posts_created_idx").on(t.createdAt), index("posts_status_scheduled_idx").on(t.status, t.scheduledAt)],
);

export const postComments = pgTable(
  "post_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("post_comments_post_idx").on(t.postId, t.createdAt)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const postMedia = pgTable(
  "post_media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    file: text("file").notNull(),
    originalName: text("original_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("post_media_post_idx").on(t.postId)],
);

export const JOB_STATUSES = ["pending", "publishing", "success", "failed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface Metrics {
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
}

export const publishJobs = pgTable(
  "publish_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(),
    status: text("status").$type<JobStatus>().notNull().default("pending"),
    url: text("url"),
    error: text("error"),
    warnings: jsonb("warnings").$type<string[]>(),
    attempts: integer("attempts").notNull().default(0),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    /** when the worker will try a failed job again by itself (null = no automatic retry) */
    nextAttemptAt: ts("next_attempt_at"),
    accountId: uuid("account_id").references(() => socialAccounts.id, { onDelete: "set null" }),
    /** kept so history stays readable after an account is removed */
    accountName: text("account_name"),
    /** the platform's id for the published post (for comments, stats, inbox) */
    remoteId: text("remote_id"),
    publishedAt: ts("published_at"),
    metrics: jsonb("metrics").$type<Metrics>(),
    metricsAt: ts("metrics_at"),
    inboxSyncedAt: ts("inbox_synced_at"),
  },
  (t) => [uniqueIndex("publish_jobs_post_account_uq").on(t.postId, t.accountId), index("publish_jobs_status_idx").on(t.status)],
);

export const mediaAssets = pgTable("media_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  file: text("file").notNull(),
  originalName: text("original_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
  source: text("source").$type<"upload" | "ai">().notNull().default("upload"),
  prompt: text("prompt"),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const inboxItems = pgTable("inbox_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id").references(() => publishJobs.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").references(() => socialAccounts.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  remoteId: text("remote_id").notNull(),
  /** platform specific ids needed to reply */
  meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}),
  author: text("author"),
  body: text("body").notNull(),
  url: text("url"),
  createdAt: ts("created_at").notNull(),
  fetchedAt: ts("fetched_at").notNull().defaultNow(),
  readAt: ts("read_at"),
  repliedAt: ts("replied_at"),
  repliedBy: uuid("replied_by").references(() => users.id, { onDelete: "set null" }),
  replyText: text("reply_text"),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  prefix: text("prefix").notNull(),
  role: text("role").$type<Exclude<Role, "admin">>().notNull(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const webhooks = pgTable("webhooks", {
  id: uuid("id").primaryKey().defaultRandom(),
  url: text("url").notNull(),
  secretEnc: text("secret_enc").notNull(),
  events: text("events").array().notNull(),
  active: boolean("active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastStatus: integer("last_status"),
  lastError: text("last_error"),
  lastAt: ts("last_at"),
});

export const connectLinks = pgTable("connect_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  brandId: uuid("brand_id").references(() => brands.id, { onDelete: "cascade" }),
  platforms: text("platforms").array().notNull(),
  note: text("note"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: ts("expires_at").notNull(),
  usedCount: integer("used_count").notNull().default(0),
  revokedAt: ts("revoked_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const templates = pgTable("templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").$type<"caption" | "hashtags">().notNull(),
  name: text("name").notNull(),
  body: text("body").notNull(),
  brandId: uuid("brand_id").references(() => brands.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** kept so the log stays readable after a user is removed */
    userEmail: text("user_email"),
    action: text("action").notNull(),
    target: text("target"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    ip: text("ip"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);
