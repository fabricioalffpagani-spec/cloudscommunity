import { proxyJsonRequest } from "../../../_lib/nest-proxy";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return proxyJsonRequest(req, "/sparks/" + encodeURIComponent(id) + "/watch");
}
