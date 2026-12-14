import type { ReadCloud } from "../components/ReadFeed";
import type { CloudScope } from "../components/CloudScopeTabs";

export type ReadFeedPage = { clouds: ReadCloud[]; nextOffset: number | null };

export async function requestReadFeed({
  scope = "for-you",
  offset,
  signal,
}: { scope?: CloudScope; offset?: number; signal?: AbortSignal } = {}): Promise<ReadFeedPage> {
  const params = new URLSearchParams();
  if (offset !== undefined) params.set("offset", String(offset));
  if (scope === "following") params.set("scope", "following");
  const query = params.toString();
  const response = await fetch(`/api/clouds/read${query ? `?${query}` : ""}`, {
    cache: "no-store",
    ...(signal ? { signal } : {}),
  });
  const payload = await response.json().catch(() => null) as ReadFeedPage | null;
  if (!response.ok || !Array.isArray(payload?.clouds) ||
      (typeof payload.nextOffset !== "number" && payload.nextOffset !== null)) {
    throw new Error("Não foi possível carregar as Clouds encerradas.");
  }
  return payload;
}
