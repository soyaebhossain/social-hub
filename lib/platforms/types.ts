import type { CredField, LoadedMedia, Metrics, PlatformId, PlatformLimits } from "../types";

/** An account's credentials, decrypted. Server only — never sent to the browser. */
export interface Creds {
  accessToken: string;
  refreshToken?: string;
  /** epoch ms */
  expiresAt?: number;
  /** non-secret settings (page id, board, subreddit…) */
  extra: Record<string, string>;
}

/** Result of connecting an account. */
export interface Connected extends Creds {
  name: string;
  /** the platform's own id for the account, so connecting it again updates the same one */
  remoteId?: string;
}

/** What an adapter gets when it acts for one account. */
export interface AccountCtx {
  accountId: string;
  name: string;
  creds: Creds;
  /** store refreshed tokens / resolved settings */
  save(c: Creds): Promise<void>;
}

export interface PublishInput {
  title: string;
  text: string;
  media: LoadedMedia[];
  postId: string;
}

export interface PublishOutput {
  url?: string;
  warnings?: string[];
  /** the platform's id for the new post (for first comment, stats and inbox) */
  remoteId?: string;
}

export interface RemoteComment {
  remoteId: string;
  author?: string;
  body: string;
  createdAt: Date;
  url?: string;
  /** whatever the platform needs later to reply */
  meta?: Record<string, string>;
}

export interface OAuthProvider {
  /** use PKCE (code_challenge S256) */
  pkce?: boolean;
  /** app keys present (defaults to the adapter's setup()) — lets token platforms also offer a login */
  ready?(): boolean;
  authUrl(state: string, challenge?: string): string;
  /** one login can bring several accounts (e.g. every Facebook Page the user manages) */
  handleCallback(code: string, verifier?: string): Promise<Connected | Connected[]>;
}

export interface PlatformAdapter {
  id: PlatformId;
  name: string;
  limits: PlatformLimits;
  connect: "oauth" | "token";
  /** one or two lines on getting access (shown on the accounts page) */
  guide: string;
  /** OAuth platforms need the app's keys in .env */
  setup(): { ok: boolean; note?: string };
  /** form fields to add a token-based account */
  fields?: CredField[];
  /** per-account settings the team can change */
  settings?: CredField[];
  /** check token-based credentials and find the account's name */
  verify?(creds: Creds): Promise<{ name: string; remoteId?: string; extra?: Record<string, string> }>;
  /** an account configured in .env (kept for setups made before the accounts page existed) */
  envAccount?(): { name: string; creds: Creds } | null;
  oauth?: OAuthProvider;
  publish(input: PublishInput, ctx: AccountCtx): Promise<PublishOutput>;
  /** first comment under a post just published */
  comment?(postRemoteId: string, text: string, ctx: AccountCtx): Promise<void>;
  metrics?(postRemoteId: string, ctx: AccountCtx): Promise<Metrics>;
  fetchComments?(postRemoteId: string, ctx: AccountCtx): Promise<RemoteComment[]>;
  reply?(item: { remoteId: string; meta: Record<string, string>; postRemoteId: string }, text: string, ctx: AccountCtx): Promise<void>;
}

/** An error that won't go away by trying again (bad caption, missing setup, rejected token…). */
export class PermanentError extends Error {}

export const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) || 0 : undefined);
