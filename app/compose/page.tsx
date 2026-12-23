import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import Composer from "@/components/Composer";

async function ComposeBody({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  return <Composer key={id ?? "new"} editId={id} />;
}

export default function ComposePage({ searchParams }: PageProps<"/compose">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-10 text-center text-slate-400">লোড হচ্ছে…</div>}>
        <ComposeBody searchParams={searchParams as Promise<{ id?: string }>} />
      </Suspense>
    </AppShell>
  );
}
