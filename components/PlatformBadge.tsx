import type { PlatformId } from "@/lib/types";
import { COLORS, INITIALS, SHORT } from "./meta";

/** Small coloured round badge for a platform (accessible name = platform name). */
export function PlatformIcon({ id, size = 20 }: { id: PlatformId; size?: number }) {
  return (
    <span
      role="img"
      aria-label={SHORT[id]}
      title={SHORT[id]}
      className="inline-flex flex-none items-center justify-center rounded-full font-bold text-white"
      style={{ background: COLORS[id], width: size, height: size, fontSize: size * 0.45 }}
    >
      {INITIALS[id]}
    </span>
  );
}
