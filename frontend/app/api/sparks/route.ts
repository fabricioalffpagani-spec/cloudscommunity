import { proxyJsonRequest } from "../_lib/nest-proxy";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const searchParams = new URL(req.url).searchParams;
  const params = new URLSearchParams();
  if (searchParams.get("reposted") === "1") params.set("reposted", "1");
  if (searchParams.get("mine") === "1") params.set("mine", "1");
  const authorId = searchParams.get("authorId");
  if (authorId !== null) params.set("authorId", authorId);

  const cursor = searchParams.get("cursor")?.trim();
  if (cursor) params.set("cursor", cursor);

  const offset = searchParams.get("offset")?.trim();
  if (offset && /^\d+$/.test(offset)) params.set("offset", offset);

  const limit = searchParams.get("limit")?.trim();
  if (limit && /^\d+$/.test(limit)) params.set("limit", limit);

  const query = params.toString();
  return proxyJsonRequest(req, `/sparks${query ? `?${query}` : ""}`);
}

export async function POST(req: Request) {
  return proxyJsonRequest(req, "/sparks");
}
