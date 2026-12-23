/** Find http(s) links in text; trailing punctuation is not part of the link. */
const URL_RE = /https?:\/\/[^\s<>"'()]+[^\s<>"'().,!?;:।]/g;

/**
 * Add utm_source / utm_medium / utm_campaign to every link that doesn't already have
 * UTM tags, so analytics tools can tell which platform sent a visitor.
 */
export function addUtm(text: string, opts: { source: string; campaign: string; medium?: string }): string {
  return text.replace(URL_RE, (url) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return url;
    }
    if ([...u.searchParams.keys()].some((k) => k.toLowerCase().startsWith("utm_"))) return url;
    u.searchParams.set("utm_source", opts.source);
    u.searchParams.set("utm_medium", opts.medium ?? "social");
    u.searchParams.set("utm_campaign", opts.campaign);
    return u.toString();
  });
}
