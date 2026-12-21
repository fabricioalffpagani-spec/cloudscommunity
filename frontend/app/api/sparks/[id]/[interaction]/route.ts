import { proxyJsonRequest } from "../../../_lib/nest-proxy";

type Context = { params: Promise<{ id: string; interaction: string }> };
async function forward(request: Request, { params }: Context) {
  const { id, interaction } = await params;
  if (request.method === "GET" ? interaction !== "engagement" : !["discuss", "repost"].includes(interaction)) {
    return new Response(null, { status: 404 });
  }
  return proxyJsonRequest(request, "/sparks/" + encodeURIComponent(id) + "/" + interaction);
}

export { forward as GET, forward as POST };
