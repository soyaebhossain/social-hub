"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { api, AuthCard, hardNavigate, ErrorBox, Field, PasswordField, PrimaryButton } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = useT();

  // Fresh install? Create the first Admin instead.
  useEffect(() => {
    api<{ needsSetup: boolean }>("/api/setup").then((d) => d.needsSetup && location.replace("/setup"), () => undefined);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, code: needCode ? code : undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; needs2fa?: boolean };
      if (res.ok) return hardNavigate("/");
      if (data.needs2fa) {
        // first time: just ask for the code; after a wrong code: show why
        if (needCode) setError(data.error ?? "কোড ভুল");
        setNeedCode(true);
        setCode("");
      } else setError(data.error || `HTTP ${res.status}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  }

  if (needCode) {
    return (
      <AuthCard
        title="২-ধাপের যাচাই"
        subtitle="ফোনের অথেনটিকেটর অ্যাপে (Google Authenticator, Authy …) যে ৬ অঙ্কের কোড দেখাচ্ছে সেটা দিন"
        footer={
          <button type="button" onClick={() => setNeedCode(false)} className="font-medium text-indigo-600 hover:text-indigo-800">
            {t("← অন্য অ্যাকাউন্টে লগইন")}
          </button>
        }
      >
        <form onSubmit={submit}>
          <ErrorBox text={error} />
          <Field
            label="কোড"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            placeholder="123456"
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="tracking-[0.4em]"
          />
          <PrimaryButton type="submit" disabled={busy} busy={busy}>
            {t(busy ? "যাচাই হচ্ছে…" : "যাচাই করুন")}
          </PrimaryButton>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="আবার স্বাগতম"
      subtitle="আপনার টিমের অ্যাকাউন্ট দিয়ে লগইন করুন"
      footer={<>{t("অ্যাকাউন্ট নেই? আপনার টিমের Admin-এর কাছে আমন্ত্রণ লিংক চান।")}</>}
    >
      <form onSubmit={submit}>
        <ErrorBox text={error} />
        <Field
          label="ইমেইল"
          type="email"
          autoComplete="username"
          inputMode="email"
          placeholder="you@company.com"
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error || undefined}
        />
        <PasswordField
          label="পাসওয়ার্ড"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!error || undefined}
          aside={
            <Link href="/forgot" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">
              {t("পাসওয়ার্ড ভুলে গেছেন?")}
            </Link>
          }
        />
        <PrimaryButton type="submit" disabled={busy} busy={busy}>
          {t(busy ? "লগইন হচ্ছে…" : "লগইন")}
        </PrimaryButton>
      </form>
    </AuthCard>
  );
}
