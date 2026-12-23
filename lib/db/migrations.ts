/**
 * Database migrations, applied in order on startup. Never edit a migration that
 * has shipped — add a new one at the end instead.
 */
export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "001_init",
    sql: `
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','manager','editor','viewer')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  ip text,
  user_agent text
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','manager','editor','viewer')),
  invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL UNIQUE,
  account_name text,
  access_token_enc text NOT NULL,
  refresh_token_enc text,
  expires_at timestamptz,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  connected_by uuid REFERENCES users(id) ON DELETE SET NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '',
  caption text NOT NULL DEFAULT '',
  overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  client_key text UNIQUE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_created_idx ON posts(created_at);

CREATE TABLE post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  file text NOT NULL,
  original_name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX post_media_post_idx ON post_media(post_id);

CREATE TABLE publish_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  platform text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','publishing','success','failed')),
  url text,
  error text,
  warnings jsonb,
  attempts integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX publish_jobs_post_platform_uq ON publish_jobs(post_id, platform);
CREATE INDEX publish_jobs_status_idx ON publish_jobs(status);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  user_email text,
  action text NOT NULL,
  target text,
  details jsonb,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at);
`,
  },
  {
    id: "002_workflow",
    sql: `
ALTER TABLE posts
  ADD COLUMN status text NOT NULL DEFAULT 'approved'
    CHECK (status IN ('pending_approval','approved','rejected','cancelled')),
  ADD COLUMN scheduled_at timestamptz,
  ADD COLUMN approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN review_note text,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX posts_status_scheduled_idx ON posts(status, scheduled_at);

ALTER TABLE publish_jobs ADD COLUMN next_attempt_at timestamptz;
CREATE INDEX publish_jobs_retry_idx ON publish_jobs(next_attempt_at) WHERE next_attempt_at IS NOT NULL;

CREATE TABLE post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_comments_post_idx ON post_comments(post_id, created_at);

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: "003_channels",
    sql: `
CREATE TABLE brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  color text NOT NULL DEFAULT '#6366f1',
  voice text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- many accounts per platform, each optionally in a brand
ALTER TABLE social_accounts DROP CONSTRAINT IF EXISTS social_accounts_platform_key;
ALTER TABLE social_accounts
  ADD COLUMN brand_id uuid REFERENCES brands(id) ON DELETE SET NULL,
  ADD COLUMN source text NOT NULL DEFAULT 'oauth' CHECK (source IN ('oauth','token','env')),
  ADD COLUMN env_fingerprint text,
  ADD COLUMN remote_id text;
-- the old Threads row only cached a refreshed .env token; it is rebuilt by itself
DELETE FROM social_accounts WHERE platform = 'threads';
CREATE UNIQUE INDEX social_accounts_env_uq ON social_accounts(platform) WHERE source = 'env';
CREATE UNIQUE INDEX social_accounts_remote_uq ON social_accounts(platform, remote_id) WHERE remote_id IS NOT NULL;

ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_status_check;
ALTER TABLE posts ADD CONSTRAINT posts_status_check
  CHECK (status IN ('draft','pending_approval','approved','rejected','cancelled'));
ALTER TABLE posts
  ADD COLUMN brand_id uuid REFERENCES brands(id) ON DELETE SET NULL,
  ADD COLUMN assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN first_comment text NOT NULL DEFAULT '';

-- one job per (post, account) instead of per platform
ALTER TABLE publish_jobs
  ADD COLUMN account_id uuid REFERENCES social_accounts(id) ON DELETE SET NULL,
  ADD COLUMN account_name text,
  ADD COLUMN remote_id text,
  ADD COLUMN published_at timestamptz,
  ADD COLUMN metrics jsonb,
  ADD COLUMN metrics_at timestamptz,
  ADD COLUMN inbox_synced_at timestamptz;
DROP INDEX IF EXISTS publish_jobs_post_platform_uq;
CREATE UNIQUE INDEX publish_jobs_post_account_uq ON publish_jobs(post_id, account_id);
CREATE INDEX publish_jobs_published_idx ON publish_jobs(published_at) WHERE published_at IS NOT NULL;

CREATE TABLE media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file text NOT NULL,
  original_name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL,
  brand_id uuid REFERENCES brands(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'upload' CHECK (source IN ('upload','ai')),
  prompt text,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_assets_created_idx ON media_assets(created_at);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at);

CREATE TABLE inbox_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES publish_jobs(id) ON DELETE CASCADE,
  account_id uuid REFERENCES social_accounts(id) ON DELETE CASCADE,
  platform text NOT NULL,
  remote_id text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  author text,
  body text NOT NULL,
  url text,
  created_at timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  replied_at timestamptz,
  replied_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reply_text text
);
CREATE UNIQUE INDEX inbox_items_remote_uq ON inbox_items(platform, remote_id);
CREATE INDEX inbox_items_created_idx ON inbox_items(created_at);

CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  role text NOT NULL CHECK (role IN ('manager','editor','viewer')),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL,
  secret_enc text NOT NULL,
  events text[] NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_status integer,
  last_error text,
  last_at timestamptz
);

-- a link a client opens to connect their own accounts into a brand, without a login
CREATE TABLE connect_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  brand_id uuid REFERENCES brands(id) ON DELETE CASCADE,
  platforms text[] NOT NULL,
  note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  used_count integer NOT NULL DEFAULT 0,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: "004_growth",
    sql: `
-- posts that go out again every N days
ALTER TABLE posts
  ADD COLUMN repeat_days integer CHECK (repeat_days IS NULL OR repeat_days BETWEEN 1 AND 365),
  ADD COLUMN repeated_at timestamptz,
  ADD COLUMN repeat_of uuid REFERENCES posts(id) ON DELETE SET NULL;

-- saved captions and hashtag sets
CREATE TABLE templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('caption','hashtags')),
  name text NOT NULL,
  body text NOT NULL,
  brand_id uuid REFERENCES brands(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- two-step login, e-mail alerts, language
ALTER TABLE users
  ADD COLUMN totp_secret_enc text,
  ADD COLUMN totp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN email_alerts boolean NOT NULL DEFAULT true,
  ADD COLUMN locale text NOT NULL DEFAULT 'bn' CHECK (locale IN ('bn','en'));

CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
];
