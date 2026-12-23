import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import PostsPage from "@/components/PostsPage";
import { FILTER_KEYS, type Filters } from "@/components/postFilters";

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const initial: Partial<Filters> = {};
  for (const k of FILTER_KEYS) {
    const v = sp[k];
    if (typeof v === "string") initial[k] = v.slice(0, 100);
  }
  return <PostsPage initial={initial} />;
}

export default function Posts({ searchParams }: PageProps<"/posts">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-10 text-center text-slate-400">লোড হচ্ছে…</div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
