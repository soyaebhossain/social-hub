export const metadata = { title: "ইন্টারনেট নেই — Social Hub" };

/** Shown by the service worker when there is no connection. */
export default function Offline() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-black text-white">
        SH
      </span>
      <h1 className="text-xl font-bold">ইন্টারনেট সংযোগ নেই</h1>
      <p className="max-w-sm text-sm text-slate-500">সংযোগ ফিরলে পাতাটা আবার লোড করুন। শিডিউল করা পোস্ট সার্ভার থেকে ঠিক সময়েই যাবে।</p>
      {/* a full page load on purpose: it must reach the network again, not the client router */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
        আবার চেষ্টা করুন
      </a>
    </main>
  );
}
