import { Suspense } from "react";
import ClientConnect from "@/components/ClientConnect";

async function Body({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 300) : undefined);
  return <ClientConnect token={token} result={{ platform: pick("platform"), connected: pick("connected"), name: pick("name"), error: pick("error") }} />;
}

export default function ConnectPage({ params, searchParams }: PageProps<"/connect/[token]">) {
  return (
    <Suspense fallback={<p className="p-10 text-center text-slate-400">লোড হচ্ছে…</p>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}
