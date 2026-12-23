import { proxyJsonRequest } from "../_lib/nest-proxy";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return proxyJsonRequest(req, "/clouds" + (new URL(req.url).searchParams.get("previews") === "1" ? "?previews=1" : ""));
}

export async function POST(req: Request) {
  return proxyJsonRequest(req, "/clouds");
}
