import { getDb, schema } from "./db";
import { clientInfo, type SessionUser } from "./auth/session";

export type AuditAction =
  | "auth.setup"
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "team.invite"
  | "team.invite_revoked"
  | "team.join"
  | "team.role_changed"
  | "team.deactivated"
  | "team.reactivated"
  | "account.connected"
  | "account.connect_failed"
  | "account.disconnected"
  | "account.updated"
  | "brand.created"
  | "brand.updated"
  | "brand.deleted"
  | "connect_link.created"
  | "connect_link.revoked"
  | "apikey.created"
  | "apikey.revoked"
  | "webhook.created"
  | "webhook.updated"
  | "webhook.deleted"
  | "media.uploaded"
  | "media.deleted"
  | "inbox.reply"
  | "analytics.refresh"
  | "ai.caption"
  | "ai.image"
  | "post.draft"
  | "post.created"
  | "post.submitted"
  | "post.approved"
  | "post.rejected"
  | "post.edited"
  | "post.cancelled"
  | "post.comment"
  | "post.published"
  | "post.failed"
  | "post.retry"
  | "settings.changed"
  | "post.imported"
  | "post.repeat_scheduled"
  | "post.repeat_stopped"
  | "template.created"
  | "template.deleted"
  | "auth.2fa_enabled"
  | "auth.2fa_disabled"
  | "auth.password_reset_requested"
  | "auth.password_reset"
  | "report.sent";

/** Record who did what. Never throws — a logging problem must not break the action. */
export async function audit(
  action: AuditAction,
  opts: { user?: Pick<SessionUser, "id" | "email"> | null; email?: string; target?: string; details?: Record<string, unknown> } = {},
) {
  try {
    const db = await getDb();
    const { ip } = await clientInfo().catch(() => ({ ip: null }));
    await db.insert(schema.auditLogs).values({
      userId: opts.user?.id ?? null,
      userEmail: opts.user?.email ?? opts.email ?? null,
      action,
      target: opts.target ?? null,
      details: opts.details ?? null,
      ip,
    });
  } catch (e) {
    console.error("audit log failed", e);
  }
}
