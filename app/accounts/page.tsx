import { Suspense } from "react";
import AccountsPage from "@/components/AccountsPage";
import AppShell from "@/components/AppShell";

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 300) : undefined);
  return <AccountsPage callback={{ platform: pick("platform"), connected: pick("connected"), name: pick("name"), error: pick("error") }} />;
}

export default function Accounts({ searchParams }: PageProps<"/accounts">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-10 text-center text-slate-400">লোড হচ্ছে…</div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
