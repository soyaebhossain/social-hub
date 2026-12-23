import { Suspense } from "react";
import InviteForm from "@/components/InviteForm";

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InviteForm token={token} />;
}

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-slate-400">লোড হচ্ছে…</p>}>
      <Invite params={params} />
    </Suspense>
  );
}
