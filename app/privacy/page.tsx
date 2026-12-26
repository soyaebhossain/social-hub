import type { Metadata } from "next";
import LegalLayout from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Privacy Policy — Social Hub",
  description: "How Social Hub handles your data.",
};

export default function PrivacyPage() {
  return (
    <LegalLayout
      current="/privacy"
      title="Privacy Policy"
      intro="Social Hub only keeps the data it needs to sign you in and publish the posts you schedule. This page explains what that is and how you stay in control of it."
      updated="23 December 2026"
      sections={[
        {
          id: "what-it-is",
          title: "What Social Hub is",
          body: (
            <p>
              Social Hub is a private tool that lets a team write a post once and publish it to the social accounts and Pages
              they manage, for example Facebook Pages, Instagram and Threads. It is operated by its owner for their own team.
            </p>
          ),
        },
        {
          id: "data-we-store",
          title: "Data we store",
          body: (
            <ul>
              <li>Team member names, email addresses and hashed passwords.</li>
              <li>
                Access tokens for the social accounts you connect. They are <strong>encrypted</strong> before they are saved
                and are used only to publish and read analytics on your behalf.
              </li>
              <li>The posts, drafts, schedules and media you create in the app.</li>
            </ul>
          ),
        },
        {
          id: "how-we-use-it",
          title: "How we use it",
          body: (
            <p>
              Only to run the app: sign you in, publish the posts you schedule, and show you the results. We do not sell your
              data, share it for advertising, or use it for anything else.
            </p>
          ),
        },
        {
          id: "third-parties",
          title: "Third parties",
          body: (
            <p>
              When you connect an account, the app talks to that platform (such as Meta) through its official API. The
              platform&apos;s own privacy policy applies to the data held on that platform.
            </p>
          ),
        },
        {
          id: "your-choices",
          title: "Deleting your data",
          body: (
            <p>
              You can disconnect any account at any time from the Accounts page, which removes its stored token. To have your
              data deleted, follow the steps on the <a href="/data-deletion">Data Deletion</a> page.
            </p>
          ),
        },
        {
          id: "contact",
          title: "Contact",
          body: <p>Questions about this policy: contact the Admin of your Social Hub team.</p>,
        },
      ]}
    />
  );
}
