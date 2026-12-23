import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outgoing e-mail over SMTP (Gmail with an app password, Zoho, Brevo, SES …).
 * Configure either SMTP_URL (smtps://user:pass@host:465) or SMTP_HOST / SMTP_PORT /
 * SMTP_USER / SMTP_PASS, plus MAIL_FROM.
 */
export function mailReady() {
  return Boolean((process.env.SMTP_URL || process.env.SMTP_HOST) && process.env.MAIL_FROM);
}

const g = globalThis as unknown as { __shMail?: Transporter };

function transport(): Transporter {
  if (!g.__shMail) {
    g.__shMail = process.env.SMTP_URL
      ? nodemailer.createTransport(process.env.SMTP_URL)
      : nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: Number(process.env.SMTP_PORT) === 465,
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        });
  }
  return g.__shMail;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A plain, readable message with one optional button. Throws if sending fails. */
export async function sendMail(to: string | string[], subject: string, text: string, button?: { label: string; url: string }) {
  if (!mailReady()) throw new Error("ই-মেইল সেটআপ করা নেই (SMTP_* আর MAIL_FROM)");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;max-width:520px">
${esc(text).replace(/\n/g, "<br>")}
${button ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${esc(button.label)}</a></p>` : ""}
<p style="color:#94a3b8;font-size:12px;margin-top:32px">Social Hub</p></div>`;
  await transport().sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject,
    text: button ? `${text}\n\n${button.label}: ${button.url}` : text,
    html,
  });
}
