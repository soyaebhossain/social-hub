import type { Metadata } from "next";
import LegalLayout from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Terms of Service — Social Hub",
  description: "Terms for using Social Hub.",
};

export default function TermsPage() {
  return (
    <LegalLayout
      current="/terms"
      title="Terms of Service"
      intro="The short rules for using Social Hub. By signing in you agree to them."
      updated="23 December 2026"
      sections={[
        {
          id: "using",
          title: "Using Social Hub",
          body: (
            <p>
              Social Hub is a private tool for a team to schedule and publish posts to social accounts and Pages that they own
              or are allowed to manage. Use it only for that purpose.
            </p>
          ),
        },
        {
          id: "your-content",
          title: "Your accounts and content",
          body: (
            <ul>
              <li>You are responsible for the content you publish and for following each platform&apos;s own rules.</li>
              <li>Only connect accounts and Pages you have permission to manage.</li>
              <li>Keep your password and two-factor codes private.</li>
            </ul>
          ),
        },
        {
          id: "availability",
          title: "Availability",
          body: (
            <p>
              The service is provided as is, without any guarantee that it will always be available or error-free. Posts may
              fail or be delayed if a platform or the hosting service has a problem.
            </p>
          ),
        },
        {
          id: "ending",
          title: "Ending use",
          body: (
            <p>
              You can disconnect your accounts and stop using the app at any time. Access may be removed for misuse. See the{" "}
              <a href="/privacy">Privacy Policy</a> and <a href="/data-deletion">Data Deletion</a> pages for how your data is
              handled.
            </p>
          ),
        },
        {
          id: "contact",
          title: "Contact",
          body: <p>Questions about these terms: contact the Admin of your Social Hub team.</p>,
        },
      ]}
    />
  );
}
