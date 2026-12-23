import { requireUser } from "@/lib/auth/session";
import { allTags } from "@/lib/posts";

export async function GET() {
  const auth = await requireUser("post.view");
  if (auth instanceof Response) return auth;
  return Response.json({ tags: await allTags() });
}
