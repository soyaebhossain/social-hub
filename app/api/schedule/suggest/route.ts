import { requireUser } from "@/lib/auth/session";
import { bestTimes, nextAt, nextQueueSlots } from "@/lib/queue";

/** Free queue times and the best times to post, for the composer's schedule picker. */
export async function GET() {
  const auth = await requireUser("post.create");
  if (auth instanceof Response) return auth;
  const [slots, best] = await Promise.all([nextQueueSlots(6), bestTimes(4)]);
  return Response.json({
    queue: slots.map((d) => d.toISOString()),
    best: {
      source: best.source,
      times: best.times.map((t) => ({ ...t, next: nextAt(t.weekday, t.hour).toISOString() })),
    },
  });
}
