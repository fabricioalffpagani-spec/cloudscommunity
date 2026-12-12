import { proxyJsonRequest } from "../../../_lib/nest-proxy";

async function comments(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return proxyJsonRequest(req, "/sparks/" + encodeURIComponent(id) + "/comments");
}

export { comments as GET, comments as POST };
