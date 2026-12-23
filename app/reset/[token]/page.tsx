import { Suspense } from "react";
import ResetForm from "@/components/ResetForm";

async function Reset({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ResetForm token={token} />;
}

export default function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-slate-400">লোড হচ্ছে…</p>}>
      <Reset params={params} />
    </Suspense>
  );
}
