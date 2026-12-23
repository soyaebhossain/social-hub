import type { PlatformId, PlatformInfo } from "../types";
import { blogger } from "./blogger";
import { bluesky } from "./bluesky";
import { facebook } from "./facebook";
import { gbp } from "./gbp";
import { instagram } from "./instagram";
import { linkedin } from "./linkedin";
import { pinterest } from "./pinterest";
import { reddit } from "./reddit";
import { telegram } from "./telegram";
import { threads } from "./threads";
import { tiktok } from "./tiktok";
import type { PlatformAdapter } from "./types";
import { x } from "./x";
import { youtube } from "./youtube";

export const adapters: Record<PlatformId, PlatformAdapter> = {
  facebook,
  instagram,
  x,
  linkedin,
  threads,
  bluesky,
  tiktok,
  youtube,
  pinterest,
  reddit,
  gbp,
  blogger,
  telegram,
};

/** Public description of every platform (no secrets). */
export function platformInfos(): PlatformInfo[] {
  return Object.values(adapters).map((a) => {
    const s = a.setup();
    return {
      id: a.id,
      name: a.name,
      limits: a.limits,
      connect: a.connect,
      setupOk: s.ok,
      oauthLogin: Boolean(a.oauth && (a.oauth.ready ? a.oauth.ready() : s.ok)),
      setupNote: s.note,
      fields: a.fields ?? [],
      settings: a.settings ?? [],
      firstComment: Boolean(a.comment),
      metrics: Boolean(a.metrics),
      inbox: Boolean(a.fetchComments),
      guide: a.guide,
    };
  });
}
