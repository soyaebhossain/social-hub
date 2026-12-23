import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service — Social Hub",
  description: "Terms for using Social Hub.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-[15px] leading-7">
      <h1 className="mb-1 text-2xl font-bold">Terms of Service</h1>
      <p className="mb-6 text-sm opacity-70">Social Hub · Last updated: 23 December 2026</p>

      <h2 className="mt-6 text-lg font-semibold">Using Social Hub</h2>
      <p>
        Social Hub is a private tool for a team to schedule and publish posts to social accounts and Pages that they own
        or are allowed to manage. By signing in you agree to use it only for that purpose.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Your accounts and content</h2>
      <ul className="list-disc pl-6">
        <li>You are responsible for the content you publish and for following each platform's own rules.</li>
        <li>Only connect accounts and Pages you have permission to manage.</li>
        <li>Keep your password and two-factor codes private.</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">Availability</h2>
      <p>
        The service is provided as is, without any guarantee that it will always be available or error-free. Posts may
        fail or be delayed if a platform or the hosting service has a problem.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Ending use</h2>
      <p>
        You can disconnect your accounts and stop using the app at any time. Access may be removed for misuse. See the{" "}
        <a className="underline" href="/privacy">Privacy Policy</a> and{" "}
        <a className="underline" href="/data-deletion">Data Deletion</a> pages for how your data is handled.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Contact</h2>
      <p>Questions about these terms: contact the Admin of your Social Hub team.</p>
    </main>
  );
}
