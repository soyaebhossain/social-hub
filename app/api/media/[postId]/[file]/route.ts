import { promises as fs } from "fs";
import { isUuid } from "@/lib/auth/validate";
import { mediaPath } from "@/lib/media";
import { mediaOf } from "@/lib/posts";

/**
 * Serves uploaded media. Deliberately public: Threads and Blogger fetch images by
 * URL. Post ids are random UUIDs, so links can't be guessed.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ postId: string; file: string }> }) {
  const { postId, file } = await ctx.params;
  const name = decodeURIComponent(file);
  if (!isUuid(postId)) return new Response("Not found", { status: 404 });
  const meta = await mediaOf(postId, name);
  const p = mediaPath(postId, name);
  if (!meta || !p) return new Response("Not found", { status: 404 });
  const data = await fs.readFile(/*turbopackIgnore: true*/ p);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": meta.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
