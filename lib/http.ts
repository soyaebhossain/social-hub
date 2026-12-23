/** fetch wrapper that throws a readable error with the API's message. */
export async function apiFetch<T = unknown>(url: string, init?: RequestInit): Promise<{ data: T; res: Response }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* keep text */
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${extractError(data)}`);
  }
  return { data: data as T, res };
}

function extractError(data: unknown): string {
  if (typeof data === "string") return data.slice(0, 300);
  const d = data as Record<string, unknown>;
  const err = d?.error as Record<string, unknown> | string | undefined;
  if (typeof err === "string") return (d.error_description as string) || err;
  if (err && typeof err.message === "string") return err.message;
  if (typeof d?.message === "string") return d.message;
  if (typeof d?.description === "string") return d.description;
  return JSON.stringify(data).slice(0, 300);
}

/**
 * Blocks cross-site requests (CSRF): another website open in the browser must not
 * be able to make this app publish posts.
 */
export function rejectCrossSite(request: Request): Response | null {
  // API-key calls come from servers and carry no cookie; another website cannot
  // attach an Authorization header to a cross-site request (no CORS is allowed).
  if (/^Bearer shk_/.test(request.headers.get("authorization") ?? "") && !request.headers.get("cookie")) return null;
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
  }
  if (origin && origin !== new URL(request.url).origin && origin !== appUrl()) {
    return Response.json({ error: "Cross-site request blocked" }, { status: 403 });
  }
  return null;
}

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3005").replace(/\/+$/, "");
}

export function redirectUri(platform: string): string {
  return `${appUrl()}/api/auth/${platform}/callback`;
}
