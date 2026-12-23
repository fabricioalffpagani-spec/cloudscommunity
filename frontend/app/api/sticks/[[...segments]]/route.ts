import { proxyJsonRequest } from "../../_lib/nest-proxy";

async function forward(request: Request, { params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await params;
  const preview = request.method === "GET" && segments.length === 3 && segments[1] === "preview";
  if ((!preview && segments.length > 2) || segments.some((segment) => !/^[a-zA-Z0-9-]+$/.test(segment))) return new Response(null, { status: 404 });
  return proxyJsonRequest(request, ["/sticks", ...segments].join("/") + new URL(request.url).search);
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
