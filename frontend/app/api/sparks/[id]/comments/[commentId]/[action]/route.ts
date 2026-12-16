import { proxyJsonRequest } from "../../../../../_lib/nest-proxy";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; commentId: string; action: string }> }) {
  const { id, commentId, action } = await params;
  if (action !== "like" && action !== "reports") return new Response(null, { status: 404 });
  return proxyJsonRequest(req, "/sparks/" + encodeURIComponent(id) + "/comments/" + encodeURIComponent(commentId) + "/" + action);
}
