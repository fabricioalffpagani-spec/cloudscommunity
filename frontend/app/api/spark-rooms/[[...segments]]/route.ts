import { proxyJsonRequest } from "../../_lib/nest-proxy";

type Context = { params: Promise<{ segments?: string[] }> };
async function forward(request: Request, context: Context) {
  const { segments = [] } = await context.params;
  if (segments.some((segment) => !/^[a-zA-Z0-9-]+$/.test(segment)))
    return new Response(null, { status: 404 });
  return proxyJsonRequest(request, ["/spark-rooms", ...segments].join("/"));
}
export { forward as GET, forward as POST, forward as DELETE, forward as PATCH };
