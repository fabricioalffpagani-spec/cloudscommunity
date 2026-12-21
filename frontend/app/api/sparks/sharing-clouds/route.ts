import { proxyJsonRequest } from "../../_lib/nest-proxy";

export function GET(request: Request) {
  return proxyJsonRequest(request, "/sparks/sharing-clouds");
}
