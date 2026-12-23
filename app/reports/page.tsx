import { Suspense } from "react";
import ReportPage from "@/components/ReportPage";

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const d = Number((await searchParams).days);
  return <ReportPage initialDays={[7, 30, 90].includes(d) ? d : 30} />;
}

/** Printable report (Save as PDF from the print dialog). */
export default function Reports({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<div className="p-10 text-center text-slate-400">লোড হচ্ছে…</div>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
