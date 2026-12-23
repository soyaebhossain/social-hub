"use client";

import { useEffect, useState } from "react";
import { PageHeader, useMe } from "./AppShell";
import { useLang, useT } from "./i18n";
import { Icon } from "./icons";
import { api, cx, errText } from "./ui";

interface Prefs {
  totpEnabled: boolean;
  emailAlerts: boolean;
  locale: "bn" | "en";
}

/** Your own account: 2-step sign-in, e-mail alerts, language. */
export default function ProfilePage() {
  const me = useMe();
  const t = useT();
  const { lang, setLang } = useLang();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [disabling, setDisabling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    api<{ user: Prefs }>("/api/me").then((d) => setPrefs({ totpEnabled: d.user.totpEnabled, emailAlerts: d.user.emailAlerts, locale: d.user.locale }), (e) => setError(errText(e)));
  }, []);

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await f();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const card = `${cx.card} mb-6`;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="প্রোফাইল ও নিরাপত্তা" subtitle={`${me.name} · ${me.email}`} />
      {error && <p className="mb-4 rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-700" role="alert">{error}</p>}
      {ok && <p className="mb-4 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-800" role="status">{ok}</p>}

      <section className={card}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Icon name="shield" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">
              {t("২-ধাপের লগইন (2FA)")}{" "}
              {prefs && (
                <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${prefs.totpEnabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {t(prefs.totpEnabled ? "চালু" : "বন্ধ")}
                </span>
              )}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              পাসওয়ার্ডের পাশাপাশি ফোনের অথেনটিকেটর অ্যাপের কোড লাগবে — কেউ পাসওয়ার্ড জেনে গেলেও ঢুকতে পারবে না। Admin ও Manager-দের জন্য খুব জরুরি।
            </p>
          </div>
          {prefs && !prefs.totpEnabled && !setup && (
            <button
              disabled={busy}
              className={cx.btn}
              onClick={() =>
                run(async () => {
                  setSetup(await api<{ secret: string; qr: string }>("/api/me/2fa", { method: "POST" }));
                })
              }
            >
              {t("চালু করুন")}
            </button>
          )}
          {prefs?.totpEnabled && !disabling && (
            <button className={cx.btn2} onClick={() => setDisabling(true)}>
              {t("বন্ধ করুন")}
            </button>
          )}
        </div>

        {setup && (
          <div className="mt-5 grid gap-5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[auto_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="2FA QR কোড" width={180} height={180} className="rounded-lg bg-white p-2 ring-1 ring-slate-200" />
            <div className="text-sm">
              <ol className="list-decimal space-y-1.5 pl-5 text-slate-700">
                <li>ফোনে Google Authenticator, Microsoft Authenticator বা Authy খুলুন</li>
                <li>&ldquo;+&rdquo; চেপে এই QR কোড স্ক্যান করুন</li>
                <li>অ্যাপে যে ৬ অঙ্কের কোড আসবে সেটা নিচে দিন</li>
              </ol>
              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer">স্ক্যান করা যাচ্ছে না?</summary>
                <p className="mt-1">
                  অ্যাপে হাতে এই কী দিন: <code className="break-all rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">{setup.secret}</code>
                </p>
              </details>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await api("/api/me/2fa", { method: "PUT", json: { code } });
                    setPrefs((p) => (p ? { ...p, totpEnabled: true } : p));
                    setSetup(null);
                    setCode("");
                    setOk("২-ধাপের লগইন চালু হয়েছে। এরপর থেকে লগইনে কোড লাগবে।");
                  });
                }}
              >
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  placeholder="123456"
                  className={`${cx.input} w-36 tracking-[0.3em]`}
                  aria-label="কোড"
                  required
                />
                <button disabled={busy} className={cx.btn}>
                  {t("যাচাই করুন")}
                </button>
                <button type="button" onClick={() => setSetup(null)} className={cx.btn2}>
                  {t("বাতিল")}
                </button>
              </form>
            </div>
          </div>
        )}

        {disabling && (
          <form
            className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api("/api/me/2fa", { method: "DELETE", json: { password } });
                setPrefs((p) => (p ? { ...p, totpEnabled: false } : p));
                setDisabling(false);
                setPassword("");
                setOk("২-ধাপের লগইন বন্ধ করা হয়েছে।");
              });
            }}
          >
            <span className="text-sm text-rose-800">নিশ্চিত করতে পাসওয়ার্ড দিন:</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={`${cx.input} w-56`} required aria-label="পাসওয়ার্ড" />
            <button disabled={busy} className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700">
              {t("বন্ধ করুন")}
            </button>
            <button type="button" onClick={() => setDisabling(false)} className={cx.btn2}>
              {t("বাতিল")}
            </button>
          </form>
        )}
      </section>

      <section className={card}>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 accent-indigo-600"
            checked={prefs?.emailAlerts ?? true}
            disabled={!prefs || busy}
            onChange={(e) => {
              const v = e.target.checked;
              void run(async () => {
                await api("/api/me", { method: "PATCH", json: { emailAlerts: v } });
                setPrefs((p) => (p ? { ...p, emailAlerts: v } : p));
              });
            }}
          />
          <span>
            <span className="block font-semibold">{t("ই-মেইল অ্যালার্ট")}</span>
            <span className="block text-sm text-slate-500">পোস্ট ব্যর্থ হলে, আপনাকে দায়িত্ব দিলে বা অনুমোদন লাগলে ই-মেইলে জানাবে (সার্ভারে ই-মেইল চালু থাকলে)।</span>
          </span>
        </label>
      </section>

      <section className={card}>
        <h2 className="font-semibold">{t("ভাষা")}</h2>
        <p className="mb-3 text-sm text-slate-500">{t("অ্যাপ কোন ভাষায় দেখাবে")}</p>
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {(
            [
              ["bn", "বাংলা"],
              ["en", "English"],
            ] as const
          ).map(([l, label]) => (
            <button key={l} onClick={() => setLang(l)} className={`rounded-md px-4 py-1.5 text-sm font-medium ${lang === l ? "bg-white text-indigo-700 shadow-sm" : "text-slate-600"}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">আপনার নিজের লেখা (পোস্ট, মন্তব্য) যেমন লিখেছেন তেমনই থাকে — শুধু অ্যাপের লেখা অনুবাদ হয়।</p>
      </section>
    </div>
  );
}
