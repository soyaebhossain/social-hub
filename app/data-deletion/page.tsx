import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Deletion — Social Hub",
  description: "How to delete your data from Social Hub.",
};

export default function DataDeletionPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-[15px] leading-7">
      <h1 className="mb-1 text-2xl font-bold">User Data Deletion</h1>
      <p className="mb-6 text-sm opacity-70">Social Hub</p>

      <p>You can remove your data from Social Hub at any time. Pick whichever option suits you:</p>

      <h2 className="mt-6 text-lg font-semibold">1. Disconnect an account yourself</h2>
      <p>
        Sign in, open the <strong>Accounts</strong> page and disconnect the Facebook Page or Instagram account. This
        deletes the stored access token for that account immediately.
      </p>

      <h2 className="mt-6 text-lg font-semibold">2. Remove the app from Facebook</h2>
      <p>
        In Facebook go to <strong>Settings &amp; privacy → Settings → Business integrations</strong>, find Social Hub
        and choose <strong>Remove</strong>. Social Hub can then no longer access your account or Pages.
      </p>

      <h2 className="mt-6 text-lg font-semibold">3. Ask for full deletion</h2>
      <p>
        Ask the Admin of your Social Hub team to delete your user, your connected accounts and your posts. Once
        requested, the data is removed from the database.
      </p>
    </main>
  );
}
