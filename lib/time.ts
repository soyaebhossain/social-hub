/** Pure date helpers for the queue and repeating posts (no imports, so they are easy to test). */

const MIN = 60_000;
const DAY = 86_400_000;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Clean a list of queue times: valid HH:MM only, no repeats, sorted, at most 12. */
export function cleanSlots(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  return [...new Set(v.map(String).filter((s) => HHMM.test(s)))].sort().slice(0, 12);
}

/** Turn "HH:MM" on a given day into a Date (server local time — set TZ, e.g. Asia/Dhaka). */
export function slotOn(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * The next free queue times: the team's daily slots, skipping ones already in the past
 * and ones another waiting post is already scheduled near (±10 minutes).
 */
export function freeSlots(slots: string[], taken: number[], count: number, now = Date.now()): Date[] {
  const out: Date[] = [];
  if (!slots.length) return out;
  const start = new Date(now);
  for (let day = 0; day < 60 && out.length < count; day++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day);
    for (const s of slots) {
      const t = slotOn(d, s);
      if (t.getTime() <= now + 2 * MIN) continue;
      if (taken.some((x) => Math.abs(x - t.getTime()) < 10 * MIN)) continue;
      out.push(t);
      if (out.length >= count) break;
    }
  }
  return out;
}

/** The next date-time (after now) that falls on this weekday (0 = Sunday) and hour. */
export function nextAt(weekday: number, hour: number, now = new Date()): Date {
  const d = new Date(now);
  d.setHours(hour, 0, 0, 0);
  let add = (weekday - d.getDay() + 7) % 7;
  if (add === 0 && d.getTime() <= now.getTime() + 2 * MIN) add = 7;
  d.setDate(d.getDate() + add);
  return d;
}

/** The next run of a repeating post: N days after the last one, and always in the future. */
export function nextRun(last: Date, everyDays: number, now = Date.now()): Date {
  let t = last.getTime() + everyDays * DAY;
  while (t <= now) t += everyDays * DAY;
  return new Date(t);
}
