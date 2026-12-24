import { proxyJsonRequest } from "../../../../_lib/nest-proxy";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ conversationId: string }> },
) {
  const { conversationId } = await params;
  return proxyJsonRequest(req, `/direct-messages/conversations/${encodeURIComponent(conversationId)}/inbox`);
}
