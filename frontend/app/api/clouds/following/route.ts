import { proxyJsonRequest } from "../../_lib/nest-proxy";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return proxyJsonRequest(req, "/clouds/following" + (new URL(req.url).searchParams.get("previews") === "1" ? "?previews=1" : ""));
}
