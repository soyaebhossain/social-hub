"use client";

import { useEffect, useState } from "react";
import { api, AuthCard, hardNavigate, ErrorBox, Field, PasswordField, PasswordStrength, PrimaryButton } from "@/components/ui";

export default function SetupPage() {
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needsSetup: boolean }>("/api/setup").then((d) => !d.needsSetup && location.replace("/login"), () => undefined);
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const mismatch = form.confirm.length > 0 && form.password !== form.confirm;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirm) return setError("দুটো পাসওয়ার্ড মেলেনি");
    setBusy(true);
    setError(null);
    try {
      await api("/api/setup", { method: "POST", json: { name: form.name, email: form.email, password: form.password } });
      hardNavigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="প্রথম Admin অ্যাকাউন্ট"
      subtitle="এটা একবারই করতে হবে। এরপর টিমের বাকিদের আমন্ত্রণ পাঠাবেন।"
      footer={<>পাসওয়ার্ডটি পাসওয়ার্ড ম্যানেজারে সেভ করুন বা নিরাপদ জায়গায় লিখে রাখুন।</>}
    >
      <form onSubmit={submit}>
        <ErrorBox text={error} />
        <Field label="আপনার নাম" required value={form.name} onChange={set("name")} autoComplete="name" autoFocus />
        <Field
          label="ইমেইল"
          type="email"
          inputMode="email"
          placeholder="you@company.com"
          required
          value={form.email}
          onChange={set("email")}
          autoComplete="username"
        />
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
        <PasswordField
          label="পাসওয়ার্ড আবার"
          required
          value={form.confirm}
          onChange={set("confirm")}
          autoComplete="new-password"
          aria-invalid={mismatch || undefined}
        >
          {mismatch && <p className="mt-1.5 text-xs font-medium text-rose-600">দুটো পাসওয়ার্ড মেলেনি</p>}
        </PasswordField>
        <PrimaryButton type="submit" disabled={busy} busy={busy}>
          {busy ? "তৈরি হচ্ছে…" : "Admin অ্যাকাউন্ট তৈরি করুন"}
        </PrimaryButton>
      </form>
    </AuthCard>
  );
}
