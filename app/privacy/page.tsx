import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — Social Hub",
  description: "How Social Hub handles your data.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-[15px] leading-7">
      <h1 className="mb-1 text-2xl font-bold">Privacy Policy</h1>
      <p className="mb-6 text-sm opacity-70">Social Hub · Last updated: 23 December 2026</p>

      <h2 className="mt-6 text-lg font-semibold">What Social Hub is</h2>
      <p>
        Social Hub is a private tool that lets a team write a post once and publish it to the social accounts and Pages
        they manage (for example Facebook Pages and Instagram). It is operated by its owner for their own team.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Data we store</h2>
      <ul className="list-disc pl-6">
        <li>Team member names, email addresses and hashed passwords.</li>
        <li>
          Access tokens for the social accounts you connect. They are encrypted before they are saved and are used only
          to publish and read analytics on your behalf.
        </li>
        <li>The posts, drafts, schedules and media you create in the app.</li>
      </ul>

      <h2 className="mt-6 text-lg font-semibold">How we use it</h2>
      <p>
        Only to run the app: sign you in, publish the posts you schedule, and show you the results. We do not sell your
        data, share it for advertising, or use it for anything else.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Third parties</h2>
      <p>
        When you connect an account, the app talks to that platform (such as Meta) using its official API. The platform's
        own privacy policy applies to data on that platform.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Deleting your data</h2>
      <p>
        You can disconnect any account at any time from the Accounts page, which removes its stored token. To have your
        data deleted, ask the app owner or an Admin of your team, and it will be removed. You can also remove the app
        from your Facebook settings under Business Integrations.
      </p>

      <h2 className="mt-6 text-lg font-semibold">Contact</h2>
      <p>Questions about this policy: contact the Admin of your Social Hub team.</p>
    </main>
  );
}
