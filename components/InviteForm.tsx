"use client";

import { useEffect, useState } from "react";
import { api, AuthCard, hardNavigate, ErrorBox, Field, PasswordField, PasswordStrength, PrimaryButton } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { Role } from "@/lib/db/schema";

export default function InviteForm({ token }: { token: string }) {
  const [invite, setInvite] = useState<{ email: string; role: Role } | null>(null);
  const [form, setForm] = useState({ name: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ email: string; role: Role }>(`/api/invites/${encodeURIComponent(token)}`).then(setInvite, (e: Error) =>
      setError(e.message),
    );
  }, [token]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirm) return setError("দুটো পাসওয়ার্ড মেলেনি");
    setBusy(true);
    setError(null);
    try {
      await api(`/api/invites/${encodeURIComponent(token)}`, {
        method: "POST",
        json: { name: form.name, password: form.password },
      });
      hardNavigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="টিমে যোগ দিন"
      subtitle={invite ? `${invite.email} · ${ROLE_LABELS[invite.role]} হিসেবে` : undefined}
    >
      <ErrorBox text={error} />
      {invite && (
        <form onSubmit={submit}>
          <input type="email" autoComplete="username" value={invite.email} readOnly hidden />
          <Field label="আপনার নাম" required value={form.name} onChange={set("name")} autoComplete="name" autoFocus />
          <PasswordField
            label="পাসওয়ার্ড"
            required
            minLength={10}
            value={form.password}
            onChange={set("password")}
            autoComplete="new-password"
            hint="কমপক্ষে ১০ অক্ষর"
          >
            <PasswordStrength value={form.password} />
          </PasswordField>
          <PasswordField label="পাসওয়ার্ড আবার" required value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
          <PrimaryButton type="submit" disabled={busy} busy={busy}>
            {busy ? "তৈরি হচ্ছে…" : "অ্যাকাউন্ট তৈরি করুন"}
          </PrimaryButton>
        </form>
      )}
      {!invite && !error && <p className="text-center text-sm text-slate-400">যাচাই হচ্ছে…</p>}
    </AuthCard>
  );
}
