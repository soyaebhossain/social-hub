"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/components/i18n";
import { api, AuthCard, ErrorBox, Field, PrimaryButton } from "@/components/ui";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/forgot", { method: "POST", json: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="পাসওয়ার্ড ভুলে গেছেন?"
      subtitle="আপনার ইমেইল দিন — নতুন পাসওয়ার্ড দেওয়ার লিংক পাঠানো হবে"
      footer={
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-800">
          {t("← লগইনে ফিরুন")}
        </Link>
      }
    >
      {sent ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
          এই ইমেইলে অ্যাকাউন্ট থাকলে কয়েক মিনিটের মধ্যে লিংক পৌঁছে যাবে। Inbox-এ না পেলে Spam ফোল্ডারও দেখুন। লিংক ১ ঘণ্টা কাজ করবে।
        </div>
      ) : (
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
          />
          <PrimaryButton type="submit" disabled={busy} busy={busy}>
            {t(busy ? "পাঠানো হচ্ছে…" : "লিংক পাঠান")}
          </PrimaryButton>
          <details className="mt-5 text-sm text-slate-500">
            <summary className="cursor-pointer">ই-মেইল আসছে না?</summary>
            <p className="mt-2">
              <b>টিমের সদস্য হলে:</b> Admin-কে বলুন, টিম পাতা থেকে আপনাকে নতুন আমন্ত্রণ লিংক পাঠাবেন।
            </p>
            <p className="mt-2">
              <b>আপনি নিজেই Admin হলে:</b> অ্যাপ বন্ধ করে প্রজেক্ট ফোল্ডারে চালান{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">npm run reset-password</code>
            </p>
          </details>
        </form>
      )}
    </AuthCard>
  );
}
