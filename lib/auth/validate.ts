export const MIN_PASSWORD = 10;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

export function normalizeEmail(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200 ? s : null;
}

export function checkPassword(v: unknown): string | null {
  if (typeof v !== "string" || v.length < MIN_PASSWORD) return `পাসওয়ার্ড কমপক্ষে ${MIN_PASSWORD} অক্ষরের হতে হবে`;
  if (v.length > 200) return "পাসওয়ার্ড অনেক লম্বা";
  return null;
}

export function cleanName(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s.length >= 2 && s.length <= 80 ? s : null;
}
