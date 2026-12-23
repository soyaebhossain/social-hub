const MAX_AHEAD_DAYS = 366;

/**
 * Parse a requested publish time. Empty = "as soon as possible".
 * Returns an error message for a time in the past or too far ahead.
 */
export function parseScheduledAt(v: unknown): { at: Date | null } | { error: string } {
  if (v === null || v === undefined || v === "") return { at: null };
  if (typeof v !== "string") return { error: "সময় ঠিক নেই" };
  const at = new Date(v);
  if (Number.isNaN(at.getTime())) return { error: "সময় ঠিক নেই" };
  // allow a minute of clock difference between browser and server
  if (at.getTime() < Date.now() - 60_000) return { error: "শিডিউলের সময় ভবিষ্যতের হতে হবে" };
  if (at.getTime() > Date.now() + MAX_AHEAD_DAYS * 86_400_000) return { error: "এক বছরের বেশি আগে শিডিউল করা যায় না" };
  return { at };
}
