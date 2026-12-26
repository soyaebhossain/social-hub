import type { Metadata } from "next";
import LegalLayout from "@/components/LegalLayout";

export const metadata: Metadata = {
  title: "Data Deletion — Social Hub",
  description: "How to delete your data from Social Hub.",
};

export default function DataDeletionPage() {
  return (
    <LegalLayout
      current="/data-deletion"
      title="User Data Deletion"
      intro="You can remove your data from Social Hub at any time. Pick whichever option suits you."
      updated="23 December 2026"
      sections={[
        {
          id: "disconnect",
          title: "Disconnect an account yourself",
          body: (
            <p>
              Sign in, open the <strong>Accounts</strong> page and disconnect the Facebook Page, Instagram or Threads account.
              This deletes the stored access token for that account immediately.
            </p>
          ),
        },
        {
          id: "remove-from-facebook",
          title: "Remove the app from Facebook",
          body: (
            <p>
              In Facebook go to <strong>Settings &amp; privacy → Settings → Business integrations</strong>, find Social Hub and
              choose <strong>Remove</strong>. Social Hub can then no longer access your account or Pages.
            </p>
          ),
        },
        {
          id: "full-deletion",
          title: "Ask for full deletion",
          body: (
            <p>
              Ask the Admin of your Social Hub team to delete your user, your connected accounts and your posts. Once
              requested, the data is removed from the database.
            </p>
          ),
        },
      ]}
    />
  );
}
