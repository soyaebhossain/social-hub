"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MIN_PASSWORD } from "@/lib/auth/validate";
import { api, AuthCard, ErrorBox, PasswordField, PrimaryButton } from "./ui";

export default function ResetForm({ token }: { token: string }) {
  const [email, setEmail] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ email: string }>(`/api/auth/reset?token=${encodeURIComponent(token)}`).then(
      (d) => setEmail(d.email),
      (e) => setLinkError(e instanceof Error ? e.message : String(e)),
    );
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== again) return setError("দুটো পাসওয়ার্ড মিলছে না");
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/reset", { method: "POST", json: { token, password } });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-800">
      লগইন পাতায় যান →
    </Link>
  );

  if (linkError) {
    return (
      <AuthCard title="লিংক কাজ করছে না" subtitle="" footer={back}>
        <ErrorBox text={linkError} />
        <Link href="/forgot" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">
          নতুন লিংক নিন
        </Link>
      </AuthCard>
    );
  }
  if (done) {
    return (
      <AuthCard title="পাসওয়ার্ড বদলানো হয়েছে ✓" subtitle="নিরাপত্তার জন্য সব ডিভাইস থেকে লগআউট করা হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।" footer={back}>
        <span />
      </AuthCard>
    );
  }
  return (
    <AuthCard title="নতুন পাসওয়ার্ড" subtitle={email ? `${email} অ্যাকাউন্টের জন্য` : "লিংক যাচাই হচ্ছে…"} footer={back}>
      <form onSubmit={submit}>
        <ErrorBox text={error} />
        <PasswordField label="নতুন পাসওয়ার্ড" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
        <PasswordField label="আবার লিখুন" autoComplete="new-password" required minLength={MIN_PASSWORD} value={again} onChange={(e) => setAgain(e.target.value)} />
        <p className="-mt-2 mb-4 text-xs text-slate-500">কমপক্ষে {MIN_PASSWORD} অক্ষর</p>
        <PrimaryButton type="submit" disabled={busy || !email} busy={busy}>
          {busy ? "সেভ হচ্ছে…" : "পাসওয়ার্ড সেভ করুন"}
        </PrimaryButton>
      </form>
    </AuthCard>
  );
}
